//! Persistent MCP server configuration backed by `~/.pi/agent/mcp.json`
//! and optional trusted `<project>/.pi/mcp.json` using standard `{ "mcpServers": { ... } }` format.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use crate::commands::models::agent_dir;
use crate::settings::is_project_trusted;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct McpServerItem {
    pub id: String,
    pub name: String,
    pub transport: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub args: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub env: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub headers: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    #[serde(default = "default_scope")]
    pub scope: String,
}

fn default_enabled() -> bool {
    true
}

fn default_scope() -> String {
    "user".to_string()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConfigPayload {
    pub user_path: String,
    pub project_path: Option<String>,
    pub project_trusted: bool,
    pub servers: Vec<McpServerItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetMcpConfigRequest {
    pub project_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMcpConfigRequest {
    #[serde(default = "default_scope")]
    pub scope: String,
    pub project_path: Option<String>,
    pub servers: Vec<McpServerItem>,
}

#[tauri::command]
pub async fn get_mcp_config(request: GetMcpConfigRequest) -> Result<McpConfigPayload, String> {
    let base_agent_dir = agent_dir()?;
    load_mcp_config_in(&base_agent_dir, request.project_path.as_deref())
}

#[tauri::command]
pub async fn save_mcp_config(request: SaveMcpConfigRequest) -> Result<McpConfigPayload, String> {
    let base_agent_dir = agent_dir()?;
    save_mcp_config_in(&base_agent_dir, request)
}

fn mcp_file_for_scope(
    base_agent_dir: &Path,
    scope: &str,
    project_path: Option<&str>,
) -> Result<PathBuf, String> {
    match scope {
        "user" => Ok(base_agent_dir.join("mcp.json")),
        "project" => {
            let trimmed = project_path
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .ok_or_else(|| "当前没有打开的项目，无法保存项目级 MCP 配置。".to_string())?;
            Ok(Path::new(trimmed).join(".pi").join("mcp.json"))
        }
        other => Err(format!("未知的 MCP 配置作用域：{other}")),
    }
}

pub fn load_mcp_config_in(
    base_agent_dir: &Path,
    project_path: Option<&str>,
) -> Result<McpConfigPayload, String> {
    let user_file = base_agent_dir.join("mcp.json");
    let cleaned_project = project_path.map(str::trim).filter(|p| !p.is_empty());
    let project_file = cleaned_project.map(|p| Path::new(p).join(".pi").join("mcp.json"));
    let project_trusted = cleaned_project.is_some_and(|p| is_project_trusted(Path::new(p)));

    let mut servers = read_mcp_file(&user_file, "user")?;
    if project_trusted {
        if let Some(proj_file) = project_file.as_ref() {
            let project_servers = read_mcp_file(proj_file, "project")?;
            for proj in project_servers {
                if let Some(idx) = servers
                    .iter()
                    .position(|s| s.name.eq_ignore_ascii_case(&proj.name) && s.scope == "project")
                {
                    servers[idx] = proj;
                } else {
                    servers.push(proj);
                }
            }
        }
    }

    Ok(McpConfigPayload {
        user_path: user_file.to_string_lossy().to_string(),
        project_path: project_file.map(|p| p.to_string_lossy().to_string()),
        project_trusted,
        servers,
    })
}

pub fn save_mcp_config_in(
    base_agent_dir: &Path,
    request: SaveMcpConfigRequest,
) -> Result<McpConfigPayload, String> {
    let target_file =
        mcp_file_for_scope(base_agent_dir, &request.scope, request.project_path.as_deref())?;
    let scoped: Vec<McpServerItem> = request
        .servers
        .into_iter()
        .filter(|s| s.scope == request.scope && !s.name.trim().is_empty())
        .collect();

    write_mcp_file(&target_file, &scoped)?;
    crate::audit::ok(
        "mcp_save",
        json!({
            "scope": request.scope,
            "count": scoped.len(),
        }),
    );
    load_mcp_config_in(base_agent_dir, request.project_path.as_deref())
}

fn read_mcp_file(path: &Path, scope: &str) -> Result<Vec<McpServerItem>, String> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(path)
        .map_err(|err| format!("Failed to read {}: {err}", path.display()))?;
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }
    let parsed: Value = serde_json::from_str(&raw)
        .map_err(|err| format!("Failed to parse {}: {err}", path.display()))?;
    let Some(map) = parsed.get("mcpServers").and_then(Value::as_object) else {
        return Ok(Vec::new());
    };

    let mut out = Vec::new();
    for (name, val) in map {
        let Some(obj) = val.as_object() else {
            continue;
        };
        let command = obj
            .get("command")
            .and_then(Value::as_str)
            .map(str::to_string);
        let url = obj.get("url").and_then(Value::as_str).map(str::to_string);
        let transport = obj
            .get("transport")
            .and_then(Value::as_str)
            .map(str::to_string)
            .unwrap_or_else(|| {
                if command.is_some() {
                    "stdio".to_string()
                } else {
                    "http".to_string()
                }
            });
        let args = obj.get("args").and_then(Value::as_array).map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect::<Vec<_>>()
        });
        let env = parse_string_map(obj.get("env"));
        let headers = parse_string_map(obj.get("headers"));
        let description = obj
            .get("description")
            .and_then(Value::as_str)
            .map(str::to_string);
        let enabled = obj.get("enabled").and_then(Value::as_bool).unwrap_or(true);
        let id = obj
            .get("id")
            .and_then(Value::as_str)
            .map(str::to_string)
            .unwrap_or_else(|| format!("{scope}:{name}"));

        out.push(McpServerItem {
            id,
            name: name.clone(),
            transport,
            command,
            args,
            url,
            env,
            headers,
            description,
            enabled,
            scope: scope.to_string(),
        });
    }
    Ok(out)
}

fn parse_string_map(val: Option<&Value>) -> Option<BTreeMap<String, String>> {
    let obj = val?.as_object()?;
    let mut map = BTreeMap::new();
    for (k, v) in obj {
        if let Some(s) = v.as_str() {
            map.insert(k.clone(), s.to_string());
        }
    }
    if map.is_empty() {
        None
    } else {
        Some(map)
    }
}

fn write_mcp_file(path: &Path, servers: &[McpServerItem]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| {
            format!("Failed to create MCP directory {}: {err}", parent.display())
        })?;
    }

    let mut mcp_servers = Map::new();
    for server in servers {
        let mut entry = Map::new();
        entry.insert("transport".to_string(), json!(server.transport));
        if server.transport == "stdio" {
            if let Some(cmd) = server.command.as_deref().filter(|s| !s.trim().is_empty()) {
                entry.insert("command".to_string(), json!(cmd));
            }
            if let Some(args) = server.args.as_ref().filter(|a| !a.is_empty()) {
                entry.insert("args".to_string(), json!(args));
            }
            if let Some(env) = server.env.as_ref().filter(|e| !e.is_empty()) {
                entry.insert("env".to_string(), json!(env));
            }
        } else {
            if let Some(url) = server.url.as_deref().filter(|s| !s.trim().is_empty()) {
                entry.insert("url".to_string(), json!(url));
            }
            if let Some(headers) = server.headers.as_ref().filter(|h| !h.is_empty()) {
                entry.insert("headers".to_string(), json!(headers));
            }
        }
        if let Some(desc) = server.description.as_deref().filter(|s| !s.trim().is_empty()) {
            entry.insert("description".to_string(), json!(desc));
        }
        entry.insert("enabled".to_string(), json!(server.enabled));
        mcp_servers.insert(server.name.trim().to_string(), Value::Object(entry));
    }

    let doc = json!({ "mcpServers": mcp_servers });
    let pretty = serde_json::to_string_pretty(&doc)
        .map_err(|err| format!("Failed to serialize mcp.json: {err}"))?;
    let temp_path = path.with_extension("json.tmp");
    fs::write(&temp_path, format!("{pretty}\n"))
        .map_err(|err| format!("Failed to write {}: {err}", temp_path.display()))?;
    fs::rename(&temp_path, path).map_err(|err| {
        let _ = fs::remove_file(&temp_path);
        format!("Failed to save mcp.json at {}: {err}", path.display())
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn load_missing_mcp_returns_empty_and_saves_round_trip() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let root = std::env::temp_dir().join(format!("picode-mcp-test-{nanos}"));
        let agent = root.join("agent");
        fs::create_dir_all(&agent).unwrap();

        let empty = load_mcp_config_in(&agent, None).unwrap();
        assert!(empty.servers.is_empty());

        let saved = save_mcp_config_in(
            &agent,
            SaveMcpConfigRequest {
                scope: "user".to_string(),
                project_path: None,
                servers: vec![
                    McpServerItem {
                        id: "user:github".to_string(),
                        name: "github".to_string(),
                        transport: "stdio".to_string(),
                        command: Some("npx".to_string()),
                        args: Some(vec!["-y".to_string(), "@modelcontextprotocol/server-github".to_string()]),
                        url: None,
                        env: None,
                        headers: None,
                        description: Some("GitHub MCP".to_string()),
                        enabled: true,
                        scope: "user".to_string(),
                    },
                    McpServerItem {
                        id: "user:remote".to_string(),
                        name: "remote".to_string(),
                        transport: "http".to_string(),
                        command: None,
                        args: None,
                        url: Some("https://mcp.example.com/mcp".to_string()),
                        env: None,
                        headers: None,
                        description: None,
                        enabled: false,
                        scope: "user".to_string(),
                    },
                ],
            },
        )
        .unwrap();

        assert_eq!(saved.servers.len(), 2);
        assert_eq!(saved.servers[0].name, "github");
        assert!(saved.servers[0].enabled);
        assert_eq!(saved.servers[1].name, "remote");
        assert!(!saved.servers[1].enabled);

        let raw_json: Value =
            serde_json::from_str(&fs::read_to_string(agent.join("mcp.json")).unwrap()).unwrap();
        assert!(raw_json["mcpServers"]["github"]["command"] == "npx");
        assert!(raw_json["mcpServers"]["remote"]["enabled"] == false);

        let _ = fs::remove_dir_all(root);
    }
}

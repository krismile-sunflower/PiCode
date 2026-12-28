use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter};
use tauri_plugin_opener::OpenerExt;
use url::Url;

use crate::commands::models::agent_dir;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoredAuthEntry {
    pub provider: String,
    pub credential_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<i64>,
    pub expired: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enterprise_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthSummaryResponse {
    pub path: String,
    pub exists: bool,
    pub entries: Vec<StoredAuthEntry>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProviderApiKeyRequest {
    pub provider: String,
    pub api_key: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveProviderAuthRequest {
    pub provider: String,
}

fn auth_json_path() -> Result<std::path::PathBuf, String> {
    Ok(agent_dir()?.join("auth.json"))
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn read_auth_object(path: &Path) -> Result<(bool, Map<String, Value>), String> {
    if !path.exists() {
        return Ok((false, Map::new()));
    }
    let raw = fs::read_to_string(path)
        .map_err(|err| format!("Failed to read auth.json at {}: {err}", path.display()))?;
    if raw.trim().is_empty() {
        return Ok((true, Map::new()));
    }
    let parsed = serde_json::from_str::<Value>(&raw)
        .map_err(|err| format!("Failed to parse auth.json at {}: {err}", path.display()))?;
    let obj = parsed
        .as_object()
        .cloned()
        .ok_or_else(|| "auth.json root must be a JSON object".to_string())?;
    Ok((true, obj))
}

fn write_auth_object(path: &Path, obj: &Map<String, Value>) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| {
            format!(
                "Failed to create auth directory {}: {err}",
                parent.display()
            )
        })?;
    }
    let pretty = serde_json::to_string_pretty(&Value::Object(obj.clone()))
        .map_err(|err| format!("Failed to serialize auth.json: {err}"))?;
    let temp_path = path.with_extension("json.tmp");
    fs::write(&temp_path, format!("{pretty}\n"))
        .map_err(|err| format!("Failed to write {}: {err}", temp_path.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&temp_path, fs::Permissions::from_mode(0o600));
    }
    fs::rename(&temp_path, path).map_err(|err| {
        let _ = fs::remove_file(&temp_path);
        format!("Failed to replace auth.json at {}: {err}", path.display())
    })?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

/// Build a redacted summary from `auth.json` — never returns `access`, `refresh`, or `key`.
pub fn summarize_auth_map(map: &Map<String, Value>, now_ms: i64) -> Vec<StoredAuthEntry> {
    let mut entries = Vec::with_capacity(map.len());
    for (provider, value) in map {
        let Some(obj) = value.as_object() else {
            continue;
        };
        let credential_type = obj
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or("unknown")
            .to_string();
        let expires_at = obj.get("expires").and_then(Value::as_i64);
        let expired = expires_at.is_some_and(|exp| now_ms >= exp);
        let enterprise_url = obj
            .get("enterpriseUrl")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        entries.push(StoredAuthEntry {
            provider: provider.clone(),
            credential_type,
            expires_at,
            expired,
            enterprise_url,
        });
    }
    entries.sort_by(|left, right| left.provider.cmp(&right.provider));
    entries
}

pub fn validate_external_auth_url(raw_url: &str) -> Result<Url, String> {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() {
        return Err("授权链接不能为空。".to_string());
    }
    let url = Url::parse(trimmed).map_err(|err| format!("授权链接格式无效：{err}"))?;
    match url.scheme() {
        "https" => Ok(url),
        "http" => {
            let host = url.host_str().unwrap_or("");
            if host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1" {
                Ok(url)
            } else {
                Err("出于安全限制，仅允许打开 https:// 或本机 localhost 授权链接。".to_string())
            }
        }
        other => Err(format!("不支持的授权链接协议：{other}")),
    }
}

fn build_summary_at(path: &Path) -> Result<AuthSummaryResponse, String> {
    let (exists, map) = read_auth_object(path)?;
    Ok(AuthSummaryResponse {
        path: path.display().to_string(),
        exists,
        entries: summarize_auth_map(&map, now_millis()),
    })
}

fn save_api_key_at(path: &Path, provider: &str, api_key: &str) -> Result<AuthSummaryResponse, String> {
    let provider = provider.trim();
    let api_key = api_key.trim();
    if provider.is_empty() {
        return Err("供应商标识不能为空。".to_string());
    }
    if api_key.is_empty() {
        return Err("API Key 不能为空。".to_string());
    }

    let (_, mut map) = read_auth_object(path)?;
    map.insert(
        provider.to_string(),
        json!({
            "type": "api_key",
            "key": api_key,
        }),
    );
    write_auth_object(path, &map)?;
    build_summary_at(path)
}

fn remove_auth_at(path: &Path, provider: &str) -> Result<AuthSummaryResponse, String> {
    let provider = provider.trim();
    if provider.is_empty() {
        return Err("供应商标识不能为空。".to_string());
    }
    let (exists, mut map) = read_auth_object(path)?;
    if exists {
        map.remove(provider);
        write_auth_object(path, &map)?;
    }
    build_summary_at(path)
}

#[tauri::command]
pub async fn get_auth_summary() -> Result<AuthSummaryResponse, String> {
    let path = auth_json_path()?;
    build_summary_at(&path)
}

#[tauri::command]
pub async fn save_provider_api_key(
    app: AppHandle,
    request: SaveProviderApiKeyRequest,
) -> Result<AuthSummaryResponse, String> {
    let path = auth_json_path()?;
    let summary = save_api_key_at(&path, &request.provider, &request.api_key)?;
    crate::audit::ok(
        "auth.api_key.save",
        json!({ "provider": request.provider.trim() }),
    );
    let _ = app.emit(
        "picode-auth-changed",
        json!({ "provider": request.provider.trim(), "action": "save_api_key" }),
    );
    Ok(summary)
}

#[tauri::command]
pub async fn remove_provider_auth(
    app: AppHandle,
    request: RemoveProviderAuthRequest,
) -> Result<AuthSummaryResponse, String> {
    let path = auth_json_path()?;
    let summary = remove_auth_at(&path, &request.provider)?;
    crate::audit::ok(
        "auth.logout",
        json!({ "provider": request.provider.trim() }),
    );
    let _ = app.emit(
        "picode-auth-changed",
        json!({ "provider": request.provider.trim(), "action": "logout" }),
    );
    Ok(summary)
}

#[tauri::command]
pub async fn open_auth_url(app: AppHandle, url: String) -> Result<(), String> {
    let validated = validate_external_auth_url(&url)?;
    app.opener()
        .open_url(validated.as_str(), None::<&str>)
        .map_err(|err| format!("无法打开浏览器：{err}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn summarize_redacts_secrets_and_reports_expiry() {
        let mut map = Map::new();
        map.insert(
            "github-copilot".into(),
            json!({
                "type": "oauth",
                "refresh": "ghu_secret_refresh",
                "access": "tid_secret_access",
                "expires": 2_000_i64,
                "enterpriseUrl": "company.ghe.com"
            }),
        );
        map.insert(
            "openai".into(),
            json!({
                "type": "api_key",
                "key": "sk-super-secret"
            }),
        );

        let summary = summarize_auth_map(&map, 5_000);
        let serialized = serde_json::to_string(&summary).unwrap();
        assert!(!serialized.contains("ghu_secret_refresh"));
        assert!(!serialized.contains("tid_secret_access"));
        assert!(!serialized.contains("sk-super-secret"));
        assert_eq!(summary.len(), 2);
        assert_eq!(summary[0].provider, "github-copilot");
        assert!(summary[0].expired);
        assert_eq!(summary[0].enterprise_url.as_deref(), Some("company.ghe.com"));
        assert_eq!(summary[1].provider, "openai");
        assert!(!summary[1].expired);
    }

    #[test]
    fn save_and_remove_auth_round_trip() {
        let dir = std::env::temp_dir().join(format!(
            "picode-auth-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("auth.json");

        let saved = save_api_key_at(&path, "anthropic", "sk-ant-123").unwrap();
        assert!(saved.exists);
        assert_eq!(saved.entries.len(), 1);
        assert_eq!(saved.entries[0].provider, "anthropic");
        assert_eq!(saved.entries[0].credential_type, "api_key");

        let removed = remove_auth_at(&path, "anthropic").unwrap();
        assert!(removed.entries.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validates_external_auth_urls_strictly() {
        assert!(validate_external_auth_url("https://github.com/login/device").is_ok());
        assert!(validate_external_auth_url("http://localhost:1455/auth/callback").is_ok());
        assert!(validate_external_auth_url("http://127.0.0.1:53692/callback").is_ok());
        assert!(validate_external_auth_url("http://evil.example.com/phish").is_err());
        assert!(validate_external_auth_url("file:///etc/passwd").is_err());
        assert!(validate_external_auth_url("javascript:alert(1)").is_err());
    }
}

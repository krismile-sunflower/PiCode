//! Persistent work memories stored in `~/.pi/agent/picode-memory.json`
//! so Pi extensions (`memory-inject.ts`) and the workbench UI share one source of truth.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::commands::models::agent_dir;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkMemoryEntry {
    pub id: String,
    pub title: String,
    pub content: String,
    pub scope: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_path: Option<String>,
    pub enabled: bool,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkMemoriesPayload {
    #[serde(default = "default_auto_inject")]
    pub auto_inject: bool,
    #[serde(default)]
    pub entries: Vec<WorkMemoryEntry>,
}

fn default_auto_inject() -> bool {
    true
}

impl Default for WorkMemoriesPayload {
    fn default() -> Self {
        Self {
            auto_inject: true,
            entries: Vec::new(),
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveWorkMemoriesRequest {
    pub auto_inject: bool,
    pub entries: Vec<WorkMemoryEntry>,
}

fn memory_file_path(base_agent_dir: &Path) -> PathBuf {
    base_agent_dir.join("picode-memory.json")
}

#[tauri::command]
pub async fn get_work_memories() -> Result<WorkMemoriesPayload, String> {
    let base_agent_dir = agent_dir()?;
    read_memories_from(&memory_file_path(&base_agent_dir))
}

#[tauri::command]
pub async fn save_work_memories(
    request: SaveWorkMemoriesRequest,
) -> Result<WorkMemoriesPayload, String> {
    let base_agent_dir = agent_dir()?;
    let payload = WorkMemoriesPayload {
        auto_inject: request.auto_inject,
        entries: sanitize_entries(request.entries),
    };
    write_memories_to(&memory_file_path(&base_agent_dir), &payload)?;
    crate::audit::ok(
        "memory_save",
        serde_json::json!({
            "autoInject": payload.auto_inject,
            "count": payload.entries.len(),
        }),
    );
    Ok(payload)
}

fn sanitize_entries(entries: Vec<WorkMemoryEntry>) -> Vec<WorkMemoryEntry> {
    entries
        .into_iter()
        .filter(|item| !item.id.trim().is_empty() && !item.title.trim().is_empty())
        .map(|mut item| {
            item.scope = if item.scope == "project" {
                "project".to_string()
            } else {
                "global".to_string()
            };
            if item.scope == "global" {
                item.project_path = None;
            }
            item
        })
        .collect()
}

pub fn read_memories_from(path: &Path) -> Result<WorkMemoriesPayload, String> {
    if !path.exists() {
        return Ok(WorkMemoriesPayload::default());
    }
    let raw = fs::read_to_string(path)
        .map_err(|err| format!("Failed to read memories at {}: {err}", path.display()))?;
    if raw.trim().is_empty() {
        return Ok(WorkMemoriesPayload::default());
    }
    serde_json::from_str::<WorkMemoriesPayload>(&raw)
        .map_err(|err| format!("Failed to parse {}: {err}", path.display()))
}

pub fn write_memories_to(path: &Path, payload: &WorkMemoriesPayload) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| {
            format!(
                "Failed to create memory directory {}: {err}",
                parent.display()
            )
        })?;
    }
    let pretty = serde_json::to_string_pretty(payload)
        .map_err(|err| format!("Failed to serialize work memories: {err}"))?;
    let temp_path = path.with_extension("json.tmp");
    fs::write(&temp_path, format!("{pretty}\n"))
        .map_err(|err| format!("Failed to write {}: {err}", temp_path.display()))?;
    fs::rename(&temp_path, path).map_err(|err| {
        let _ = fs::remove_file(&temp_path);
        format!("Failed to save memories at {}: {err}", path.display())
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn read_missing_and_round_trip_work_memories() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("picode-memory-test-{nanos}"));
        let file = dir.join("picode-memory.json");

        let empty = read_memories_from(&file).unwrap();
        assert!(empty.auto_inject);
        assert!(empty.entries.is_empty());

        let payload = WorkMemoriesPayload {
            auto_inject: false,
            entries: vec![WorkMemoryEntry {
                id: "mem-1".to_string(),
                title: "Style Rule".to_string(),
                content: "Prefer early returns.".to_string(),
                scope: "project".to_string(),
                project_path: Some("d:/repo".to_string()),
                enabled: true,
                updated_at: 123456,
            }],
        };
        write_memories_to(&file, &payload).unwrap();
        let loaded = read_memories_from(&file).unwrap();
        assert_eq!(loaded, payload);

        let _ = fs::remove_dir_all(dir);
    }
}

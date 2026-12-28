//! Streaming workspace shell command execution for the interactive console tab.
//! Spawns commands inside a validated workspace directory via `tokio::process::Command`
//! and streams stdout/stderr lines on Tauri's `"picode-terminal-output"` event channel.

use std::path::{Path, PathBuf};
use std::process::Stdio;

use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::oneshot;

use crate::AppState;

pub const TERMINAL_OUTPUT_EVENT: &str = "picode-terminal-output";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOutputEvent {
    pub run_id: String,
    pub stream: String,
    pub chunk: String,
    pub done: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunWorkspaceCommandRequest {
    pub run_id: String,
    pub command: String,
    pub cwd: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KillWorkspaceCommandRequest {
    pub run_id: String,
}

fn resolve_command_cwd(raw_cwd: Option<&str>, fallback: Option<&str>) -> Result<PathBuf, String> {
    let candidate = raw_cwd
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| fallback.map(str::trim).filter(|s| !s.is_empty()));

    let dir = match candidate {
        Some(path) => PathBuf::from(path),
        None => dirs::home_dir()
            .ok_or_else(|| "无法解析默认工作目录。".to_string())?,
    };

    if !dir.exists() || !dir.is_dir() {
        return Err(format!("工作目录不存在或不可访问：{}", dir.display()));
    }
    Ok(dir)
}

fn validate_command_request(
    run_id: &str,
    command: &str,
    cwd: Option<&str>,
    fallback_cwd: Option<&str>,
) -> Result<(String, String, PathBuf), String> {
    let clean_run_id = run_id.trim();
    if clean_run_id.is_empty() {
        return Err("runId 不能为空。".to_string());
    }
    let clean_command = command.trim();
    if clean_command.is_empty() {
        return Err("执行命令不能为空。".to_string());
    }
    let dir = resolve_command_cwd(cwd, fallback_cwd)?;
    Ok((clean_run_id.to_string(), clean_command.to_string(), dir))
}

#[tauri::command]
pub async fn run_workspace_command(
    app: AppHandle,
    state: State<'_, AppState>,
    request: RunWorkspaceCommandRequest,
) -> Result<(), String> {
    let fallback_cwd = state
        .active_instance
        .lock()
        .ok()
        .and_then(|guard| guard.as_ref().map(|inst| inst.project_path.clone()));

    let (run_id, command, cwd) = validate_command_request(
        &request.run_id,
        &request.command,
        request.cwd.as_deref(),
        fallback_cwd.as_deref(),
    )?;

    crate::audit::ok(
        "terminal_run",
        json!({
            "runId": run_id,
            "cwd": cwd.display().to_string(),
            "command": command,
        }),
    );

    let mut cmd = build_shell_command(&command, &cwd);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|err| format!("启动命令失败：{err}"))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let (kill_tx, mut kill_rx) = oneshot::channel::<()>();
    {
        let mut kills = state
            .terminal_kills
            .lock()
            .map_err(|_| "terminal state lock poisoned".to_string())?;
        if let Some(prev) = kills.insert(run_id.clone(), kill_tx) {
            let _ = prev.send(());
        }
    }

    let app_handle = app.clone();
    let run_id_clone = run_id.clone();

    tauri::async_runtime::spawn(async move {
        let out_handle = stdout.map(|pipe| {
            let app_out = app_handle.clone();
            let id_out = run_id_clone.clone();
            tauri::async_runtime::spawn(async move {
                let mut lines = BufReader::new(pipe).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_out.emit(
                        TERMINAL_OUTPUT_EVENT,
                        TerminalOutputEvent {
                            run_id: id_out.clone(),
                            stream: "stdout".to_string(),
                            chunk: format!("{line}\n"),
                            done: false,
                            exit_code: None,
                        },
                    );
                }
            })
        });

        let err_handle = stderr.map(|pipe| {
            let app_err = app_handle.clone();
            let id_err = run_id_clone.clone();
            tauri::async_runtime::spawn(async move {
                let mut lines = BufReader::new(pipe).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_err.emit(
                        TERMINAL_OUTPUT_EVENT,
                        TerminalOutputEvent {
                            run_id: id_err.clone(),
                            stream: "stderr".to_string(),
                            chunk: format!("{line}\n"),
                            done: false,
                            exit_code: None,
                        },
                    );
                }
            })
        });

        let mut killed = false;
        let exit_code = tokio::select! {
            _ = &mut kill_rx => {
                killed = true;
                let _ = child.kill().await;
                let _ = child.wait().await;
                None
            }
            status = child.wait() => {
                status.ok().and_then(|s| s.code())
            }
        };

        if let Some(handle) = out_handle {
            let _ = handle.await;
        }
        if let Some(handle) = err_handle {
            let _ = handle.await;
        }

        if let Ok(mut kills) = app_handle.state::<AppState>().terminal_kills.lock() {
            kills.remove(&run_id_clone);
        }

        let _ = app_handle.emit(
            TERMINAL_OUTPUT_EVENT,
            TerminalOutputEvent {
                run_id: run_id_clone,
                stream: "system".to_string(),
                chunk: if killed { "[命令已手动停止]\n".to_string() } else { String::new() },
                done: true,
                exit_code: if killed { Some(-1) } else { exit_code },
            },
        );
    });

    Ok(())
}

#[tauri::command]
pub async fn kill_workspace_command(
    state: State<'_, AppState>,
    request: KillWorkspaceCommandRequest,
) -> Result<bool, String> {
    let sender = {
        let mut kills = state
            .terminal_kills
            .lock()
            .map_err(|_| "terminal state lock poisoned".to_string())?;
        kills.remove(request.run_id.trim())
    };
    if let Some(tx) = sender {
        let _ = tx.send(());
        Ok(true)
    } else {
        Ok(false)
    }
}

pub fn kill_all_terminals(state: &AppState) {
    if let Ok(mut kills) = state.terminal_kills.lock() {
        for (_id, tx) in kills.drain() {
            let _ = tx.send(());
        }
    }
}

fn build_shell_command(command: &str, cwd: &Path) -> Command {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-Command", command]);
        cmd.current_dir(cwd);
        cmd.creation_flags(0x0800_0000);
        cmd
    }
    #[cfg(not(windows))]
    {
        let mut cmd = Command::new("sh");
        cmd.args(["-lc", command]);
        cmd.current_dir(cwd);
        cmd
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn rejects_empty_command_and_missing_cwd() {
        assert!(validate_command_request("run-1", "   ", None, None).is_err());
        assert!(validate_command_request(" ", "echo hi", None, None).is_err());
        assert!(
            validate_command_request("run-1", "echo hi", Some("d:/definitely-missing-dir-xyz-999"), None)
                .is_err()
        );
    }

    #[test]
    fn accepts_valid_command_and_existing_cwd() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("picode-term-test-{nanos}"));
        fs::create_dir_all(&dir).unwrap();

        let (id, cmd, resolved) =
            validate_command_request("run-2", "echo hello", Some(&dir.to_string_lossy()), None)
                .unwrap();
        assert_eq!(id, "run-2");
        assert_eq!(cmd, "echo hello");
        assert_eq!(resolved, dir);

        let _ = fs::remove_dir_all(dir);
    }
}

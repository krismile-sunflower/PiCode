mod audit;
mod commands;
mod rpc;
mod settings;
mod tray;
mod ws;

use std::collections::HashMap;
use std::process::{Child, ChildStdin};
use std::sync::atomic::AtomicU64;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::Manager;
use tokio::sync::oneshot;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PiInstance {
    pub pid: u32,
    #[serde(default)]
    pub port: Option<u16>,
    #[serde(default)]
    pub transport: PiTransport,
    #[serde(default)]
    pub session_file: Option<String>,
    pub project_path: String,
    #[serde(default)]
    pub no_folder: bool,
    pub started_at: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PiTransport {
    Rpc,
    #[default]
    Mirror,
}

pub struct RpcPending {
    pub pid: u32,
    pub sender: oneshot::Sender<Value>,
}

#[derive(Default)]
pub struct AppState {
    pub pi_children: Mutex<HashMap<u32, Child>>,
    pub active_pid: Mutex<Option<u32>>,
    pub active_instance: Mutex<Option<PiInstance>>,
    pub rpc_writers: Mutex<HashMap<u32, ChildStdin>>,
    pub rpc_pending: Mutex<HashMap<String, RpcPending>>,
    pub rpc_next_id: AtomicU64,
    pub ws_sender: Mutex<Option<tokio::sync::mpsc::UnboundedSender<String>>>,
    pub terminal_kills: Mutex<HashMap<String, oneshot::Sender<()>>>,
}


fn register_global_shortcuts(app: &tauri::AppHandle) {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

    let gs = app.global_shortcut();

    if let Err(error) = gs.on_shortcut("Ctrl+Alt+T", |app, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            tray::toggle_window(app);
        }
    }) {
        settings::append_desktop_log(format!(
            "skipped global shortcut Ctrl+Alt+T: {error}"
        ));
    } else {
        settings::append_desktop_log("registered global shortcut Ctrl+Alt+T");
    }

    if let Err(error) = gs.on_shortcut("Ctrl+Alt+N", |app, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            let _ = tauri::Emitter::emit(app, "pi-studio-command", "show-launcher");
            tray::show_window(app);
        }
    }) {
        settings::append_desktop_log(format!(
            "skipped global shortcut Ctrl+Alt+N: {error}"
        ));
    } else {
        settings::append_desktop_log("registered global shortcut Ctrl+Alt+N");
    }
}

pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--from-autostart"]),
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            commands::api::api_request,
            commands::auth::get_auth_summary,
            commands::auth::save_provider_api_key,
            commands::auth::remove_provider_auth,
            commands::auth::open_auth_url,
            commands::automations::list_automations,
            commands::automations::run_automation,
            commands::automations::save_automations,
            commands::desktop::get_desktop_settings,
            commands::desktop::ensure_default_pi_session,
            commands::desktop::save_desktop_settings,
            commands::desktop::pick_project_folder,
            commands::desktop::set_autostart,
            commands::desktop::is_autostart_enabled,
            commands::desktop::notify_desktop,
            commands::desktop::open_audit_log,
            commands::desktop::check_app_update,
            commands::desktop::install_app_update,
            commands::desktop::open_project_window,
            commands::extensions::install_pi_extension,
            commands::extensions::list_pi_extensions,
            commands::packages::install_pi_package,
            commands::packages::list_pi_packages,
            commands::packages::remove_pi_package,
            commands::packages::search_pi_packages,
            commands::prompts::list_pi_prompts,
            commands::prompts::save_pi_prompt,
            commands::prompts::delete_pi_prompt,
            commands::skills::list_pi_skills,
            commands::skills::save_pi_skill,
            commands::skills::toggle_pi_skill,
            commands::skills::delete_pi_skill,
            commands::memory::get_work_memories,
            commands::memory::save_work_memories,
            commands::mcp::get_mcp_config,
            commands::mcp::save_mcp_config,
            commands::terminal::run_workspace_command,
            commands::terminal::kill_workspace_command,
            commands::files::list_files,
            commands::files::search_project_files,
            commands::files::read_project_instructions,
            commands::files::write_project_instructions,
            commands::git::apply_git_patch,
            commands::git::commit_git,
            commands::git::create_git_snapshot,
            commands::git::list_git_branches,
            commands::git::get_git_status,
            commands::git::get_git_file_diff,
            commands::git::pull_git,
            commands::git::push_git,
            commands::git::stage_all_git,
            commands::git::stage_git_files,
            commands::git::unstage_all_git,
            commands::git::unstage_git_files,
            commands::models::get_models_config,
            commands::models::get_pi_model_defaults,
            commands::models::save_models_config,
            commands::models::set_pi_model_defaults,
            commands::models::fetch_provider_models,
            commands::models::test_provider_model,
            commands::models::complete_prompt_text,
            commands::models::open_models_config,
            commands::models::restore_models_config,
            commands::sidecar::get_pi_runtime_info,
            commands::sidecar::check_pi_update,
            commands::sidecar::update_pi_runtime,
            commands::sidecar::start_pi,
            commands::sidecar::stop_pi,
            commands::sidecar::list_instances,
            commands::sidecar::switch_instance,
            commands::sidecar::stop_instance,
            commands::sessions::list_local_sessions,
            commands::worktrees::create_session_worktree,
            commands::worktrees::list_session_worktrees,
            commands::worktrees::remove_session_worktree,
            rpc::client::pi_rpc_connect,
            rpc::client::pi_rpc_disconnect,
            rpc::client::pi_rpc_send,
            ws::client::ws_connect,
            ws::client::ws_disconnect,
            ws::client::ws_send,
        ])

        .setup(|app| {
            // The host app previously had no update path at all: a security fix
            // could only reach users who happened to re-download the installer.
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            tray::install(app.handle())?;
            tray::install_menu(app.handle())?;
            register_global_shortcuts(app.handle());
            commands::automations::spawn_scheduler(app.handle().clone());
            // Align native title/menu bar with the app's default dark chrome until
            // the frontend applies the saved theme.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_theme(Some(tauri::Theme::Dark));
            }
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                settings::append_desktop_log("setup auto-start task entered");
                match settings::default_launch_target() {
                    Ok(target) => {
                        settings::append_desktop_log(format!(
                            "default target path={} no_folder={}",
                            target.path, target.no_folder
                        ));
                        let state = app_handle.state::<AppState>();
                        if let Err(error) = commands::sidecar::start_pi_process(
                            app_handle.clone(),
                            state,
                            commands::sidecar::StartPiRequest {
                                path: Some(target.path),
                                no_folder: Some(target.no_folder),
                                port: None,
                            },
                        )
                        .await
                        {
                            settings::append_desktop_log(format!("auto-start failed: {error}"));
                            let _ = tauri::Emitter::emit(
                                &app_handle,
                                "tau-pi-status",
                                serde_json::json!({
                                    "status": "error",
                                    "error": error,
                                }),
                            );
                        }
                    }
                    Err(error) => {
                        settings::append_desktop_log(format!(
                            "default target resolution failed: {error}"
                        ));
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while running PiCode")
        // Tauri does not reap child processes for us. Without an exit hook the
        // spawned `pi` sidecars survive the window on Windows, keeping their
        // mirror ports bound and drifting the next launch to a higher port.
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                commands::terminal::kill_all_terminals(&app_handle.state::<AppState>());
                commands::sidecar::shutdown_all(&app_handle.state::<AppState>());
            }
        });}

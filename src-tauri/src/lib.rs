mod commands_chat;
mod commands_fs;
mod commands_prism;

use commands_chat::ActiveStreams;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[derive(Default)]
struct PendingDeepLink(Mutex<Option<String>>);

#[tauri::command]
fn take_pending_deep_link(state: State<'_, PendingDeepLink>) -> Option<String> {
    state.0.lock().ok().and_then(|mut g| g.take())
}

fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(false);
        if visible && focused {
            let _ = win.hide();
        } else {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

fn handle_deep_link_url(app: &AppHandle, url: String) {
    if !url.starts_with("lengchuang://") {
        return;
    }
    if let Some(state) = app.try_state::<PendingDeepLink>() {
        if let Ok(mut guard) = state.0.lock() {
            *guard = Some(url.clone());
        }
    }
    focus_main_window(app);
    let _ = app.emit("prism-deep-link", url);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ActiveStreams::default())
        .manage(PendingDeepLink::default())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            for arg in argv {
                if arg.starts_with("lengchuang://") {
                    handle_deep_link_url(app, arg);
                    return;
                }
            }
            focus_main_window(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_main_window(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            // Register lengchuang:// deep-link listener
            let handle_for_dl = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    handle_deep_link_url(&handle_for_dl, url.to_string());
                }
            });
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                for url in urls {
                    handle_deep_link_url(app.handle(), url.to_string());
                }
            }

            // Global shortcut: Option+Space (macOS) / Alt+Space (Windows/Linux)
            let shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Space);
            let _ = app.global_shortcut().register(shortcut);

            // Native system tray
            let show_i = MenuItem::with_id(app, "show", "显示 / 隐藏窗口 (Option/Alt+Space)", true, None::<&str>)?;
            let new_i = MenuItem::with_id(app, "new_chat", "新建智能任务", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "退出棱创 AI", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &new_i, &quit_i])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("棱创 AI 桌面版")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => toggle_main_window(app),
                    "new_chat" => {
                        focus_main_window(app);
                        let _ = app.emit("prism-new-chat", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            take_pending_deep_link,
            commands_fs::get_default_workdir,
            commands_fs::fs_list_dir,
            commands_fs::fs_read_file,
            commands_fs::fs_write_file,
            commands_fs::fs_edit_file,
            commands_fs::fs_search_files,
            commands_fs::shell_run,
            commands_fs::skills_list_installed,
            commands_fs::skills_write_package,
            commands_fs::skills_read_md,
            commands_fs::skills_delete,
            commands_fs::skills_scan_external,
            commands_fs::skills_import_dir,
            commands_fs::skills_read_folder,
            commands_prism::state_load,
            commands_prism::state_save,
            commands_prism::http_request,
            commands_prism::prism_push_workspace,
            commands_prism::prism_pull_project,
            commands_prism::cli_detect_external,
            commands_prism::cli_bootstrap_external,
            commands_chat::chat_stream_start,
            commands_chat::chat_stream_abort,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lengchuang AI desktop");
}

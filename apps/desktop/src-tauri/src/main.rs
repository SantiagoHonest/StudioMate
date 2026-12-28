// Hides the extra console window on Windows release builds; harmless on macOS.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod host;
mod keychain;
mod window;

use host::Host;
use serde_json::Value;
use tauri::{Manager, RunEvent, State, WebviewWindow, WindowEvent};

/// Forwards a named method to the trusted process, which checks it again; there is no shell,
/// file or network access from the web view.
#[tauri::command]
async fn host_call(host: State<'_, Host>, method: String, params: Value) -> Result<Value, Value> {
    host.call(method, params).await
}

/// Saves a provider key in the keychain. It is never returned to the web view.
#[tauri::command]
fn secret_set(provider: String, key: String, base_url: Option<String>) -> Result<Value, String> {
    if !keychain::PROVIDERS.contains(&provider.as_str()) || key.len() > 512 {
        return Err("Invalid provider or key".into());
    }
    let base_url = match provider.as_str() {
        "compatible" => match base_url {
            Some(url) if keychain::allowed_base_url(&url) && url.len() <= 256 => Some(url),
            _ => return Err("Use https, or http only on this computer".into()),
        },
        _ => None,
    };
    if provider != "compatible" && key.trim().is_empty() {
        return Err("The key is empty".into());
    }
    let secret = serde_json::json!({ "key": key.trim(), "baseUrl": base_url });
    keychain::store(&provider, &secret)?;
    Ok(keychain::status())
}

#[tauri::command]
fn secret_delete(provider: String) -> Result<Value, String> {
    if !keychain::PROVIDERS.contains(&provider.as_str()) {
        return Err("Invalid provider".into());
    }
    keychain::remove(&provider)?;
    Ok(keychain::status())
}

#[tauri::command]
fn secret_status() -> Value {
    keychain::status()
}

/// Companion mode: a narrow window that can stay above Ableton.
#[tauri::command]
fn window_mode(window: WebviewWindow, compact: bool, on_top: bool) -> Result<(), String> {
    window::apply_mode(&window, compact, on_top).map_err(|error| error.to_string())
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let resources = app.path().resource_dir().ok();
            let host = Host::start(resources, app.handle().clone()).map_err(|e| e.to_string())?;
            app.manage(host);
            if let Some(window) = app.get_webview_window("main") {
                window::restore(&window);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
                window::remember(window);
            }
        })
        .invoke_handler(tauri::generate_handler![
            host_call,
            secret_set,
            secret_delete,
            secret_status,
            window_mode
        ])
        .build(tauri::generate_context!())
        .expect("StudioMate could not start");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            // Closing the pipe tells the host to lock Live and exit.
            handle.state::<Host>().shutdown();
        }
    });
}

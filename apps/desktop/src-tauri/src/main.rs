// Hides the extra console window on Windows release builds; harmless on macOS.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod host;

use host::Host;
use serde_json::Value;
use tauri::{Manager, RunEvent, State};

/// The only command the interface has. It forwards a named method to the trusted process,
/// which checks it again; there is no shell, file or network access from the web view.
#[tauri::command]
async fn host_call(host: State<'_, Host>, method: String, params: Value) -> Result<Value, Value> {
    host.call(method, params).await
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let resources = app.path().resource_dir().ok();
            let host = Host::start(resources).map_err(|error| error.to_string())?;
            app.manage(host);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![host_call])
        .build(tauri::generate_context!())
        .expect("StudioMate could not start");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            // Closing the pipe tells the host to lock Live and exit.
            handle.state::<Host>().shutdown();
        }
    });
}

mod sidecar;

use tauri_plugin_window_state::{AppHandleExt, StateFlags};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(sidecar::SupervisedChildren::default())
        .setup(|app| {
            sidecar::spawn_all(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building the writing assistant desktop shell")
        .run(|app_handle, event| {
            if let tauri::RunEvent::ExitRequested { .. } = event {
                let _ = app_handle.save_window_state(StateFlags::all());
                sidecar::shutdown(app_handle);
            }
        });
}

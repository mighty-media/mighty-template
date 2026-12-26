mod db;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            app.manage(db::Database::open(&directory.join("app.sqlite"))?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![db::db_query, db::db_batch])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}

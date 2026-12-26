fn main() {
    tauri_build::try_build(
        // Registering our commands puts them under the capability system.
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&["db_query", "db_batch"]),
        ),
    )
    .expect("failed to run tauri-build");
}

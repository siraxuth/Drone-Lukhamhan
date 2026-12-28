fn main() {
    let attributes =
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "list_ports",
            "open_account_link",
            "open_port",
            "write_port",
            "set_port_signals",
            "close_port",
            "take_launch_project",
            "read_project_file",
            "read_project_bytes",
            "save_project_bytes",
            "complete_project_open",
            "save_project_file",
            "save_editor_theme",
            "recent_projects",
            "clear_recent_projects",
            "load_studio_storage",
            "save_studio_storage_entry",
            "remove_studio_storage_entry",
            "prepare_update",
            "fc_log",
            "fc_tools",
            "fc_import_stock",
            "fc_status",
            "fc_flash",
            "fc_low_alt",
        ]));
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}

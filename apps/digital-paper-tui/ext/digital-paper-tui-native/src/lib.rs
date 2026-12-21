//! Rust bridge for the Digital Paper desktop app.

use digital_paper::{
    DeviceStatus, DeviceSummary, DigitalPaperClient, RemoteEntry, RemoteEntryType,
    RustProviderError, WifiNetwork,
};
use nsh_core::prelude::*;
use serde_json::Value;

#[native_module("digital-paper-tui-native")]
fn native(registry: &mut Registry) {
    registry.module::<Dpt>();
}

fn error_message(error: RustProviderError) -> String {
    error.to_string()
}

async fn blocking_call<T, F>(operation: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    blocking(operation)
        .await
        .map_err(|error| error.to_string())?
}

fn connected_client(addr: Option<String>, serial: Option<String>) -> Result<DigitalPaperClient, String> {
    let client = DigitalPaperClient::new();
    client
        .connect(addr, serial, None)
        .map_err(error_message)?;
    Ok(client)
}

#[derive(Clone, JsObject)]
pub struct JsDevice {
    pub id: String,
    pub serial: Option<String>,
    pub name: String,
    pub reachable_addrs: Vec<String>,
    pub paired: bool,
}

#[derive(Clone, JsObject)]
pub struct JsEntry {
    pub path: String,
    pub name: String,
    pub entry_type: String,
    pub size: Option<u64>,
    pub modified_at: Option<String>,
}

#[derive(Clone, JsObject)]
pub struct JsBattery {
    pub level_percent: Option<u32>,
    pub charging: bool,
}

#[derive(Clone, JsObject)]
pub struct JsStorage {
    pub total_bytes: Option<u64>,
    pub free_bytes: Option<u64>,
}

#[derive(Clone, JsObject)]
pub struct JsStatus {
    pub battery: JsBattery,
    pub storage: JsStorage,
    pub firmware_version: Option<String>,
    pub owner: Option<String>,
    pub wifi_enabled: bool,
}

#[derive(Clone, JsObject)]
pub struct JsWifiNetwork {
    pub id: Option<String>,
    pub ssid: String,
    pub security: String,
    pub connected: bool,
}

fn device(value: DeviceSummary) -> JsDevice {
    JsDevice {
        id: value.id,
        serial: value.serial,
        name: value.name,
        reachable_addrs: value.reachable_addrs,
        paired: value.paired,
    }
}

fn entry(value: RemoteEntry) -> JsEntry {
    JsEntry {
        path: value.path,
        name: value.name,
        entry_type: match value.entry_type {
            RemoteEntryType::Document => "document".into(),
            RemoteEntryType::Folder => "folder".into(),
            RemoteEntryType::Unknown => "unknown".into(),
        },
        size: value.size,
        modified_at: value.modified_at,
    }
}

fn status(value: DeviceStatus) -> JsStatus {
    JsStatus {
        battery: JsBattery {
            level_percent: value.battery.level_percent.map(u32::from),
            charging: value.battery.charging,
        },
        storage: JsStorage {
            total_bytes: value.storage.total_bytes,
            free_bytes: value.storage.free_bytes,
        },
        firmware_version: value.firmware_version,
        owner: value.owner,
        wifi_enabled: value.wifi_enabled,
    }
}

fn wifi(value: WifiNetwork) -> JsWifiNetwork {
    JsWifiNetwork {
        id: value.id,
        ssid: value.ssid,
        security: value.security,
        connected: value.connected,
    }
}

/// Digital Paper device operations used by the desktop UI.
#[module]
pub struct Dpt;

#[module]
impl Dpt {
    /// Finds reachable Digital Paper devices on the local network.
    pub async fn discover() -> Result<Vec<JsDevice>, String> {
        blocking_call(|| {
            DigitalPaperClient::new()
                .discover_devices()
                .map(|devices| devices.into_iter().map(device).collect())
                .map_err(error_message)
        })
        .await
    }

    /// Connects to a device by address or serial number.
    pub async fn connect(addr: Option<String>, serial: Option<String>) -> Result<JsDevice, String> {
        blocking_call(move || {
            DigitalPaperClient::new()
                .connect(addr, serial, None)
                .map(device)
                .map_err(error_message)
        })
        .await
    }

    /// Completes pairing with the eight digit device PIN.
    pub async fn pair(addr: String, pin: String) -> Result<JsDevice, String> {
        blocking_call(move || {
            let client = connected_client(Some(addr), None)?;
            client.pair(pin).map(device).map_err(error_message)
        })
        .await
    }

    /// Lists all remote entries below a path.
    pub async fn entries(addr: Option<String>, serial: Option<String>, path: String) -> Result<Vec<JsEntry>, String> {
        blocking_call(move || {
            connected_client(addr, serial)?
                .list_entries(path)
                .map(|entries| entries.into_iter().map(entry).collect())
                .map_err(error_message)
        })
        .await
    }

    /// Lists all remote documents.
    pub async fn documents(addr: Option<String>, serial: Option<String>) -> Result<Vec<JsEntry>, String> {
        blocking_call(move || {
            connected_client(addr, serial)?
                .list_document_entries()
                .map(|entries| entries.into_iter().map(entry).collect())
                .map_err(error_message)
        })
        .await
    }

    /// Lists all remote folders.
    pub async fn folders(addr: Option<String>, serial: Option<String>) -> Result<Vec<JsEntry>, String> {
        blocking_call(move || {
            connected_client(addr, serial)?
                .list_folders()
                .map(|entries| entries.into_iter().map(entry).collect())
                .map_err(error_message)
        })
        .await
    }

    /// Reads device status.
    pub async fn status(addr: Option<String>, serial: Option<String>) -> Result<JsStatus, String> {
        blocking_call(move || {
            connected_client(addr, serial)?
                .device_info()
                .map(status)
                .map_err(error_message)
        })
        .await
    }

    /// Lists available templates.
    pub async fn templates(addr: Option<String>, serial: Option<String>) -> Result<Value, String> {
        blocking_call(move || {
            connected_client(addr, serial)?
                .list_templates()
                .map_err(error_message)
        })
        .await
    }

    /// Lists configured Wi-Fi networks.
    pub async fn wifi(addr: Option<String>, serial: Option<String>) -> Result<Vec<JsWifiNetwork>, String> {
        blocking_call(move || {
            connected_client(addr, serial)?
                .list_wifi()
                .map(|networks| networks.into_iter().map(wifi).collect())
                .map_err(error_message)
        })
        .await
    }

    /// Deletes a remote entry.
    pub async fn delete(addr: Option<String>, serial: Option<String>, path: String) -> Result<(), String> {
        blocking_call(move || {
            connected_client(addr, serial)?.delete(path).map_err(error_message)
        })
        .await
    }

    /// Uploads a local document to a remote path.
    pub async fn upload(addr: Option<String>, serial: Option<String>, local_path: String, remote_path: String) -> Result<(), String> {
        blocking_call(move || {
            connected_client(addr, serial)?.upload(local_path, remote_path).map_err(error_message)
        })
        .await
    }

    /// Downloads a remote document to a local path.
    pub async fn download(addr: Option<String>, serial: Option<String>, remote_path: String, local_path: String) -> Result<(), String> {
        blocking_call(move || {
            connected_client(addr, serial)?.download(remote_path, local_path).map_err(error_message)
        })
        .await
    }

    /// Creates a remote folder.
    pub async fn create_folder(addr: Option<String>, serial: Option<String>, path: String) -> Result<(), String> {
        blocking_call(move || {
            connected_client(addr, serial)?.create_folder(path).map_err(error_message)
        })
        .await
    }

    /// Moves a remote document or folder.
    pub async fn move_entry(addr: Option<String>, serial: Option<String>, source: String, destination: String) -> Result<(), String> {
        blocking_call(move || {
            connected_client(addr, serial)?.move_entry(source, destination).map_err(error_message)
        })
        .await
    }

    /// Copies a remote document or folder.
    pub async fn copy_entry(addr: Option<String>, serial: Option<String>, source: String, destination: String) -> Result<(), String> {
        blocking_call(move || {
            connected_client(addr, serial)?.copy_entry(source, destination).map_err(error_message)
        })
        .await
    }

    /// Synchronizes a local folder with a remote folder.
    pub async fn sync(addr: Option<String>, serial: Option<String>, local_path: String, remote_path: String, dry_run: bool, assume_yes: bool) -> Result<Value, String> {
        blocking_call(move || {
            connected_client(addr, serial)?.sync_folder(local_path, remote_path, dry_run, assume_yes).map_err(error_message)
        })
        .await
    }

    /// Returns a JPEG screenshot of the device display.
    pub async fn screenshot(addr: Option<String>, serial: Option<String>) -> Result<Vec<u8>, String> {
        blocking_call(move || {
            connected_client(addr, serial)?.take_screenshot().map_err(error_message)
        })
        .await
    }

    /// Opens a document on the device display.
    pub async fn display(addr: Option<String>, serial: Option<String>, document_id: String, page: u32) -> Result<(), String> {
        blocking_call(move || {
            connected_client(addr, serial)?.display_document(document_id, page).map_err(error_message)
        })
        .await
    }
}

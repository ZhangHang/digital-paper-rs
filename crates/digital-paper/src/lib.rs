mod client;
mod domain;

pub use client::{DigitalPaperClient, RustProviderError};
pub use domain::{
    BatteryStatus, DeviceStatus, DeviceSummary, RemoteEntry, RemoteEntryType, StorageStatus,
    TransportKind, WifiConfigInput, WifiNetwork, DEFAULT_DEVICE_HOST,
};

use anyhow::{Context, Result};
use clap::{CommandFactory, Parser, Subcommand};
use digital_paper::{DigitalPaperClient, WifiConfigInput};
use serde::Serialize;
use serde_json::Value;
use std::{
    fs,
    io::{self, Write},
    path::Path,
    process::{Command as ProcessCommand, Stdio},
};

const ROOT: &str = "Document";

#[derive(Debug, Parser)]
#[command(
    name = "dpt",
    about = "Remote control for Digital Paper and compatible readers",
    disable_help_subcommand = true
)]
struct Cli {
    #[arg(long)]
    client_id: Option<String>,
    #[arg(long)]
    key: Option<String>,
    #[arg(long)]
    addr: Option<String>,
    #[arg(long)]
    serial: Option<String>,
    #[arg(long = "yes", short = 'y')]
    assume_yes: bool,
    #[arg(long, short = 'q')]
    quiet: bool,
    #[command(subcommand)]
    command: Command,
}

#[derive(Debug, Subcommand)]
enum Command {
    Register,
    ListDocuments,
    ListFolders,
    ListTemplates,
    DocumentInfo {
        remote_path: Option<String>,
    },
    Upload {
        local_path: String,
        remote_path: Option<String>,
    },
    UploadTemplate {
        local_path: String,
        template_name: Option<String>,
    },
    Download {
        remote_path: String,
        local_path: String,
    },
    Delete {
        remote_path: String,
    },
    DeleteFolder {
        remote_path: String,
    },
    DeleteTemplate {
        template_name: String,
    },
    NewFolder {
        remote_path: String,
    },
    MoveDocument {
        old_path: String,
        new_path: String,
    },
    CopyDocument {
        old_path: String,
        new_path: String,
    },
    Wifi,
    WifiList,
    WifiScan,
    WifiAdd {
        config_file: String,
    },
    WifiDel {
        config_file: String,
    },
    WifiEnable,
    WifiDisable,
    GetConfiguration {
        path: String,
    },
    SetConfiguration {
        path: String,
    },
    DisplayDocument {
        remote_path: String,
        #[arg(default_value_t = 1)]
        page: u32,
    },
    UpdateFirmware {
        local_path: String,
    },
    Sync {
        local_path: String,
        #[arg(default_value = ROOT)]
        remote_path: String,
    },
    Screenshot {
        filename: String,
    },
    InstallPrintService,
    Help {
        command: Option<String>,
    },
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    if let Command::Help { command } = cli.command {
        return print_help(command);
    }
    let provider = match (&cli.client_id, &cli.key) {
        (Some(client_id), Some(key)) => DigitalPaperClient::with_credentials(client_id, key)?,
        (None, None) => DigitalPaperClient::new(),
        _ => anyhow::bail!("--client-id and --key must be supplied together"),
    };
    let addr = cli.addr.clone();
    let serial = cli.serial.clone();
    match cli.command {
        Command::Register => register(&provider, cli.addr, cli.serial)?,
        Command::ListDocuments => {
            connect(&provider, addr.clone(), serial.clone())?;
            print_entries(provider.list_document_entries()?)?;
        }
        Command::ListFolders => {
            connect(&provider, addr.clone(), serial.clone())?;
            print_entries(provider.list_folders()?)?;
        }
        Command::ListTemplates => {
            connect(&provider, addr.clone(), serial.clone())?;
            print_value(provider.list_templates()?)?;
        }
        Command::DocumentInfo { remote_path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            if let Some(path) = remote_path {
                print_value(provider.document_info(add_root(&path))?)?;
            } else {
                print_entries(provider.list_all_entries()?)?;
            }
        }
        Command::Upload {
            local_path,
            remote_path,
        } => {
            connect(&provider, addr.clone(), serial.clone())?;
            let target = remote_path
                .map(|p| add_root(&p))
                .unwrap_or_else(|| format!("{ROOT}/{}", file_name(&local_path)));
            provider.upload(local_path, target)?;
        }
        Command::UploadTemplate {
            local_path,
            template_name,
        } => {
            connect(&provider, addr.clone(), serial.clone())?;
            let name = template_name.unwrap_or_else(|| file_name(&local_path));
            provider.upload_template(local_path, name)?;
        }
        Command::Download {
            remote_path,
            local_path,
        } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.download(add_root(&remote_path), local_path)?;
        }
        Command::Delete { remote_path } | Command::DeleteFolder { remote_path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.delete(add_root(&remote_path))?;
        }
        Command::DeleteTemplate { template_name } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.delete_template(template_name)?;
        }
        Command::NewFolder { remote_path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.create_folder(add_root(&remote_path))?;
        }
        Command::MoveDocument { old_path, new_path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.move_entry(add_root(&old_path), add_root(&new_path))?;
        }
        Command::CopyDocument { old_path, new_path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.copy_entry(add_root(&old_path), add_root(&new_path))?;
        }
        Command::Wifi => {
            connect(&provider, addr.clone(), serial.clone())?;
            print_value(provider.wifi_enabled()?)?;
        }
        Command::WifiList => {
            connect(&provider, addr.clone(), serial.clone())?;
            print_entries(provider.list_wifi()?)?;
        }
        Command::WifiScan => {
            connect(&provider, addr.clone(), serial.clone())?;
            print_entries(provider.scan_wifi()?)?;
        }
        Command::WifiAdd { config_file } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.add_wifi_full(read_json(&config_file)?)?;
        }
        Command::WifiDel { config_file } => {
            connect(&provider, addr.clone(), serial.clone())?;
            let cfg: WifiConfigInput = read_json(&config_file)?;
            provider.remove_wifi(cfg.ssid, cfg.security)?;
        }
        Command::WifiEnable => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.toggle_wifi(true)?;
        }
        Command::WifiDisable => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.toggle_wifi(false)?;
        }
        Command::GetConfiguration { path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            write_json(&path, &provider.get_config()?)?;
        }
        Command::SetConfiguration { path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.set_config(read_json(&path)?)?;
        }
        Command::DisplayDocument { remote_path, page } => {
            connect(&provider, addr.clone(), serial.clone())?;
            let info = provider.document_info(add_root(&remote_path))?;
            let id = info
                .get("entry_id")
                .and_then(Value::as_str)
                .context("document has no entry_id")?;
            provider.display_document(id.to_string(), page)?;
        }
        Command::UpdateFirmware { local_path } => {
            connect(&provider, addr.clone(), serial.clone())?;
            provider.update_firmware(local_path)?;
        }
        Command::Sync {
            local_path,
            remote_path,
        } => {
            connect(&provider, addr.clone(), serial.clone())?;
            print_value(provider.sync_folder(
                local_path,
                add_root(&remote_path),
                false,
                cli.assume_yes,
            )?)?;
        }
        Command::Screenshot { filename } => {
            connect(&provider, addr.clone(), serial.clone())?;
            fs::write(&filename, provider.take_screenshot()?)
                .with_context(|| format!("failed to write {filename}"))?;
        }
        Command::InstallPrintService => install_print_service(&cli)?,
        Command::Help { .. } => unreachable!(),
    }
    Ok(())
}

fn connect(
    provider: &DigitalPaperClient,
    addr: Option<String>,
    serial: Option<String>,
) -> Result<()> {
    provider
        .connect(addr, serial, None)
        .map(|_| ())
        .context("failed to connect")
}

fn register(
    provider: &DigitalPaperClient,
    addr: Option<String>,
    serial: Option<String>,
) -> Result<()> {
    let device = provider
        .connect(addr, serial, None)
        .context("failed to discover reader")?;
    let address = device
        .reachable_addrs
        .first()
        .context("reader has no address")?
        .clone();
    provider
        .begin_pair_for_address(&address)
        .context("failed to request pairing PIN")?;
    print!("Please enter the PIN shown on the reader: ");
    io::stdout().flush()?;
    let mut pin = String::new();
    io::stdin().read_line(&mut pin)?;
    provider
        .pair(pin.trim().to_string())
        .context("pairing failed")?;
    Ok(())
}

fn add_root(path: &str) -> String {
    let path = path.trim_matches('/');
    if path == ROOT || path.starts_with("Document/") {
        path.to_string()
    } else {
        format!("{ROOT}/{path}")
    }
}
fn file_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|v| v.to_str())
        .unwrap_or("document.pdf")
        .to_string()
}
fn read_json<T: serde::de::DeserializeOwned>(path: &str) -> Result<T> {
    let text = fs::read_to_string(path).with_context(|| format!("failed to read {path}"))?;
    serde_json::from_str(&text).with_context(|| format!("invalid JSON in {path}"))
}
fn write_json<T: Serialize>(path: &str, value: &T) -> Result<()> {
    fs::write(path, serde_json::to_string_pretty(value)?)
        .with_context(|| format!("failed to write {path}"))
}
fn print_entries<T: Serialize>(value: T) -> Result<()> {
    let json = serde_json::to_value(value)?;
    if let Value::Array(items) = json {
        for item in items {
            println!("{}", serde_json::to_string_pretty(&item)?);
        }
    } else {
        println!("{}", serde_json::to_string_pretty(&json)?);
    }
    Ok(())
}
fn print_value<T: Serialize>(value: T) -> Result<()> {
    println!("{}", serde_json::to_string_pretty(&value)?);
    Ok(())
}
fn print_help(command: Option<String>) -> Result<()> {
    if let Some(command) = command {
        println!("Usage: dpt {command}");
    } else {
        Cli::command().print_help()?;
        println!();
    }
    Ok(())
}

fn install_print_service(cli: &Cli) -> Result<()> {
    if !cfg!(target_os = "macos") {
        anyhow::bail!("install-print-service is only available on macOS")
    }
    let executable = std::env::current_exe()?.display().to_string();
    let mut options = String::new();
    if let Some(addr) = &cli.addr {
        options.push_str(&format!(" --addr {}", shell_quote(addr)));
    }
    if let Some(serial) = &cli.serial {
        options.push_str(&format!(" --serial {}", shell_quote(serial)));
    }
    if let Some(client_id) = &cli.client_id {
        options.push_str(&format!(" --client-id {}", shell_quote(client_id)));
    }
    if let Some(key) = &cli.key {
        options.push_str(&format!(" --key {}", shell_quote(key)));
    }
    let script = format!(
        "on open theFiles\n\trepeat with f in theFiles\n\t\tset p to POSIX path of f\n\t\tset n to do shell script \"basename \" & quoted form of p\n\t\tset cmd to {}{} & \" upload \" & quoted form of p & \" \" & quoted form of (\"Document/\" & n)\n\t\tdo shell script cmd\n\tend repeat\nend open\n",
        shell_quote(&executable), options
    );
    let home = std::env::var_os("HOME").context("home directory is unavailable")?;
    let destination = Path::new(&home).join("Library/PDF Services/Send to Digital Paper.app");
    fs::create_dir_all(destination.parent().context("invalid PDF Services path")?)?;
    let mut child = ProcessCommand::new("osacompile")
        .args(["-o", &destination.to_string_lossy()])
        .stdin(Stdio::piped())
        .spawn()
        .context("failed to run osacompile")?;
    child
        .stdin
        .take()
        .context("failed to open osacompile input")?
        .write_all(script.as_bytes())?;
    let status = child.wait()?;
    if !status.success() {
        anyhow::bail!("osacompile failed with {status}");
    }
    println!("Installed {}", destination.display());
    Ok(())
}

fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_default_to_document_root() {
        assert_eq!(add_root("paper.pdf"), "Document/paper.pdf");
        assert_eq!(add_root("Document/paper.pdf"), "Document/paper.pdf");
    }

    #[test]
    fn parses_upstream_global_options_and_alias_binary_shape() {
        let cli = Cli::try_parse_from(["dptrp1", "--addr", "192.0.2.1", "--yes", "list-documents"])
            .expect("CLI should parse upstream options");
        assert!(cli.assume_yes);
        assert_eq!(cli.addr.as_deref(), Some("192.0.2.1"));
    }

    #[test]
    fn every_upstream_command_has_a_parser_entry() {
        let commands = [
            vec!["register"],
            vec!["list-documents"],
            vec!["list-folders"],
            vec!["list-templates"],
            vec!["document-info"],
            vec!["upload", "local.pdf"],
            vec!["upload-template", "local.pdf"],
            vec!["download", "Document/a.pdf", "local.pdf"],
            vec!["delete", "Document/a.pdf"],
            vec!["delete-folder", "Document/a"],
            vec!["delete-template", "Template"],
            vec!["new-folder", "Document/a"],
            vec!["move-document", "Document/a", "Document/b"],
            vec!["copy-document", "Document/a", "Document/b"],
            vec!["wifi"],
            vec!["wifi-list"],
            vec!["wifi-scan"],
            vec!["wifi-add", "wifi.json"],
            vec!["wifi-del", "wifi.json"],
            vec!["wifi-enable"],
            vec!["wifi-disable"],
            vec!["get-configuration", "config.json"],
            vec!["set-configuration", "config.json"],
            vec!["display-document", "Document/a.pdf"],
            vec!["update-firmware", "FwUpdater.pkg"],
            vec!["sync", "local"],
            vec!["screenshot", "screen.jpg"],
            vec!["install-print-service"],
            vec!["help"],
        ];
        for command in commands {
            let mut args = vec!["dpt"];
            args.extend(command);
            Cli::try_parse_from(args).expect("upstream command should parse");
        }
    }
}

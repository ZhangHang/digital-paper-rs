import { mount, signal, Scroll, Text, View } from "nsh";
import { TitleBar } from "nsh/base";
import { Application, Window } from "nsh/desktop";
import { Dpt } from "digital-paper-native";
import { AppButton, AppInput } from "./src/ui";
import { basename } from "path";
import { fileURLToPath } from "url";

type Device = {
  id: string;
  serial?: string | null;
  name: string;
  reachableAddrs: string[];
  paired: boolean;
};

type Entry = {
  path: string;
  name: string;
  entryType: string;
  size?: number | null;
  modifiedAt?: string | null;
};

const devices = signal<Device[]>([]);
const selectedDevice = signal<Device | null>(null);
const entries = signal<Entry[]>([]);
const search = signal("");
const pairingPin = signal("");
const localPath = signal("");
const remotePath = signal("");
const selectedEntry = signal<Entry | null>(null);
const busy = signal(false);
const message = signal("Connect a Digital Paper device to begin.");
const error = signal("");

function formatSize(size: number | null | undefined) {
  if (size == null) return "—";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

async function discover() {
  busy.set(true);
  error.set("");
  message.set("Searching the local network…");
  try {
    const found = await Dpt.discover();
    devices.set(found);
    message.set(`Found ${found.length} device${found.length === 1 ? "" : "s"}.`);
  } catch (reason) {
    error.set(String(reason));
    message.set("No device was found. Check that the RP1 is awake and on the same network.");
  } finally {
    busy.set(false);
  }
}

async function connect(device: Device) {
  busy.set(true);
  error.set("");
  message.set(`Connecting to ${device.name}…`);
  try {
    const connected = await Dpt.connect(device.reachableAddrs[0] ?? null, device.serial);
    selectedDevice.set(connected);
    const nextEntries = await Dpt.entries(connected.reachableAddrs[0] ?? null, connected.serial ?? null, "Document");
    entries.set(nextEntries);
    message.set(`Connected to ${connected.name}.`);
  } catch (reason) {
    error.set(String(reason));
    message.set("The device could not be connected.");
  } finally {
    busy.set(false);
  }
}

async function refresh() {
  const device = selectedDevice();
  if (!device) return;
  busy.set(true);
  error.set("");
  try {
    entries.set(await Dpt.entries(device.reachableAddrs[0] ?? null, device.serial ?? null, "Document"));
    message.set("Library refreshed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function pair() {
  const device = selectedDevice() ?? devices()[0];
  if (!device || pairingPin().length !== 8) {
    error.set("Select a device and enter its eight digit pairing PIN.");
    return;
  }
  busy.set(true);
  error.set("");
  try {
    const paired = await Dpt.pair(device.reachableAddrs[0] ?? "", pairingPin());
    selectedDevice.set(paired);
    entries.set(await Dpt.entries(paired.reachableAddrs[0] ?? null, paired.serial ?? null, "Document"));
    message.set("Pairing completed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function upload() {
  const device = selectedDevice();
  if (!device || !localPath() || !remotePath()) {
    error.set("Connect a device and enter both local and remote paths.");
    return;
  }
  await uploadPath(localPath(), remotePath());
}

async function uploadPath(local: string, remote: string) {
  const device = selectedDevice();
  busy.set(true);
  error.set("");
  try {
    await Dpt.upload(device?.reachableAddrs[0] ?? null, device?.serial ?? null, local, remote);
    await refresh();
    message.set("Upload completed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

function localFilePath(uri: string) {
  try {
    return uri.startsWith("file:") ? fileURLToPath(uri) : uri;
  } catch {
    return uri;
  }
}

async function handleFileDrop(event: { uris: string[] }) {
  const uri = event.uris[0];
  if (!uri) return;
  const path = localFilePath(uri);
  const remote = `Document/${basename(path)}`;
  localPath.set(path);
  remotePath.set(remote);
  if (selectedDevice()) await uploadPath(path, remote);
  else message.set("File ready. Connect a device to upload it.");
}

async function download() {
  const device = selectedDevice();
  const entry = selectedEntry();
  if (!device || !entry || !localPath()) {
    error.set("Select a document and enter a local destination path.");
    return;
  }
  busy.set(true);
  error.set("");
  try {
    await Dpt.download(device.reachableAddrs[0] ?? null, device.serial ?? null, entry.path, localPath());
    message.set("Download completed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function removeSelected() {
  const device = selectedDevice();
  const entry = selectedEntry();
  if (!device || !entry) {
    error.set("Select a document to delete.");
    return;
  }
  busy.set(true);
  error.set("");
  try {
    await Dpt.delete(device.reachableAddrs[0] ?? null, device.serial ?? null, entry.path);
    selectedEntry.set(null);
    await refresh();
    message.set("Document deleted.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function sync() {
  const device = selectedDevice();
  if (!device || !localPath()) {
    error.set("Connect a device and enter a local folder path.");
    return;
  }
  busy.set(true);
  error.set("");
  try {
    await Dpt.sync(device.reachableAddrs[0] ?? null, device.serial ?? null, localPath(), "Document", false, true);
    await refresh();
    message.set("Sync completed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

function visibleEntries() {
  const query = search().trim().toLowerCase();
  if (!query) return entries();
  return entries().filter((entry) => entry.name.toLowerCase().includes(query));
}

function Sidebar() {
  return (
    <View class="w-64 border-r border-border bg-muted/20 p-4 gap-5">
      <View class="gap-1">
        <Text class="text-lg font-semibold text-foreground">Digital Paper</Text>
        <Text class="text-xs text-muted-foreground">A community client for Sony readers</Text>
      </View>
      <View class="gap-2">
        <Text class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Devices</Text>
        {devices().length === 0 ? (
          <Text class="py-2 text-sm text-muted-foreground">No devices discovered</Text>
        ) : (
          <View class="gap-1">
            <Each of={devices()} key={(device) => device.id}>
              {(device) => (
                <AppButton
                  class="items-start rounded-md px-3 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                  selected={selectedDevice()?.id === device().id}
                  onPress={() => connect(device())}
                >
                  <View class="gap-0.5">
                    <Text class="text-sm font-medium text-foreground">{device().name}</Text>
                    <Text class="text-xs text-muted-foreground">{device().serial ?? device().reachableAddrs[0]}</Text>
                  </View>
                </AppButton>
              )}
            </Each>
          </View>
        )}
        <AppButton
          class="mt-2 rounded-md border border-border px-3 py-2 text-sm text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          busy={busy()}
          disabled={busy()}
          onPress={discover}
        >
          Find devices
        </AppButton>
      </View>
      <View class="mt-auto gap-1 border-t border-border pt-4">
        <Text class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</Text>
        <Text class="text-sm text-foreground">{selectedDevice()?.name ?? "Disconnected"}</Text>
        <Text class="text-xs text-muted-foreground">{message()}</Text>
      </View>
    </View>
  );
}

function MainContent() {
  return (
    <View class="flex-1 min-w-0 bg-background" onFileDrop={handleFileDrop}>
      <View class="border-b border-border px-5 py-3 gap-3">
        <View class="flex-row items-center gap-3">
          <View class="flex-1 gap-0.5">
            <Text class="text-lg font-semibold text-foreground">Library</Text>
            <Text class="text-xs text-muted-foreground">Document</Text>
          </View>
          <AppInput
            class="h-9 w-56 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            testID="search"
            value={search()}
            placeholder="Search documents"
            accessibilityLabel="Search documents"
            onChange={(event) => search.set(event.value)}
          />
          <AppButton
            class="rounded-md border border-border px-3 py-2 text-sm text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            disabled={!selectedDevice() || busy()}
            onPress={refresh}
          >
            Refresh
          </AppButton>
        </View>
        <View class="flex-row items-center gap-2">
          <AppInput
            class="flex-1"
            value={localPath()}
            placeholder="Local file or folder path"
            accessibilityLabel="Local path"
            onChange={(event) => localPath.set(event.value)}
          />
          <AppInput
            class="flex-1"
            value={remotePath()}
            placeholder="Remote document path"
            accessibilityLabel="Remote path"
            onChange={(event) => remotePath.set(event.value)}
          />
          <AppButton disabled={!selectedDevice() || busy()} onPress={upload}>Upload</AppButton>
          <AppButton disabled={!selectedDevice() || busy()} onPress={download}>Download</AppButton>
          <AppButton disabled={!selectedDevice() || busy()} onPress={sync}>Sync</AppButton>
          <AppButton disabled={!selectedDevice() || !selectedEntry() || busy()} onPress={removeSelected}>Delete</AppButton>
        </View>
      </View>
      <View class="flex-1 min-h-0 p-5 gap-3">
        <Text class="text-xs text-muted-foreground">Drop a PDF or document here to upload it to Document.</Text>
        {error() ? <Text class="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error()}</Text> : null}
        <View class="flex-1 min-h-0 rounded-lg border border-border">
          <View class="flex-row border-b border-border bg-muted/20 px-4 py-2">
            <Text class="flex-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Name</Text>
            <Text class="w-28 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Size</Text>
            <Text class="w-44 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Modified</Text>
          </View>
          <Scroll class="flex-1">
            {visibleEntries().length === 0 ? (
              <View class="flex-1 items-center justify-center gap-2 p-10">
                <Text class="text-base font-medium text-foreground">{selectedDevice() ? "No documents" : "No device connected"}</Text>
                <Text class="text-sm text-muted-foreground">{selectedDevice() ? "This folder has no matching documents." : "Find and connect to your RP1 to browse its library."}</Text>
              </View>
            ) : (
              <Each of={visibleEntries()} key={(entry) => entry.path}>
                {(entry) => (
                  <AppButton
                    class="flex-row items-center border-b border-border px-4 py-3 text-left"
                    selected={selectedEntry()?.path === entry().path}
                    onPress={() => selectedEntry.set(entry())}
                  >
                    <Text class="flex-1 text-sm text-foreground">{entry().name}</Text>
                    <Text class="w-28 text-right text-sm text-muted-foreground">{formatSize(entry().size)}</Text>
                    <Text class="w-44 text-right text-sm text-muted-foreground">{entry().modifiedAt ?? "—"}</Text>
                  </AppButton>
                )}
              </Each>
            )}
          </Scroll>
        </View>
      </View>
    </View>
  );
}

function PairingHint() {
  return (
    <View class="border-t border-border bg-muted/20 px-5 py-3 gap-2">
      <Text class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pairing</Text>
      <View class="flex-row items-center gap-2">
        <AppInput
          class="h-9 w-40 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          value={pairingPin()}
          placeholder="8-digit PIN"
          keyboardType="number-pad"
          maxLength={8}
          accessibilityLabel="Pairing PIN"
          onChange={(event) => pairingPin.set(event.value)}
        />
        <AppButton
          class="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring"
          disabled={busy()}
          onPress={pair}
        >
          Pair
        </AppButton>
        <Text class="flex-1 text-xs text-muted-foreground">Enter the PIN shown by the device after discovery.</Text>
      </View>
    </View>
  );
}

function App() {
  Application.on("openFiles", ({ paths }) => {
    const path = paths[0];
    if (!path) return;
    localPath.set(path);
    remotePath.set(`Document/${basename(path)}`);
    message.set("File ready. Connect a device to upload it.");
  });

  return (
    <Window id="main" titleBar={{ style: "hidden" }}>
      <View class="flex-1 bg-background">
        <TitleBar class="h-11 border-b border-border bg-background px-4">
          <Text class="text-sm font-semibold text-foreground">Digital Paper</Text>
        </TitleBar>
        <View class="flex-1 flex-row min-h-0">
          <Sidebar />
          <MainContent />
        </View>
        <PairingHint />
      </View>
    </Window>
  );
}

mount(() => <App />);

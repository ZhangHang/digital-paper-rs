import { mount, signal, Scroll, Text, View } from "nsh";
import { TitleBar } from "nsh/base";
import { Application, pickSavePath, Window } from "nsh/desktop";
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
const message = signal("Find your Digital Paper reader to begin.");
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
  message.set("Searching nearby readers…");
  try {
    const found = await Dpt.discover();
    devices.set(found);
    if (found.length === 1) {
      await connect(found[0]);
    } else {
      message.set(found.length ? `${found.length} readers found.` : "No readers found.");
    }
  } catch (reason) {
    error.set(String(reason));
    message.set("No reader found. Check that the RP1 is awake and nearby.");
  } finally {
    busy.set(false);
  }
}

async function connect(device: Device) {
  busy.set(true);
  error.set("");
  message.set(`Connecting to ${device.name}…`);
  try {
    const connected = await Dpt.connect(device.reachableAddrs[0] ?? null, device.serial ?? null);
    selectedDevice.set(connected);
    entries.set(await Dpt.entries(connected.reachableAddrs[0] ?? null, connected.serial ?? null, "Document"));
    message.set(`Connected to ${connected.name}.`);
  } catch (reason) {
    error.set(String(reason));
    message.set("The reader could not be connected.");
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
    error.set("Enter the eight digit PIN shown by the reader.");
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

async function uploadPath(local: string, remote: string) {
  const device = selectedDevice();
  if (!device) {
    message.set("File ready. Connect a reader to upload it.");
    return;
  }
  busy.set(true);
  error.set("");
  try {
    await Dpt.upload(device.reachableAddrs[0] ?? null, device.serial ?? null, local, remote);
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
  await uploadPath(path, remote);
}

async function download() {
  const device = selectedDevice();
  const entry = selectedEntry();
  if (!device || !entry) {
    error.set("Select a document first.");
    return;
  }
  const destination = await pickSavePath({
    fileName: entry.name,
    title: "Download document",
    buttonLabel: "Download",
  });
  if (!destination) return;
  localPath.set(destination);
  busy.set(true);
  error.set("");
  try {
    await Dpt.download(device.reachableAddrs[0] ?? null, device.serial ?? null, entry.path, destination);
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
    error.set("Select a document first.");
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

function visibleEntries() {
  const query = search().trim().toLowerCase();
  if (!query) return entries();
  return entries().filter((entry) => entry.name.toLowerCase().includes(query));
}

function Sidebar() {
  const paired = selectedDevice()?.paired ?? false;
  return (
    <View class="w-56 border-r border-sidebar-border bg-sidebar p-3 gap-4">
      <View class="flex-row items-center gap-2 px-2 py-1">
        <View class="h-7 w-7 items-center justify-center rounded-lg bg-primary">
          <Text class="text-[10px] font-bold text-primary-foreground">DP</Text>
        </View>
        <View class="gap-0.5">
          <Text class="text-sm font-semibold text-sidebar-foreground">Digital Paper</Text>
          <Text class="text-[11px] text-muted-foreground">Reader library</Text>
        </View>
      </View>

      <View class="gap-1">
        <Text class="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Locations</Text>
        <AppButton class="w-full justify-start bg-sidebar-accent text-sidebar-accent-foreground">Library</AppButton>
        <AppButton class="w-full justify-start text-muted-foreground">Templates</AppButton>
      </View>

      <View class="gap-1">
        <Text class="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Readers</Text>
        {devices().length === 0 ? (
          <Text class="px-2 py-2 text-xs text-muted-foreground">No readers discovered</Text>
        ) : (
          <Each of={devices()} key={(device) => device.id}>
            {(device) => (
              <AppButton
                class="w-full items-start justify-start px-2 py-2"
                selected={selectedDevice()?.id === device().id}
                onPress={() => connect(device())}
              >
                <View class="gap-0.5">
                  <Text class="text-xs font-medium text-sidebar-foreground">{device().name}</Text>
                  <Text class="text-[11px] text-muted-foreground">{device().serial ?? device().reachableAddrs[0]}</Text>
                </View>
              </AppButton>
            )}
          </Each>
        )}
        <AppButton class="mt-1 w-full justify-start border border-sidebar-border text-sidebar-foreground" busy={busy()} disabled={busy()} onPress={discover}>
          Find reader
        </AppButton>
      </View>

      {!selectedDevice() && !paired && devices().length > 0 ? (
        <View class="gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent/50 p-3">
          <Text class="text-xs font-medium text-sidebar-foreground">Pair this reader</Text>
          <AppInput
            class="h-8 w-full bg-background"
            value={pairingPin()}
            placeholder="8-digit PIN"
            keyboardType="number-pad"
            maxLength={8}
            accessibilityLabel="Pairing PIN"
            onChange={(event) => pairingPin.set(event.value)}
          />
          <AppButton class="w-full bg-primary text-primary-foreground" disabled={busy()} onPress={pair}>Pair</AppButton>
        </View>
      ) : null}

      <View class="mt-auto gap-1 border-t border-sidebar-border px-2 pt-3">
        <Text class="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Status</Text>
        <Text class="text-xs font-medium text-sidebar-foreground">{selectedDevice()?.name ?? "Disconnected"}</Text>
        <Text class="text-[11px] text-muted-foreground">{message()}</Text>
      </View>
    </View>
  );
}

function MainContent() {
  const selected = selectedEntry();
  return (
    <View class="flex-1 min-w-0 bg-muted/30" onFileDrop={handleFileDrop}>
      <View class="h-12 flex-row items-center gap-3 border-b border-border bg-background px-5">
        <View class="flex-1 gap-0.5">
          <Text class="text-sm font-semibold text-foreground">Library</Text>
          <Text class="text-[11px] text-muted-foreground">Document</Text>
        </View>
        <AppInput
          class="w-56 bg-muted/30"
          testID="search"
          value={search()}
          placeholder="Search library"
          accessibilityLabel="Search documents"
          onChange={(event) => search.set(event.value)}
        />
        <AppButton class="border border-border" disabled={!selectedDevice() || busy()} onPress={refresh}>Refresh</AppButton>
      </View>

      <View class="flex-1 min-h-0 gap-3 p-4">
        {error() ? <Text class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error()}</Text> : null}
        <View class="flex-row items-center px-1">
          <Text class="text-xs text-muted-foreground">{visibleEntries().length} documents</Text>
          <View class="flex-1" />
          {selected ? (
            <View class="flex-row items-center gap-2">
              <Text class="max-w-64 text-xs text-foreground">{selected.name}</Text>
              <AppButton class="border border-border" disabled={busy()} onPress={download}>Download</AppButton>
              <AppButton class="bg-destructive text-background" disabled={busy()} onPress={removeSelected}>Delete</AppButton>
            </View>
          ) : null}
        </View>

        <View class="flex-1 min-h-0 overflow-hidden rounded-xl border border-border bg-background">
          <View class="flex-row items-center border-b border-border bg-muted/20 px-4 py-2">
            <Text class="flex-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Name</Text>
            <Text class="w-24 text-right text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Size</Text>
            <Text class="w-36 text-right text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Modified</Text>
          </View>
          <Scroll class="flex-1">
            {visibleEntries().length === 0 ? (
              <View class="flex-1 items-center justify-center gap-2 p-10">
                <Text class="text-sm font-medium text-foreground">{selectedDevice() ? "Your library is empty" : "Connect a reader"}</Text>
                <Text class="max-w-80 text-center text-xs text-muted-foreground">
                  {selectedDevice() ? "Drop a document anywhere in this window to upload it." : "Find your RP1 to browse and manage documents."}
                </Text>
              </View>
            ) : (
              <Each of={visibleEntries()} key={(entry) => entry.path}>
                {(entry) => (
                  <AppButton
                    class="h-10 w-full flex-row items-center border-b border-border px-4 text-left"
                    selected={selectedEntry()?.path === entry().path}
                    onPress={() => selectedEntry.set(entry())}
                  >
                    <Text class="flex-1 truncate text-xs text-foreground">{entry().name}</Text>
                    <Text class="w-24 text-right text-xs text-muted-foreground">{formatSize(entry().size)}</Text>
                    <Text class="w-36 text-right text-xs text-muted-foreground">{entry().modifiedAt ?? "—"}</Text>
                  </AppButton>
                )}
              </Each>
            )}
          </Scroll>
        </View>

        <View class="flex-row items-center gap-2 rounded-lg border border-dashed border-border bg-background/70 px-3 py-2">
          <Text class="text-xs font-medium text-foreground">Drop files to upload</Text>
          <Text class="flex-1 text-[11px] text-muted-foreground">Files land in Document automatically.</Text>
          {localPath() ? <Text class="max-w-64 truncate text-[11px] text-muted-foreground">{basename(localPath())}</Text> : null}
        </View>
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
    void uploadPath(path, `Document/${basename(path)}`);
  });

  return (
    <Window id="main" titleBar={{ style: "hidden" }}>
      <View class="flex-1 bg-background">
        <TitleBar class="h-9 border-b border-border bg-background px-4">
          <Text class="text-xs font-medium text-muted-foreground">Digital Paper</Text>
        </TitleBar>
        <View class="flex-1 flex-row min-h-0">
          <Sidebar />
          <MainContent />
        </View>
      </View>
    </Window>
  );
}

mount(() => <App />);

import { keymap, mount, signal, Scroll, Text, View } from "nsh";
import { Dpt } from "digital-paper-tui-native";
import { AppButton, AppInput } from "./src/ui";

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
const selectedEntry = signal<Entry | null>(null);
const currentPath = signal("Document");
const search = signal("");
const pairingPin = signal("");
const localPath = signal("");
const remotePath = signal("");
const busy = signal(false);
const status = signal("Press f to find a reader.");
const error = signal("");

function formatSize(size: number | null | undefined) {
  if (size == null) return "—";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function visibleEntries() {
  const query = search().trim().toLowerCase();
  return query ? entries().filter((entry) => entry.name.toLowerCase().includes(query)) : entries();
}

async function loadPath(path: string) {
  const device = selectedDevice();
  if (!device) return;
  busy.set(true);
  error.set("");
  try {
    entries.set(await Dpt.entries(device.reachableAddrs[0] ?? null, device.serial ?? null, path));
    currentPath.set(path);
    selectedEntry.set(null);
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function discover() {
  busy.set(true);
  error.set("");
  status.set("Searching nearby readers…");
  try {
    const found = await Dpt.discover();
    devices.set(found);
    if (found.length === 1) await connect(found[0]);
    else status.set(found.length ? `${found.length} readers found.` : "No readers found.");
  } catch (reason) {
    error.set(String(reason));
    status.set("No reader found.");
  } finally {
    busy.set(false);
  }
}

async function connect(device: Device) {
  busy.set(true);
  error.set("");
  status.set(`Connecting to ${device.name}…`);
  try {
    const connected = await Dpt.connect(device.reachableAddrs[0] ?? null, device.serial ?? null);
    selectedDevice.set(connected);
    currentPath.set("Document");
    await loadPath("Document");
    status.set(`Connected to ${connected.name}.`);
  } catch (reason) {
    error.set(String(reason));
    status.set("Connection failed.");
  } finally {
    busy.set(false);
  }
}

async function pair() {
  const device = devices()[0];
  if (!device || pairingPin().length !== 8) {
    error.set("Enter the eight digit pairing PIN.");
    return;
  }
  busy.set(true);
  try {
    const paired = await Dpt.pair(device.reachableAddrs[0] ?? "", pairingPin());
    selectedDevice.set(paired);
    await loadPath("Document");
    status.set("Pairing completed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function goUp() {
  const path = currentPath();
  if (path === "Document") return;
  await loadPath(path.slice(0, path.lastIndexOf("/")) || "Document");
}

function openEntry(entry: Entry) {
  if (entry.entryType === "folder") void loadPath(entry.path);
  else selectedEntry.set(entry);
}

async function refresh() {
  await loadPath(currentPath());
  status.set("Library refreshed.");
}

async function upload() {
  const device = selectedDevice();
  if (!device || !localPath() || !remotePath()) {
    error.set("Set a local file and remote path first.");
    return;
  }
  busy.set(true);
  try {
    await Dpt.upload(device.reachableAddrs[0] ?? null, device.serial ?? null, localPath(), remotePath());
    await refresh();
    status.set("Upload completed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function download() {
  const device = selectedDevice();
  const entry = selectedEntry();
  if (!device || !entry || !localPath()) {
    error.set("Select a document and set a local destination.");
    return;
  }
  busy.set(true);
  try {
    await Dpt.download(device.reachableAddrs[0] ?? null, device.serial ?? null, entry.path, localPath());
    status.set("Download completed.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

async function removeSelected() {
  const device = selectedDevice();
  const entry = selectedEntry();
  if (!device || !entry) return;
  busy.set(true);
  try {
    await Dpt.delete(device.reachableAddrs[0] ?? null, device.serial ?? null, entry.path);
    selectedEntry.set(null);
    await refresh();
    status.set("Document deleted.");
  } catch (reason) {
    error.set(String(reason));
  } finally {
    busy.set(false);
  }
}

function App() {
  keymap.bind({
    f: () => void discover(),
    r: () => void refresh(),
    backspace: () => void goUp(),
  });

  return (
    <View class="flex-1 bg-background p-1">
      <View class="border-b border-border px-2 py-1">
        <Text class="text-sm font-semibold text-foreground">Digital Paper TUI</Text>
        <Text class="text-xs text-muted-foreground">{selectedDevice()?.name ?? "Disconnected"}  ·  {currentPath()}</Text>
      </View>

      <View class="flex-1 flex-row min-h-0 gap-1 py-1">
        <View class="w-32 border-r border-border pr-1 gap-1">
          <Text class="px-1 text-xs font-semibold text-muted-foreground">READERS</Text>
          {devices().length === 0 ? <Text class="px-1 py-1 text-xs text-muted-foreground">None found</Text> : null}
          <Each of={devices()} key={(device) => device.id}>
            {(device) => <AppButton class="w-full justify-start px-1" selected={selectedDevice()?.id === device().id} onPress={() => connect(device())}>{device().name}</AppButton>}
          </Each>
          <AppButton class="w-full justify-start px-1" disabled={busy()} onPress={discover}>Find reader [f]</AppButton>
          {devices().length > 0 && !selectedDevice()?.paired ? (
            <View class="mt-2 gap-1 border-t border-border pt-2">
              <Text class="text-xs text-muted-foreground">Pair</Text>
              <AppInput class="w-full" value={pairingPin()} placeholder="PIN" maxLength={8} onChange={(event) => pairingPin.set(event.value)} />
              <AppButton class="w-full justify-start px-1" onPress={pair}>Pair</AppButton>
            </View>
          ) : null}
        </View>

        <View class="flex-1 min-w-0 gap-1">
          <View class="flex-row items-center gap-1">
            <AppButton class="px-1" disabled={currentPath() === "Document" || busy()} onPress={goUp}>Up [Backspace]</AppButton>
            <Text class="flex-1 truncate text-xs text-muted-foreground">{currentPath()}</Text>
            <AppInput class="w-40" value={search()} placeholder="Search" onChange={(event) => search.set(event.value)} />
            <AppButton class="px-1" disabled={!selectedDevice() || busy()} onPress={refresh}>Refresh [r]</AppButton>
          </View>
          {error() ? <Text class="border border-destructive px-1 py-1 text-xs text-destructive">{error()}</Text> : null}
          <View class="flex-1 min-h-0 border border-border">
            <View class="flex-row border-b border-border px-1 py-1">
              <Text class="flex-1 text-xs font-semibold text-muted-foreground">NAME</Text>
              <Text class="w-16 text-right text-xs font-semibold text-muted-foreground">SIZE</Text>
            </View>
            <Scroll class="flex-1">
              {visibleEntries().length === 0 ? (
                <Text class="p-2 text-xs text-muted-foreground">No entries in this folder.</Text>
              ) : (
                <Each of={visibleEntries()} key={(entry) => entry.path}>
                  {(entry) => <AppButton class="h-6 w-full flex-row justify-start px-1" selected={selectedEntry()?.path === entry().path} onPress={() => openEntry(entry())}>
                    <Text class="flex-1 text-xs text-foreground">{entry().entryType === "folder" ? `[DIR] ${entry().name}` : entry().name}</Text>
                    <Text class="w-16 text-right text-xs text-muted-foreground">{formatSize(entry().size)}</Text>
                  </AppButton>}
                </Each>
              )}
            </Scroll>
          </View>
        </View>
      </View>

      <View class="border-t border-border pt-1">
        <View class="flex-row items-center gap-1">
          <Text class="text-xs text-muted-foreground">Local</Text>
          <AppInput class="flex-1" value={localPath()} placeholder="local file or destination" onChange={(event) => localPath.set(event.value)} />
          <Text class="text-xs text-muted-foreground">Remote</Text>
          <AppInput class="flex-1" value={remotePath()} placeholder="Document/name.pdf" onChange={(event) => remotePath.set(event.value)} />
          <AppButton onPress={upload}>Upload [u]</AppButton>
          <AppButton disabled={!selectedEntry()} onPress={download}>Download [d]</AppButton>
          <AppButton disabled={!selectedEntry()} onPress={removeSelected}>Delete [x]</AppButton>
        </View>
        <Text class="pt-1 text-xs text-muted-foreground">{status()}  ·  Tab focus  ·  Enter open  ·  f find  ·  r refresh  ·  Backspace up</Text>
      </View>
    </View>
  );
}

mount(() => <App />);

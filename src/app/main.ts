import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  nativeImage,
  shell,
  Tray
} from "electron";
import type { OpenDialogOptions } from "electron";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { agentIds, DRAWSY_URL, guideFor, statusView, type Status } from "./status-window.js";
import { scanEngines, ScanTimeout } from "./discovery.js";
import type { LocalEngineStatus } from "../drawsy/engine-status.js";
import { normalizeFolder } from "../drawsy/folder-picker.js";

import { createDrawsyBridge } from "../drawsy/bridge.js";
import { loadDrawsyEnvironment } from "../drawsy/environment.js";

const environmentMode = loadDrawsyEnvironment({
  mode: app.isPackaged ? "production" : process.env.NODE_ENV ?? "development",
  loadFile: !app.isPackaged
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  let presenceWindow: BrowserWindow | null = null;
  // did-finish-load sends the latest state, without triggering another scan.
  let statusPageLoaded = false;

  const folderPreferencesPath = () =>
    path.join(app.getPath("userData"), "folder-preferences.json");

  const readLastFolder = async () => {
    try {
      const value = JSON.parse(
        await readFile(folderPreferencesPath(), "utf8")
      ) as { lastFolder?: unknown };
      if (typeof value.lastFolder !== "string" || !value.lastFolder.trim()) {
        return undefined;
      }
      const details = await stat(value.lastFolder);
      return details.isDirectory() ? value.lastFolder : undefined;
    } catch {
      return undefined;
    }
  };

  const rememberFolder = async (folderPath: string) => {
    try {
      await mkdir(app.getPath("userData"), { recursive: true });
      await writeFile(
        folderPreferencesPath(),
        `${JSON.stringify({ lastFolder: folderPath })}\n`,
        { encoding: "utf8", mode: 0o600 }
      );
    } catch (error) {
      console.warn("Drawsy Companion could not remember the selected folder.", error);
    }
  };

  const nativeFolderPicker =
    process.platform === "win32" || process.platform === "linux"
      ? async () => {
          const configuredFolder = process.env.DRAWSY_WORKSPACE_FOLDER?.trim();
          if (configuredFolder) return normalizeFolder(configuredFolder);

          const parentWindow =
            presenceWindow && !presenceWindow.isDestroyed()
              ? presenceWindow
              : undefined;
          const wasMinimized = parentWindow?.isMinimized() ?? false;
          // Windows: the request comes from the browser, so Windows refuses focus() for this
          // background app and the dialog opened behind the browser. A topmost owner keeps
          // its dialog above other windows; it is reset in finally. Stacking order only, so
          // Windows' focus rule does not apply.
          const raiseAboveBrowser = process.platform === "win32" && parentWindow !== undefined;
          if (parentWindow) {
            if (wasMinimized) parentWindow.restore();
            if (raiseAboveBrowser) parentWindow.setAlwaysOnTop(true);
            parentWindow.show();
            parentWindow.focus();
          }

          try {
            const pickerOptions: OpenDialogOptions = {
              title: "Choose a folder for Drawsy AI",
              defaultPath: (await readLastFolder()) ?? app.getPath("documents"),
              buttonLabel: "Choose Folder",
              properties: ["openDirectory", "dontAddToRecent"]
            };
            const result = parentWindow
              ? await dialog.showOpenDialog(parentWindow, pickerOptions)
              : await dialog.showOpenDialog(pickerOptions);
            if (result.canceled || !result.filePaths[0]) {
              throw new Error("Folder selection was cancelled.");
            }
            const folder = await normalizeFolder(result.filePaths[0]);
            await rememberFolder(folder.path);
            return folder;
          } finally {
            // Windows: undo the always-on-top set above once the dialog is closed.
            if (raiseAboveBrowser && parentWindow && !parentWindow.isDestroyed()) {
              parentWindow.setAlwaysOnTop(false);
            }
            if (wasMinimized && parentWindow && !parentWindow.isDestroyed()) {
              parentWindow.minimize();
            }
          }
        }
      : undefined;
  const state: Status = {
    bridge: "starting", scan: "checking", engines: [], connected: [], hasConnected: false, page: "home"
  };
  let tray: Tray | null = null;
  let closing = false;
  let waitingTimer: NodeJS.Timeout | undefined;
  let scan: Promise<LocalEngineStatus[]> | undefined;
  const lifetime = new AbortController();

  const updateWindow = () => {
    const win = presenceWindow;
    if (!win || !statusPageLoaded || win.isDestroyed() || closing) return;
    const view = statusView(state);
    win.webContents.send("status:view", { ...view, error: state.error }, agentIds);
  };

  const setPage = (page: Status["page"]) => {
    clearTimeout(waitingTimer);
    state.page = page;
    state.error = undefined;
    updateWindow();
    if (page === "connecting") {
      waitingTimer = setTimeout(() => setPage("waiting"), 45_000);
    }
  };

  const readEngines = () => {
    if (scan) return scan;
    scan = scanEngines(lifetime.signal).then(engines => {
      state.engines = engines;
      state.scan = "complete";
      return engines;
    }).catch((error: unknown) => {
      state.scan = error instanceof ScanTimeout ? "timeout" : "failed";
      if (state.page === "agents") state.page = "home";
      throw error;
    }).finally(() => {
      scan = undefined;
      if (!closing) {
        refreshMenu();
        updateWindow();
      }
    });
    return scan;
  };

  const refresh = () => {
    if (closing || state.bridge !== "running") return;
    state.scan = "checking";
    setPage("home");
    refreshMenu();
    void readEngines().catch(error => console.warn("Could not check local agents.", error));
  };

  const bridge = createDrawsyBridge({
    host: "127.0.0.1",
    allowedOrigins:
      environmentMode === "production" && !process.env.DRAWSY_ALLOWED_ORIGINS
        ? ["https://drawsyai.com"]
        : undefined,
    folderPicker: nativeFolderPicker,
    version: app.getVersion(),
    readEngines,
    onConnectedEngines: engines => {
      if (engines.length) state.hasConnected = true;
      state.connected = engines;
      if (state.page === "agents") return;
      setPage("home");
    }
  });

  const trayImage = nativeImage.createFromPath(path.join(app.getAppPath(), "build/icon.png"));
  const refreshMenu = () => {
    if (!tray) return;
    const rows = state.scan === "complete" ? state.engines.map(engine => ({
      label: engine.name + ": " + (engine.installed
        ? "available" + (engine.version ? " (" + engine.version + ")" : "")
        : "not found"),
      enabled: false
    })) : [{
      label: state.bridge === "offline" ? "Companion is offline"
        : state.scan === "checking" ? "Checking local agents…" : "Agent check failed",
      enabled: false
    }];
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Drawsy AI Companion", enabled: false },
      { label: "Local bridge: " + bridge.address, enabled: false },
      { label: "Version: " + app.getVersion(), enabled: false },
      { label: "Connectors: " + bridge.connectorRouting, enabled: false },
      { label: "Open status window", click: showPresenceWindow },
      { type: "separator" },
      ...rows,
      { type: "separator" },
      { label: "Refresh engine status", click: refresh, enabled: state.bridge === "running" },
      { label: "Quit Drawsy Companion", click: () => void shutdown() }
    ]));
  };

  const showPresenceWindow = () => {
    if (!presenceWindow) {
      createPresenceWindow(true);
      if (!scan) refresh();
      return;
    }
    if (presenceWindow.isMinimized()) presenceWindow.restore();
    presenceWindow.show();
    presenceWindow.focus();
    if (state.page === "home" && !scan) refresh();
  };

  const shutdown = async () => {
    if (closing) return;
    closing = true;
    clearTimeout(waitingTimer);
    lifetime.abort();
    tray?.destroy();
    tray = null;
    presenceWindow?.destroy();
    presenceWindow = null;
    await bridge.close().catch(error => console.warn("Could not close Companion.", error));
    app.exit(0);
  };

  const startBridge = async () => {
    state.bridge = "starting";
    setPage("home");
    try {
      await bridge.listen();
    } catch (error) {
      console.warn("Could not start the local bridge.", error);
      state.bridge = "offline";
      updateWindow();
      refreshMenu();
      showPresenceWindow();
      return;
    }
    state.bridge = "running";
    refresh();
  };

  const handleAction = async (action: unknown) => {
    if (closing) return;
    const guide = guideFor(action);
    if (action === "back") return setPage("home");
    if (action === "scan") return refresh();
    if (action === "restart" && state.bridge === "offline") return startBridge();
    if (action === "agents" && state.scan === "complete") return setPage("agents");
    if (action === "sparx") return setPage("sparx");
    if (action === "waiting" && state.page === "connecting") return setPage("waiting");
    if (!guide && action !== "open" && action !== "web") return;

    // Only fixed destinations from our catalog can leave the sandbox.
    if (action === "open" && !state.connected.length) setPage("connecting");
    try {
      await shell.openExternal(guide ?? DRAWSY_URL);
    } catch {
      if (state.page === "connecting") setPage("waiting");
      state.error = "Could not open your browser. Please try again.";
      updateWindow();
    }
  };

  const createPresenceWindow = (show: boolean) => {
    if (presenceWindow || closing) return;
    const win = new BrowserWindow({
      width: 526, height: 320, useContentSize: true,
      minWidth: 320, minHeight: 320,
      title: "Drawsy AI Companion",
      icon: path.join(app.getAppPath(), "build/icon.png"),
      show: false,
      // Windows keeps a taskbar entry. Closing still hides the window to the tray.
      skipTaskbar: process.platform !== "win32",
      autoHideMenuBar: true,
      backgroundColor: "#19191c",
      webPreferences: {
        preload: path.join(app.getAppPath(), "dist/app/status-preload.cjs"),
        contextIsolation: true, nodeIntegration: false, sandbox: true
      }
    });
    presenceWindow = win;
    statusPageLoaded = false;
    win.webContents.on("will-navigate", event => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.ipc.on("status:action", (event, action: unknown) => {
      if (event.senderFrame === win.webContents.mainFrame) void handleAction(action);
    });
    // Fit the content when changing pages, without shrinking a user-enlarged window.
    let fittedHeight = 320;
    win.webContents.ipc.on("status:height", (event, height: number) => {
      if (event.senderFrame !== win.webContents.mainFrame || !Number.isFinite(height)) return;
      if (win.isMaximized() || win.isFullScreen() || win.isMinimized()) return;
      const [width = 526, current = 320] = win.getContentSize();
      const desired = Math.min(560, Math.max(320, Math.ceil(height)));
      if (current < desired || (Math.abs(current - fittedHeight) <= 1 && desired < fittedHeight)) {
        fittedHeight = desired;
        win.setContentSize(width, desired);
      }
    });
    win.webContents.on("did-finish-load", () => {
      statusPageLoaded = true;
      updateWindow();
    });
    if (show) win.once("ready-to-show", () => win.show());
    void win.loadFile(path.join(app.getAppPath(), "build/status/index.html")).catch(error => {
      if (closing || win.isDestroyed()) return;
      console.warn("Could not load Companion status.", error);
      win.destroy();
      dialog.showErrorBox("Drawsy AI Companion", "The status window could not load. Reopen it from the tray or reinstall Companion.");
    });
    win.on("close", event => {
      if (closing) return;
      event.preventDefault();
      win.hide();
      setPage("home");
    });
    win.on("closed", () => {
      presenceWindow = null;
      statusPageLoaded = false;
    });
  };

  const start = async () => {
    app.setAppUserModelId("ai.drawsy.companion");
    // Preserve the user-launched lifecycle and clear old login items.
    if (process.platform === "darwin" || process.platform === "win32") {
      app.setLoginItemSettings({ openAtLogin: false });
    }
    if (process.platform !== "darwin") createPresenceWindow(process.platform === "win32");
    tray = new Tray(trayImage);
    tray.setToolTip("Drawsy AI Companion");
    if (process.platform !== "darwin") tray.on("click", showPresenceWindow);
    refreshMenu();
    await startBridge();
  };

  app.on("activate", () => {
    if (process.platform === "darwin") {
      tray?.popUpContextMenu();
    } else {
      showPresenceWindow();
    }
  });

  app.on("second-instance", () => {
    if (process.platform !== "darwin") {
      showPresenceWindow();
    }
  });

  if (process.platform !== "darwin") {
    app.on("window-all-closed", () => {
      // The tray icon owns the application lifetime on Windows and Linux.
    });
  }

  app.on("before-quit", (event) => {
    if (closing) return;
    event.preventDefault();
    void shutdown();
  });

  void app.whenReady().then(start).catch(async (error) => {
    await dialog.showMessageBox({
      type: "error",
      title: "Drawsy AI Companion could not start",
      message: error instanceof Error ? error.message : String(error)
    });
    app.exit(1);
  });
}

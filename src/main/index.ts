import path from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  powerSaveBlocker,
  screen,
  session,
} from "electron";
import { IPC_CHANNELS } from "@shared/ipc-channels";
import { closeDatabase, initDatabase } from "./db/client";
import { registerDbIpcHandlers } from "./ipc";
import { registerExportIpcHandlers } from "./ipc/export-ipc";
import {
  loadWindowState,
  saveWindowState,
  type PersistedWindowState,
} from "./window-state";

const WINDOW_DEFAULTS = {
  width: 1280,
  height: 760,
  minWidth: 960,
  minHeight: 640,
};

let mainWindow: BrowserWindow | null = null;
let pendingBluetoothCallback: ((deviceId: string) => void) | null = null;
let powerSaveBlockerId: number | null = null;
let workoutActive = false;
let allowClose = false;
let closeDialogOpen = false;
let quitRequested = false;
let windowStateSaveTimer: ReturnType<typeof setTimeout> | null = null;

function getWindowStatePath(): string {
  return path.join(app.getPath("userData"), "window-state.json");
}

function captureAndSaveWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const isMaximized = win.isMaximized();
  if (win.isFullScreen()) return;
  const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
  const state: PersistedWindowState = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    isMaximized,
  };
  saveWindowState(getWindowStatePath(), state);
}

function scheduleSaveWindowState(win: BrowserWindow): void {
  if (windowStateSaveTimer) {
    clearTimeout(windowStateSaveTimer);
  }
  windowStateSaveTimer = setTimeout(() => {
    windowStateSaveTimer = null;
    captureAndSaveWindowState(win);
  }, 250);
}

function setPreventSleep(active: boolean): void {
  if (active) {
    if (
      powerSaveBlockerId === null ||
      !powerSaveBlocker.isStarted(powerSaveBlockerId)
    ) {
      powerSaveBlockerId = powerSaveBlocker.start("prevent-display-sleep");
    }
  } else if (powerSaveBlockerId !== null) {
    if (powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      powerSaveBlocker.stop(powerSaveBlockerId);
    }
    powerSaveBlockerId = null;
  }
}

function emitWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  win.webContents.send(IPC_CHANNELS.WINDOW_STATE_CHANGED, {
    isFullScreen: win.isFullScreen(),
    isAlwaysOnTop: win.isAlwaysOnTop(),
  });
}

function resolvePendingBluetooth(deviceId: string): void {
  if (!pendingBluetoothCallback) return;
  const callback = pendingBluetoothCallback;
  pendingBluetoothCallback = null;
  callback(deviceId || "");
}

function setupContentSecurityPolicy(): void {
  const rendererDevUrl = process.env.ELECTRON_RENDERER_URL;
  const isDev = Boolean(rendererDevUrl);

  const csp = isDev
    ? [
        "default-src 'self'",
        `script-src 'self' 'unsafe-inline' ${rendererDevUrl}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "media-src 'self' data: blob:",
        `connect-src 'self' ${rendererDevUrl} ws: wss:`,
      ].join("; ")
    : [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "media-src 'self' data: blob:",
        "connect-src 'self'",
      ].join("; ");

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [csp],
      },
    });
  });
}

function registerBleBridgeIpc(): void {
  ipcMain.on(IPC_CHANNELS.BLE_SELECT_DEVICE, (_event, deviceId: unknown) => {
    resolvePendingBluetooth(typeof deviceId === "string" ? deviceId : "");
  });

  ipcMain.on(IPC_CHANNELS.BLE_CANCEL_SELECTION, () => {
    resolvePendingBluetooth("");
  });
}

function registerWindowIpc(): void {
  ipcMain.handle(IPC_CHANNELS.WINDOW_GET_STATE, () => ({
    isFullScreen: mainWindow && !mainWindow.isDestroyed() ? mainWindow.isFullScreen() : false,
    isAlwaysOnTop: mainWindow && !mainWindow.isDestroyed() ? mainWindow.isAlwaysOnTop() : false,
  }));

  ipcMain.handle(
    IPC_CHANNELS.WINDOW_SET_ALWAYS_ON_TOP,
    (_event, flag: unknown) => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      mainWindow.setAlwaysOnTop(Boolean(flag));
      emitWindowState(mainWindow);
      return mainWindow.isAlwaysOnTop();
    },
  );

  ipcMain.on(IPC_CHANNELS.WINDOW_SET_PREVENT_SLEEP, (_event, active: unknown) => {
    setPreventSleep(Boolean(active));
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_SET_WORKOUT_ACTIVE, (_event, active: unknown) => {
    workoutActive = Boolean(active);
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_CONFIRM_CLOSE, () => {
    workoutActive = false;
    allowClose = true;
    setPreventSleep(false);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
    if (quitRequested) {
      app.quit();
    }
  });
}

function createWindow(): BrowserWindow {
  const displays = screen.getAllDisplays().map((d) => d.workArea);
  const initialState = loadWindowState(
    getWindowStatePath(),
    displays,
    WINDOW_DEFAULTS,
  );

  const win = new BrowserWindow({
    width: initialState.width,
    height: initialState.height,
    ...(typeof initialState.x === "number" && typeof initialState.y === "number"
      ? { x: initialState.x, y: initialState.y }
      : {}),
    minWidth: WINDOW_DEFAULTS.minWidth,
    minHeight: WINDOW_DEFAULTS.minHeight,
    backgroundColor: "#141415",
    title: "Radball Indoor Trainer",
    ...(process.platform === "darwin"
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 16, y: 22 },
        }
      : process.platform === "win32"
        ? {
            titleBarStyle: "hidden" as const,
            titleBarOverlay: {
              color: "#00000000",
              symbolColor: "#ededed",
              height: 55,
            },
            autoHideMenuBar: true,
          }
        : {}),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = win;

  if (initialState.isMaximized) {
    win.maximize();
  }

  win.on("resize", () => scheduleSaveWindowState(win));
  win.on("move", () => scheduleSaveWindowState(win));
  win.on("maximize", () => scheduleSaveWindowState(win));
  win.on("unmaximize", () => scheduleSaveWindowState(win));

  win.on("enter-full-screen", () => emitWindowState(win));
  win.on("leave-full-screen", () => emitWindowState(win));
  win.on("always-on-top-changed", () => emitWindowState(win));

  win.on("close", (event) => {
    if (windowStateSaveTimer) {
      clearTimeout(windowStateSaveTimer);
      windowStateSaveTimer = null;
    }
    captureAndSaveWindowState(win);

    if (workoutActive && !allowClose) {
      event.preventDefault();
      if (closeDialogOpen) return;
      closeDialogOpen = true;
      void dialog
        .showMessageBox(win, {
          type: "warning",
          title: "Aktives Workout",
          message: "Es läuft noch ein Workout.",
          detail:
            "Möchtest du den bisherigen Stand speichern oder die Einheit verwerfen?",
          buttons: ["Speichern & beenden", "Verwerfen & schliessen", "Abbrechen"],
          defaultId: 2,
          cancelId: 2,
        })
        .then(({ response }) => {
          closeDialogOpen = false;
          if (win.isDestroyed()) return;
          if (response === 0) {
            win.webContents.send(IPC_CHANNELS.WINDOW_CLOSE_ACTION, "save");
          } else if (response === 1) {
            win.webContents.send(IPC_CHANNELS.WINDOW_CLOSE_ACTION, "discard");
          } else {
            quitRequested = false;
          }
        })
        .catch(() => {
          closeDialogOpen = false;
          quitRequested = false;
        });
    }
  });

  win.webContents.on("select-bluetooth-device", (event, deviceList, callback) => {
    event.preventDefault();
    pendingBluetoothCallback = callback;
    if (!win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.BLE_DEVICE_LIST, deviceList);
    }
  });

  win.webContents.on("did-start-loading", () => {
    resolvePendingBluetooth("");
  });

  win.webContents.on("render-process-gone", () => {
    resolvePendingBluetooth("");
  });

  win.on("closed", () => {
    if (windowStateSaveTimer) {
      clearTimeout(windowStateSaveTimer);
      windowStateSaveTimer = null;
    }
    resolvePendingBluetooth("");
    setPreventSleep(false);
    mainWindow = null;
    workoutActive = false;
    allowClose = false;
    closeDialogOpen = false;
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  return win;
}

app.on("before-quit", () => {
  quitRequested = true;
});

app.whenReady().then(() => {
  const dbPath = path.join(app.getPath("userData"), "radball-trainer.db");
  initDatabase({ dbPath });

  setupContentSecurityPolicy();
  registerBleBridgeIpc();
  registerWindowIpc();
  registerDbIpcHandlers();
  registerExportIpcHandlers();

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("will-quit", () => {
  resolvePendingBluetooth("");
  setPreventSleep(false);
  closeDatabase();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

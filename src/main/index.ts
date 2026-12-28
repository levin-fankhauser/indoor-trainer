import path from "node:path";
import { app, BrowserWindow, ipcMain, session } from "electron";
import { IPC_CHANNELS } from "@shared/ipc-channels";
import { closeDatabase, initDatabase } from "./db/client";
import { registerDbIpcHandlers } from "./ipc";
import { registerExportIpcHandlers } from "./ipc/export-ipc";

let pendingBluetoothCallback: ((deviceId: string) => void) | null = null;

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
        `connect-src 'self' ${rendererDevUrl} ws: wss:`,
      ].join("; ")
    : [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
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

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 640,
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
    resolvePendingBluetooth("");
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  return win;
}

app.whenReady().then(() => {
  const dbPath = path.join(app.getPath("userData"), "radball-trainer.db");
  initDatabase({ dbPath });

  setupContentSecurityPolicy();
  registerBleBridgeIpc();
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
  closeDatabase();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

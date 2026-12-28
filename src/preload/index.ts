import { contextBridge, ipcRenderer } from "electron";
import type {
  AppInfoApi,
  BleBridgeApi,
  BleDeviceInfo,
  DbApi,
  ExportApi,
} from "@shared/types";

// Keep channel literals inline so preload runs cleanly with sandbox: true.
const bleBridge: BleBridgeApi = {
  onDeviceList: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, devices: BleDeviceInfo[]) => {
      callback(devices);
    };
    ipcRenderer.on("ble:device-list", listener);
    return () => {
      ipcRenderer.removeListener("ble:device-list", listener);
    };
  },
  selectDevice: (deviceId) => {
    ipcRenderer.send("ble:select-device", deviceId);
  },
  cancelSelection: () => {
    ipcRenderer.send("ble:cancel-selection");
  },
};

const dbApi: DbApi = {
  getInfo: () => ipcRenderer.invoke("db:get-info"),
  settings: {
    getAll: () => ipcRenderer.invoke("db:settings:get-all"),
    update: (partial) => ipcRenderer.invoke("db:settings:update", partial),
  },
  mappings: {
    list: (context) => ipcRenderer.invoke("db:mappings:list", context),
    replaceAction: (context, action, inputIds) =>
      ipcRenderer.invoke("db:mappings:replace-action", context, action, inputIds),
    setEnabled: (id, enabled) =>
      ipcRenderer.invoke("db:mappings:set-enabled", id, enabled),
    reset: (context) => ipcRenderer.invoke("db:mappings:reset", context),
  },
  gearProfiles: {
    list: () => ipcRenderer.invoke("db:gear-profiles:list"),
    get: (id) => ipcRenderer.invoke("db:gear-profiles:get", id),
    upsert: (profile) => ipcRenderer.invoke("db:gear-profiles:upsert", profile),
    remove: (id) => ipcRenderer.invoke("db:gear-profiles:delete", id),
  },
  workouts: {
    list: () => ipcRenderer.invoke("db:workouts:list"),
    get: (id) => ipcRenderer.invoke("db:workouts:get", id),
    upsert: (input) => ipcRenderer.invoke("db:workouts:upsert", input),
    remove: (id) => ipcRenderer.invoke("db:workouts:delete", id),
  },
  sessions: {
    list: () => ipcRenderer.invoke("db:sessions:list"),
    get: (id) => ipcRenderer.invoke("db:sessions:get", id),
    create: (input) => ipcRenderer.invoke("db:sessions:create", input),
    finish: (id, input) => ipcRenderer.invoke("db:sessions:finish", id, input),
    remove: (id) => ipcRenderer.invoke("db:sessions:delete", id),
    insertSamples: (sessionId, samples) =>
      ipcRenderer.invoke("db:sessions:insert-samples", sessionId, samples),
    getSamples: (sessionId) => ipcRenderer.invoke("db:sessions:get-samples", sessionId),
  },
  ftp: {
    list: () => ipcRenderer.invoke("db:ftp:list"),
    latest: () => ipcRenderer.invoke("db:ftp:latest"),
    add: (input) => ipcRenderer.invoke("db:ftp:add", input),
  },
};

const exportApi: ExportApi = {
  exportSessionFit: (sessionId) => ipcRenderer.invoke("export:session-fit", sessionId),
  openWorkoutFile: () => ipcRenderer.invoke("workout:open-file"),
  saveWorkoutJson: (suggestedFileName, jsonContent) =>
    ipcRenderer.invoke("workout:save-json", suggestedFileName, jsonContent),
  saveWorkoutZwo: (suggestedFileName, zwoContent) =>
    ipcRenderer.invoke("workout:save-zwo", suggestedFileName, zwoContent),
};

const appInfo: AppInfoApi = {
  platform: process.platform,
};

contextBridge.exposeInMainWorld("bleBridge", bleBridge);
contextBridge.exposeInMainWorld("dbApi", dbApi);
contextBridge.exposeInMainWorld("exportApi", exportApi);
contextBridge.exposeInMainWorld("appInfo", appInfo);

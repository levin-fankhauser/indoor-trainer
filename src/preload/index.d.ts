import type {
  AppInfoApi,
  BleBridgeApi,
  DbApi,
  ExportApi,
  WindowApi,
} from "@shared/types";

declare global {
  interface Window {
    bleBridge: BleBridgeApi;
    dbApi: DbApi;
    exportApi: ExportApi;
    appInfo?: AppInfoApi;
    windowApi?: WindowApi;
  }
}

export {};

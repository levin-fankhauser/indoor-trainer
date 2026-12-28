import type { AppInfoApi, BleBridgeApi, DbApi, ExportApi } from "@shared/types";

declare global {
  interface Window {
    bleBridge: BleBridgeApi;
    dbApi: DbApi;
    exportApi: ExportApi;
    appInfo?: AppInfoApi;
  }
}

export {};

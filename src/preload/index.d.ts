import type { BleBridgeApi, DbApi, ExportApi } from "@shared/types";

declare global {
  interface Window {
    bleBridge: BleBridgeApi;
    dbApi: DbApi;
    exportApi: ExportApi;
  }
}

export {};

import type { BleBridgeApi, DbApi } from "@shared/types";

declare global {
  interface Window {
    bleBridge: BleBridgeApi;
    dbApi: DbApi;
  }
}

export {};

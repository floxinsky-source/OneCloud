import type { OneCloudApi } from "../shared/ipc";

declare global {
  interface Window {
    onecloud: OneCloudApi;
    splashBridge?: {
      onStatus: (cb: (text: string) => void) => () => void;
      onDone: (cb: () => void) => () => void;
    };
  }
}

export {};

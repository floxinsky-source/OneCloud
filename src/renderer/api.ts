import type { OneCloudApi } from "../shared/ipc";

/** API, проброшенный через preload (contextBridge). */
export function api(): OneCloudApi {
  return window.onecloud;
}

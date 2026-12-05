// preload заставки: только статусы и сигнал завершения
import { contextBridge, ipcRenderer } from "electron";
import { IPC } from "../shared/ipc";

contextBridge.exposeInMainWorld("splashBridge", {
  onStatus: (cb: (text: string) => void) => {
    const listener = (_e: unknown, text: string) => cb(text);
    ipcRenderer.on(IPC.splashStatus, listener);
    return () => ipcRenderer.removeListener(IPC.splashStatus, listener);
  },
  onDone: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on(IPC.splashDone, listener);
    return () => ipcRenderer.removeListener(IPC.splashDone, listener);
  },
});

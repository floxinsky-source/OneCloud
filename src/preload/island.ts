import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("island", {
  hover: (on: boolean) => ipcRenderer.send("island:hover", on),
  cmd: (c: string) => ipcRenderer.send("island:cmd", c),
  dot: (on: boolean) => ipcRenderer.send("island:dot", on),
  on: (name: string, cb: (v: unknown) => void) => ipcRenderer.on(`island:${name}`, (_e, v) => cb(v)),
});

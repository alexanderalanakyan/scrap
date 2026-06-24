import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("api", {
  startDownloads: () => ipcRenderer.invoke("start-downloads"),

  cancelDownloads: () => ipcRenderer.invoke("cancel-downloads"),

  onLog: (callback: (message: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, message: string) => {
      callback(message);
    };

    ipcRenderer.on("log", listener);

    return () => ipcRenderer.removeListener("log", listener);
  },

  onProgress: (callback: (progress: any) => void) => {
    const listener = (_: Electron.IpcRendererEvent, progress: any) => {
      callback(progress);
    };

    ipcRenderer.on("progress", listener);

    return () => ipcRenderer.removeListener("progress", listener);
  },

  onDownloadStarted: (callback: (download: any) => void) => {
    const listener = (_: Electron.IpcRendererEvent, download: any) => {
      callback(download);
    };

    ipcRenderer.on("download-started", listener);

    return () => ipcRenderer.removeListener("download-started", listener);
  },

  onDownloadFinished: (callback: (download: any) => void) => {
    const listener = (_: Electron.IpcRendererEvent, download: any) => {
      callback(download);
    };

    ipcRenderer.on("download-finished", listener);

    return () => ipcRenderer.removeListener("download-finished", listener);
  },

  onComplete: (
    callback: (result: {
      failed: string[];
      skipped: string[];
    }) => void
  ) => {
    const listener = (
      _: Electron.IpcRendererEvent,
      result: {
        failed: string[];
        skipped: string[];
      }
    ) => {
      callback(result);
    };

    ipcRenderer.on("complete", listener);

    return () => ipcRenderer.removeListener("complete", listener);
  },

  onError: (callback: (message: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, message: string) => {
      callback(message);
    };

    ipcRenderer.on("error", listener);

    return () => ipcRenderer.removeListener("error", listener);
  },
});
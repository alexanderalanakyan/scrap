import { app, BrowserWindow, ipcMain } from "electron";
import path from "path";
import { runDownloader } from "./downloader.js";

let mainWindow: BrowserWindow | null = null;
let cancelRequested = false;
let downloaderRunning = false;
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 750,
    minWidth: 900,
    minHeight: 650,
    title: "Nexus Downloader",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));

  // Uncomment for development.
  // mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("start-downloads", async () => {
  if (downloaderRunning) {
    return {
      ok: false,
      message: "Downloader is already running.",
    };
  }

  cancelRequested = false;
  downloaderRunning = true;

  try {
    await runDownloader({
      isCancelled: () => cancelRequested,

      onLog(message) {
        mainWindow?.webContents.send("log", message);
      },

      onProgress(progress) {
        mainWindow?.webContents.send("progress", progress);
      },

      onDownloadStarted(download) {
        mainWindow?.webContents.send("download-started", download);
      },

      onDownloadFinished(download) {
        mainWindow?.webContents.send("download-finished", download);
      },

      onComplete(result) {
        mainWindow?.webContents.send("complete", result);
      },
    });

    return {
      ok: true,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : String(err);

    mainWindow?.webContents.send("error", message);

    return {
      ok: false,
      message,
    };
  } finally {
    downloaderRunning = false;
  }
});

ipcMain.handle("cancel-downloads", async () => {
  cancelRequested = true;
  return {
    ok: true,
  };
});
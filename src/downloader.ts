import { spawn } from "child_process";
import { existsSync, mkdirSync, readFileSync } from "fs";
import path from "path";
import type { Browser, CDPSession } from "puppeteer";
import { connect } from "puppeteer";

const downloadPath = path.join(import.meta.dirname, "downloads");

export interface DownloadProgress {
  current: number;
  total: number;
  percent: number;
  url: string;
  filename?: string;
  status: string;
}

export interface DownloadResult {
  url: string;
  filename?: string;
  success: boolean;
  skipped?: boolean;
}

export interface DownloaderEvents {
  onLog?: (message: string) => void;
  onProgress?: (progress: DownloadProgress) => void;
  onDownloadStarted?: (download: DownloadResult) => void;
  onDownloadFinished?: (download: DownloadResult) => void;
  onComplete?: (result: {
    failed: string[];
    skipped: string[];
  }) => void;
  isCancelled?: () => boolean;
}

export async function runDownloader(
  events: DownloaderEvents = {}
): Promise<void> {
  const urls: string[] = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "mods.json"), {
      encoding: "utf-8",
    })
  );

  const failArr: string[] = [];
  const skippedArr: string[] = [];

  mkdirSync(downloadPath, { recursive: true });

  events.onLog?.("Launching Chromium...");

  const chrome = spawn("chromium", ["--remote-debugging-port=9222"], {
    detached: true,
    stdio: "ignore",
  });

  chrome.unref();

  await waitForCDP("http://127.0.0.1:9222/json/version");

  events.onLog?.("Connecting to Chromium...");

  const browser = await connect({
    browserURL: "http://127.0.0.1:9222",
  });

  const client = await browser.target().createCDPSession();

  await client.send("Browser.setDownloadBehavior", {
    behavior: "allow",
    downloadPath,
    eventsEnabled: true,
  });

  for (let i = 0; i < urls.length; i++) {
    if (events.isCancelled?.()) {
      events.onLog?.("Download cancelled.");
      break;
    }

    await clickOnDownload(
      urls[i] as string,
      i + 1,
      urls.length,
      browser,
      failArr,
      skippedArr,
      client,
      events
    );
  }

  events.onComplete?.({
    failed: failArr,
    skipped: skippedArr,
  });

  events.onLog?.("All downloads finished.");

  await browser.disconnect();
}

async function waitForCDP(url: string, timeout = 10_000) {
  const start = Date.now();

  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(url);

      if (res.ok) {
        return;
      }
    } catch {}

    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  throw new Error("Chrome CDP did not start in time");
}

async function clickOnDownload(
  url: string,
  current: number,
  total: number,
  browser: Browser,
  failArr: string[],
  skippedArr: string[],
  client: CDPSession,
  events: DownloaderEvents
) {
  const page = await browser.newPage();

  try {
    events.onProgress?.({
      current,
      total,
      percent: Math.round(((current - 1) / total) * 100),
      url,
      status: "Opening page...",
    });

    await page.goto(url, {
      waitUntil: "domcontentloaded",
    });

const filenameRaw = await page.$eval(
  "mod-file-download",
  (el) => el.getAttribute("file-uri")
);

if (!filenameRaw) {
  throw new Error("Could not determine download filename.");
}

const filename: string = filenameRaw;

    if (!filename) {
      throw new Error("Could not determine download filename.");
    }

    events.onDownloadStarted?.({
      url,
      filename,
      success: false,
    });

    events.onProgress?.({
      current,
      total,
      percent: Math.round(((current - 1) / total) * 100),
      url,
      filename,
      status: "Checking existing file...",
    });

    const destination = path.join(downloadPath, filename);

    if (existsSync(destination)) {
      skippedArr.push(url);

      events.onLog?.(`Skipping ${filename}`);

      events.onDownloadFinished?.({
        url,
        filename,
        success: true,
        skipped: true,
      });

      events.onProgress?.({
        current,
        total,
        percent: Math.round((current / total) * 100),
        url,
        filename,
        status: "Skipped",
      });

      return;
    }

    const done = waitForDownload(
      client,
      current,
      total,
      url,
      filename,
      events
    );

    await page.waitForSelector(
      "pierce/.nxm-button-secondary-filled-weak",
      {
        timeout: 5000,
      }
    );

    await page.click("pierce/.nxm-button-secondary-filled-weak");

    await done;
    events.onLog?.(`Done: ${filename}`);

    events.onDownloadFinished?.({
      url,
      filename,
      success: true,
    });

    events.onProgress?.({
      current,
      total,
      percent: Math.round((current / total) * 100),
      url,
      filename,
      status: "Completed",
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);

    failArr.push(url);

    events.onLog?.(`Failed: ${url} (${message})`);

    events.onDownloadFinished?.({
      url,
      success: false,
    });

    events.onProgress?.({
      current,
      total,
      percent: Math.round((current / total) * 100),
      url,
      status: "Failed",
    });
  } finally {
    await page.close();
  }
}

function waitForDownload(
  client: CDPSession,
  current: number,
  total: number,
  url: string,
  filename: string,
  events: DownloaderEvents,
  idleTimeout = 30_000
): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    let targetGuid: string | null = null;

    const cleanup = () => {
      clearTimeout(timer);

      client.off("Browser.downloadWillBegin", onBegin);
      client.off("Browser.downloadProgress", onProgress);
    };

    const resetTimer = () => {
      clearTimeout(timer);

      timer = setTimeout(() => {
        cleanup();
        reject(
          new Error("Download stalled (no progress for 30 seconds)")
        );
      }, idleTimeout);
    };

    const onBegin = (event: {
      guid: string;
      suggestedFilename: string;
    }) => {
      targetGuid = event.guid;

      events.onLog?.(
        `Download started: ${event.suggestedFilename}`
      );

      events.onProgress?.({
        current,
        total,
        percent: Math.round(((current - 1) / total) * 100),
        url,
        filename,
        status: "Downloading...",
      });

      resetTimer();
    };

    const onProgress = (event: {
      guid: string;
      state: string;
      receivedBytes: number;
      totalBytes: number;
    }) => {
      if (event.guid !== targetGuid) {
        return;
      }

      if (event.state === "inProgress") {
        resetTimer();

        const filePercent =
          event.totalBytes > 0
            ? Math.round(
                (event.receivedBytes / event.totalBytes) * 100
              )
            : 0;

        events.onProgress?.({
          current,
          total,
          percent: Math.round(
            (((current - 1) + filePercent / 100) / total) * 100
          ),
          url,
          filename,
          status: `Downloading (${filePercent}%)`,
        });

        events.onLog?.(
          `${filename}: ${event.receivedBytes}/${event.totalBytes}`
        );
      } else if (event.state === "completed") {
        cleanup();
        resolve();
      } else if (event.state === "canceled") {
        cleanup();
        reject(new Error("Download was canceled"));
      }
    };

    resetTimer();

    client.on("Browser.downloadWillBegin", onBegin);
    client.on("Browser.downloadProgress", onProgress);
  });
}
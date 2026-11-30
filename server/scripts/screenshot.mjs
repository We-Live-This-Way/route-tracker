/**
 * Headless screenshot of the public embed page with the sample Boca Raton route.
 * Uses Chrome DevTools Protocol over the built-in WebSocket (Node 22+).
 */
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { mkdirSync, existsSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "screenshots");
const outFile = join(outDir, "embed-boca-demo.png");
mkdirSync(outDir, { recursive: true });

const url = process.env.SCREENSHOT_URL || "http://127.0.0.1:8787/embed/boca-demo";
const chrome =
  process.env.CHROME_PATH ||
  ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) =>
    existsSync(p)
  );

if (!chrome) {
  console.error("No Chrome/Chromium found.");
  process.exit(1);
}

function waitPort(port, host = "127.0.0.1", timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const sock = createConnection({ port, host }, () => {
        sock.end();
        resolve();
      });
      sock.on("error", () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error("timed out waiting for port " + port));
        else setTimeout(tryOnce, 150);
      });
    };
    tryOnce();
  });
}

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = [];
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result || {});
    }
    if (msg.method) listeners.forEach((fn) => fn(msg));
  });
  return {
    ready,
    close: () => ws.close(),
    on: (fn) => listeners.push(fn),
    send(method, params = {}) {
      const msg = { id: ++id, method, params };
      ws.send(JSON.stringify(msg));
      return new Promise((resolve, reject) => pending.set(msg.id, { resolve, reject }));
    },
  };
}

const debugPort = 9224;
const userData = join(tmpdir(), "route-map-chrome");
const child = spawn(
  chrome,
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--window-size=1280,720",
    `--remote-debugging-port=${debugPort}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${userData}`,
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] }
);

try {
  await waitPort(debugPort);
  const created = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(url)}`, {
    method: "PUT",
  }).then((r) => r.json());
  if (!created.webSocketDebuggerUrl) throw new Error("no page websocket");

  const client = cdp(created.webSocketDebuggerUrl);
  await client.ready;

  let loadedResolve;
  const loaded = new Promise((resolve) => {
    loadedResolve = resolve;
  });
  client.on((msg) => {
    if (msg.method === "Page.loadEventFired") loadedResolve();
  });

  await client.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  // The page may already have loaded from /json/new.
  const readyState = await client.send("Runtime.evaluate", {
    expression: "document.readyState",
    returnByValue: true,
  });
  if (readyState.result?.value !== "complete") {
    await Promise.race([loaded, new Promise((r) => setTimeout(r, 8000))]);
  }

  // Wait until Leaflet has tiles or a path, then a short settle for paint.
  const start = Date.now();
  let ready = false;
  while (Date.now() - start < 15000) {
    const ev = await client.send("Runtime.evaluate", {
      expression: `({
        tiles: document.querySelectorAll('.leaflet-tile-loaded').length,
        path: document.querySelectorAll('.leaflet-zoom-animated').length,
        chip: document.getElementById('chip')?.className || '',
        title: document.title
      })`,
      returnByValue: true,
    });
    const v = ev.result?.value || {};
    if (v.tiles >= 4) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  await new Promise((r) => setTimeout(r, ready ? 800 : 2000));

  const shot = await client.send("Page.captureScreenshot", { format: "png", fromSurface: true });
  writeFileSync(outFile, Buffer.from(shot.data, "base64"));
  client.close();
  console.log("Wrote " + outFile + (ready ? " (tiles loaded)" : " (tiles may still be loading)"));
} finally {
  child.kill("SIGKILL");
}

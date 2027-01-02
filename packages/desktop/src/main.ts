import { app, BrowserWindow, dialog, Menu, net, screen, session, type Session } from "electron";
import fs from "node:fs";
import path from "node:path";
import { isGame, serverFrom } from "./address";
import { keepUpdated } from "./updates";
import { MIN_HEIGHT, MIN_WIDTH, parseState, type WindowState } from "./windowState";

/**
 * Pc-klienten: et vindue om den samme side, som browseren viser. Spillet hentes fra serveren ved hver
 * start, så klient og server altid passer sammen, og en udrulning når ud uden en ny klient.
 *
 * --server=http://localhost:5173  en anden server
 * --perf                          spillets måler slået til, grafikkortet i titellinjen og F12 til udviklerværktøjer
 */
const RETRY_MS = 5000;
/** Modeller, teksturer og lyd fylder ca. 170 MB. Uden et fast loft kan Chromium smide dem ud, når disken er fyldt. */
const CACHE_BYTES = 1024 ** 3;
/** Det, spillet bruger: skjult musepil under kamerastyring og at kopiere tekst. */
const ALLOWED = new Set(["pointerLock", "fullscreen", "clipboard-sanitized-write"]);

const perf = process.argv.includes("--perf");
const offlinePage = path.join(app.getAppPath(), "offline.html");

let window: BrowserWindow | null = null;
let retry: NodeJS.Timeout | undefined;

// På en bærbar med to grafikkort vælger Windows ellers ofte det svage.
app.commandLine.appendSwitch("force_high_performance_gpu");
app.commandLine.appendSwitch("disk-cache-size", String(CACHE_BYTES));

// Et nyt klik på ikonet viser det vindue, der allerede er åbent.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(start);
}

function start() {
  let server: URL;
  try {
    server = serverFrom(process.argv);
  } catch (e) {
    dialog.showErrorBox("OnlineRPG", e instanceof Error ? e.message : String(e));
    return app.quit();
  }
  // Uden menu er Ctrl+W, Ctrl+R, F5 og zoom væk. Kopiér og indsæt virker stadig i tekstfelter.
  Menu.setApplicationMenu(null);
  limitPermissions(session.defaultSession, server);
  window = open(server);
  keepUpdated();
}

function limitPermissions(ses: Session, server: URL) {
  ses.setPermissionRequestHandler((_contents, permission, answer, details) =>
    answer(ALLOWED.has(permission) && isGame(details.requestingUrl, server)),
  );
  ses.setPermissionCheckHandler((_contents, permission, origin) => ALLOWED.has(permission) && isGame(origin, server));
}

function open(server: URL): BrowserWindow {
  const state = loadState();
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    ...state.bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    fullscreen: state.fullscreen,
    title: "OnlineRPG",
    backgroundColor: "#0b0d12",
    show: false,
    // Siden kommer fra nettet og får derfor ikke mere adgang til maskinen end i en browser.
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, devTools: perf, spellcheck: false },
  });
  if (state.maximized && !state.fullscreen) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.on("close", () => saveState(win));
  win.on("closed", () => {
    clearTimeout(retry);
    window = null;
  });

  const { webContents } = win;
  webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  webContents.on("will-navigate", (e) => {
    if (!isGame(e.url, server)) e.preventDefault();
  });
  webContents.on("will-redirect", (e) => {
    if (e.isMainFrame && !isGame(e.url, server)) e.preventDefault();
  });
  webContents.on("before-input-event", (e, input) => {
    if (input.type !== "keyDown" || input.isAutoRepeat) return;
    // Vinduets egen fulde skærm, ikke sidens: så hører Esc kun til spillet.
    if (input.key === "F11" || (input.key === "Enter" && input.alt)) {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (perf && input.key === "F12") webContents.toggleDevTools();
  });

  const game = new URL(server);
  if (perf) {
    game.searchParams.set("perf", "1");
    webContents.on("did-finish-load", () => void showGpu(win, server));
    win.on("page-title-updated", (e) => e.preventDefault());
  }
  // Serveren svarer ikke, eller proxyen foran svarer, at spillet er nede.
  const offline = () => void waitForServer(win, server, game);
  webContents.on("did-fail-load", (_e, code, _text, _url, isMainFrame) => {
    // -3: indlæsningen blev afbrudt af en ny.
    if (isMainFrame && code !== -3) offline();
  });
  webContents.on("did-navigate", (_e, _url, status) => {
    if (status >= 500) offline();
  });
  load(win, game);
  return win;
}

/** Fejl håndteres i did-fail-load; løftet afvises også og må ikke vælte programmet. */
function load(win: BrowserWindow, url: URL) {
  win.loadURL(url.href).catch(() => {});
}

/** Viser en besked, og åbner spillet, så snart serveren svarer igen. */
async function waitForServer(win: BrowserWindow, server: URL, game: URL) {
  clearTimeout(retry);
  await win.loadFile(offlinePage).catch(() => {});
  const ask = async () => {
    const up = await net
      .fetch(new URL("/health", server).href, { cache: "no-store", signal: AbortSignal.timeout(RETRY_MS) })
      .then((r) => r.ok)
      .catch(() => false);
    if (win.isDestroyed()) return;
    if (up) load(win, game);
    else retry = setTimeout(() => void ask(), RETRY_MS);
  };
  retry = setTimeout(() => void ask(), RETRY_MS);
}

/** Skriver i titellinjen, hvilket grafikkort spillet bruger. */
async function showGpu(win: BrowserWindow, server: URL) {
  if (!isGame(win.webContents.getURL(), server)) return;
  const name: unknown = await win.webContents.executeJavaScript(`(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "ukendt";
  })()`);
  if (!win.isDestroyed()) win.setTitle(`OnlineRPG – grafikkort: ${String(name)}`);
}

const stateFile = () => path.join(app.getPath("userData"), "window.json");

function loadState(): WindowState {
  let text: string | null = null;
  try {
    text = fs.readFileSync(stateFile(), "utf8");
  } catch {
    // Første start.
  }
  return parseState(text, screen.getAllDisplays().map((d) => d.workArea));
}

function saveState(win: BrowserWindow) {
  const state: WindowState = { bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullscreen: win.isFullScreen() };
  try {
    fs.writeFileSync(stateFile(), JSON.stringify(state));
  } catch {
    // Kan pladsen ikke gemmes, åbner vinduet blot som første gang.
  }
}

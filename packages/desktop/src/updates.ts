import { app } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "node:fs";
import path from "node:path";

const CHECK_MS = 4 * 60 * 60 * 1000;

/**
 * Henter nye versioner af skallen i baggrunden. De installeres, når spilleren selv lukker programmet,
 * så ingen afbrydes midt i en kamp. Gælder kun den installerede udgave, ikke en udpakket zip.
 */
export function keepUpdated() {
  const installed = fs.existsSync(path.join(path.dirname(app.getPath("exe")), "Uninstall OnlineRPG.exe"));
  if (!app.isPackaged || !installed) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  // Uden net, eller mens GitHub er nede, spiller man videre på den version, man har.
  autoUpdater.on("error", (e) => console.warn(`Opdatering: ${e.message}`));
  const check = () => void autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, CHECK_MS);
}

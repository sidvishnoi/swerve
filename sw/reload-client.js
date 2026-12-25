// @ts-nocheck
import { PATH } from "./config.js";

/**
 * runs in every served HTML page, reloading it when the folder changes.
 * It is sent as source text so it can't use anything else from this file
 * @param {typeof PATH} paths
 */
async function reloadClient(paths) {
  const badge = "color:#0b8a3e;font-weight:bold";
  const info = (...args) => console.info("%c[swerve]%c", badge, "", ...args);
  const error = (...args) => console.error("%c[swerve]%c", badge, "", ...args);

  info(
    `serves this page from a local folder.`,
    `Turn it off with ?exit or ${paths.off}`,
  );
  leaveWhenSwitchedOff();
  await startWatching();

  // swerve switches itself off after a while idle: leave this page when it does
  function leaveWhenSwitchedOff() {
    fetch(paths.ping).then(
      (response) => {
        if (response.status !== 204) return location.reload();
        const idleMsLeft = Number(response.headers.get("X-Idle-Left"));
        setTimeout(leaveWhenSwitchedOff, idleMsLeft + 1000);
      },
      () => setTimeout(leaveWhenSwitchedOff, 60 * 1000), // offline or worker busy: try again later
    );
  }

  async function startWatching() {
    if (!("FileSystemObserver" in self)) {
      error("live reload unavailable: this browser has no FileSystemObserver");
      return;
    }
    try {
      await observeFolder();
    } catch (err) {
      error("live reload unavailable:", err);
    }
  }

  async function observeFolder() {
    const root = await readFolderHandle();
    if (!root) {
      throw new Error("no folder is being served");
    }
    const perm = await root.queryPermission({ mode: "read" });
    if (perm !== "granted") {
      throw new Error("no permission to read the folder");
    }

    let reloadTimer;
    const observer = new FileSystemObserver((records) => {
      const failures = records.filter((record) => record.type === "errored");
      if (failures.length) {
        observer.disconnect();
        error("live reload stopped, the folder watcher failed:", failures);
        return;
      }
      clearTimeout(reloadTimer); // several records often arrive for one save
      reloadTimer = setTimeout(() => location.reload(), 100);
    });
    await observer.observe(root, { recursive: true });
    info("live reload on (FileSystemObserver)");
  }

  async function readFolderHandle() {
    const db = await promisify(indexedDB.open("swerve", 1));
    return promisify(db.transaction("kv").objectStore("kv").get("root"));
  }

  function promisify(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
}

export const RELOAD_JS = `(${reloadClient})(${JSON.stringify(PATH)})`;

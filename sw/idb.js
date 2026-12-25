// @ts-check
import { IDLE_MS } from "./config.js";

/** @template T @param {IDBRequest<T>} request @returns {Promise<T>} */
function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** @type {Promise<IDBDatabase> | undefined} */
let dbPromise;
function openDb() {
  if (!dbPromise) {
    const req = indexedDB.open("swerve", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("kv");
    };
    dbPromise = promisify(req);
  }
  return dbPromise;
}

/**
 * @template T
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T>} run
 * @returns {Promise<T>}
 */
export async function withStore(mode, run) {
  const db = await openDb();
  const store = db.transaction("kv", mode).objectStore("kv");
  return promisify(run(store));
}

/** @returns {Promise<FileSystemDirectoryHandle | undefined>} */
export const getServedFolder = () =>
  withStore("readonly", (s) => s.get("root"));

/** @returns {Promise<number | undefined>} epoch ms */
export const getLastReqTime = () =>
  withStore("readonly", (s) => s.get("lastUsed"));

/** @param {number | undefined} last from getLastReqTime */
export function idleMsLeft(last) {
  if (!last) return Number.POSITIVE_INFINITY;
  return last + IDLE_MS - Date.now(); // <= 0 means expired
}

/** @param {number | undefined} last from getLastReqTime */
export async function recordRequest(last) {
  if (!last || Date.now() - last > 60 * 1000) {
    await withStore("readwrite", (s) => s.put(Date.now(), "lastUsed"));
  }
}

// @ts-check
/// <reference lib="webworker" />

import { CACHE, IDLE_MS, PATH } from "./sw/config.js";
import { serveFromFolder } from "./sw/folder.js";
import { getLastReqTime, idleMsLeft, getServedFolder, recordRequest, withStore } from "./sw/idb.js";

const sw = /** @type {ServiceWorkerGlobalScope} */ (
  /** @type {unknown} */ (self)
);

async function stopServing() {
  await withStore("readwrite", (s) => {
    s.delete("lastUsed");
    return s.delete("root");
  });
}

const refreshStartPage = async () => {
  // throws when offline, so the caller keeps the old copy
  const res = await fetch("/index.html", { cache: "reload" });
  if (res.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(PATH.ui, res);
  }
};

sw.addEventListener("install", (e) => {
  // cache the UI page so /~swerve/ works offline and while we shadow "/"
  e.waitUntil(refreshStartPage().then(() => sw.skipWaiting()));
});
sw.addEventListener("activate", (e) => e.waitUntil(sw.clients.claim()));

sw.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname === "/sw.js") return;
  e.respondWith(routeRequest(url, e.request, e));
});

/**
 * @param {URL} url
 * @param {Request} request
 * @param {ExtendableEvent} event
 */
async function routeRequest(url, request, event) {
  // control URLs work whether or not a folder is being served
  if (
    url.pathname === PATH.off ||
    (request.mode === "navigate" && url.searchParams.has("exit"))
  ) {
    await stopServing();
    return new Response(null, { status: 302, headers: { Location: "/" } });
  }
  if (url.pathname === PATH.ping) return answerPing();

  // read once, used for both the idle check and recording this request
  const lastReqTime = await getLastReqTime();
  if (idleMsLeft(lastReqTime) <= 0) {
    await stopServing();
  }
  const root = await getServedFolder();

  // the start page lives at /~swerve/, and at / while no folder is served
  if (url.pathname === PATH.ui || (!root && url.pathname === "/")) {
    return serveStartPage(request, event);
  }

  if (!root) {
    return fetch(request); // not serving anything: behave like a normal site
  }
  await recordRequest(lastReqTime);
  return serveFromFolder(root, url, request);
}

async function answerPing() {
  const left = idleMsLeft(await getLastReqTime());
  if (left > 0) {
    return new Response(null, {
      status: 204,
      headers: { "X-Idle-Left": String(Math.min(left, IDLE_MS)) },
    });
  }
  await stopServing();
  return new Response(null, { status: 410 });
}

/**
 * @param {Request} req
 * @param {ExtendableEvent} event
 */
async function serveStartPage(req, event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(PATH.ui);
  if (!cached) return fetch(req);
  event.waitUntil(refreshStartPage().catch(() => {}));
  return cached; // stale-while-revalidate
}

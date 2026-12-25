// @ts-check
import { PATH } from "./config.js";
import { directoryListing, respondWithFile } from "./files.js";

/**
 * @param {FileSystemDirectoryHandle} root
 * @param {URL} url
 * @param {Request} req
 */
export async function serveFromFolder(root, url, req) {
  const perm = await root.queryPermission({ mode: "read" });
  if (perm !== "granted") {
    return permissionNeededResponse();
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405 });
  }

  const parts = pathParts(url.pathname);
  if (!parts) {
    return new Response("Bad request", { status: 400 });
  }

  try {
    const target = await findTarget(root, parts, url.pathname.endsWith("/"));
    if (target.type === "file") {
      return respondWithFile(await target.handle.getFile(), req);
    }
    if (target.type === "directory-needs-slash") {
      return redirectToDirectory(url);
    }
    return serveDirectory(target.handle, url.pathname, req);
  } catch (err) {
    return errorResponse(err);
  }
}

function permissionNeededResponse() {
  const html = String.raw; // for syntax highlighting in editor

  const content = html`<!doctype html>
    <meta charset="utf-8" />
    <title>Permission needed</title>
    <p>
      Folder access expired. <a href="${PATH.ui}">Re-grant access</a> or
      <a href="${PATH.off}">turn off</a>.
    </p>`;
  return new Response(content, {
    status: 503,
    headers: { "Content-Type": "text/html" },
  });
}

/**
 * the decoded segments of a URL path, or null if any would escape the folder
 * @param {string} pathname
 * @returns {string[] | null}
 */
function pathParts(pathname) {
  let parts;
  try {
    parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const unsafe = parts.some((p) => p === ".." || p === "." || p.includes("/"));
  return unsafe ? null : parts;
}

/**
 * walk down the path; only the last segment may be a file
 * @param {FileSystemDirectoryHandle} root
 * @param {string[]} parts
 * @param {boolean} urlEndsWithSlash
 * @returns {Promise<
 *   | { type: "file", handle: FileSystemFileHandle }
 *   | { type: "directory", handle: FileSystemDirectoryHandle }
 *   | { type: "directory-needs-slash" }
 * >}
 */
async function findTarget(root, parts, urlEndsWithSlash) {
  let dir = root;
  for (let i = 0; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    if (isLast && !urlEndsWithSlash) {
      try {
        return { type: "file", handle: await dir.getFileHandle(parts[i]) };
      } catch (err) {
        if (err.name !== "TypeMismatchError") throw err;
        return { type: "directory-needs-slash" };
      }
    }
    dir = await dir.getDirectoryHandle(parts[i]);
  }
  return { type: "directory", handle: dir };
}

/** @param {URL} url */
function redirectToDirectory(url) {
  // absolute: "//host" must not become protocol-relative
  return Response.redirect(url.origin + url.pathname + "/" + url.search, 301);
}

/**
 * @param {FileSystemDirectoryHandle} dir
 * @param {string} pathname
 * @param {Request} req
 */
async function serveDirectory(dir, pathname, req) {
  let index;
  try {
    index = await dir.getFileHandle("index.html");
  } catch {
    return directoryListing(dir, pathname);
  }
  return respondWithFile(await index.getFile(), req);
}

/** @param {any} err */
function errorResponse(err) {
  if (err.name === "NotFoundError") {
    return new Response("Not found", { status: 404 });
  }
  return new Response(String(err), { status: 500 });
}

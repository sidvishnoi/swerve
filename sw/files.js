// @ts-check
import { RELOAD_JS } from "./reload-client.js";

function createPlainTextCheck() {
  /** @param {string} words separated by spaces or newlines */
  const createSet = (words) => new Set(words.split(/\s+/).filter(Boolean));

  const extensions = createSet(`
    md markdown txt log rst adoc org tex bib srt vtt diff patch
    toml yaml yml ini cfg conf env properties lock csv tsv
    ts tsx jsx mts cts py rb rs go java kt c h cc cpp hpp cs swift php pl lua sh bash zsh fish bat ps1 sql
    vue svelte astro scss sass less styl graphql gql proto
    tf hcl nix cmake mk make gradle
    gitignore gitattributes gitmodules npmrc nvmrc editorconfig prettierrc eslintrc babelrc dockerignore
  `);
  const fileNames = createSet(`
    readme license licence copying authors changelog codeowners
    makefile dockerfile procfile gemfile rakefile justfile brewfile
  `);

  /** @param {string} lowerCaseName name e.g. "app.ts" or ".gitignore" */
  return (lowerCaseName) => {
    const dot = lowerCaseName.lastIndexOf(".");
    const extension = dot === -1 ? "" : lowerCaseName.slice(dot + 1);
    return extensions.has(extension) || fileNames.has(lowerCaseName);
  };
}
const isPlainText = createPlainTextCheck();

/** @param {File} file */
function contentTypeOf(file) {
  if (isPlainText(file.name.toLowerCase())) {
    return "text/plain; charset=utf-8";
  }
  return file.type || "application/octet-stream";
}

/**
 * @param {File} file
 * @param {Request} req
 */
export async function respondWithFile(file, req) {
  const headers = { "Content-Type": contentTypeOf(file) };

  const range = parseRange(req.headers.get("Range"), file.size);
  if (range === "unsatisfiable") {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${file.size}` },
    });
  } else if (range) {
    return partialResponse(file, req, headers, range);
  }

  const isHtml = headers["Content-Type"].startsWith("text/html");
  if (isHtml && req.method === "GET") {
    return htmlWithReloadScript(file, headers);
  }
  return fullResponse(file, req, headers);
}

/**
 * @param {string | null} header e.g. "bytes=0-99", "bytes=500-", "bytes=-100"
 * @param {number} size
 * @returns {{ start: number, end: number } | "unsatisfiable" | null} null = no usable range asked
 */
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;

  const [, from, to] = match;
  const start = from ? Number(from) : size - Number(to);
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (start > end || start >= size) return "unsatisfiable";
  return { start, end };
}

/**
 * @param {File} file
 * @param {Request} req
 * @param {Record<string, string>} headers
 * @param {{ start: number, end: number }} range
 */
function partialResponse(file, req, headers, { start, end }) {
  const body = req.method === "HEAD" ? null : file.slice(start, end + 1);
  return new Response(body, {
    status: 206,
    headers: {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${file.size}`,
      "Accept-Ranges": "bytes",
    },
  });
}

/**
 * @param {File} file
 * @param {Record<string, string>} headers
 */
async function htmlWithReloadScript(file, headers) {
  const page = (await file.text()) + `<script>${RELOAD_JS}</script>`;
  return new Response(page, { headers });
}

/**
 * @param {File} file
 * @param {Request} req
 * @param {Record<string, string>} headers
 */
function fullResponse(file, req, headers) {
  const body = req.method === "HEAD" ? null : file;
  return new Response(body, {
    headers: { ...headers, "Accept-Ranges": "bytes" },
  });
}

/**
 * @param {FileSystemDirectoryHandle} dir
 * @param {string} path
 */
export async function directoryListing(dir, path) {
  const entryNames = [];
  for await (const [name, handle] of dir.entries()) {
    entryNames.push(handle.kind === "directory" ? name + "/" : name);
  }
  const page = listingHtml(path, entryNames.sort());
  return new Response(page, { headers: { "Content-Type": "text/html" } });
}

/**
 * @param {string} path
 * @param {string[]} names
 */
function listingHtml(path, names) {
  const html = String.raw; // for syntax highlighting in editor

  const items = names.map((name) => {
    const href = encodeURIComponent(name).replace(/%2F$/, "/");
    return html`<li><a href="${escapeHtml(href)}">${escapeHtml(name)}</a></li>`;
  });
  const parentLink = path !== "/" ? '<li><a href="../">../</a></li>' : "";
  return html`<!doctype html><meta charset="utf-8" />
    <title>Index of ${escapeHtml(path)}</title>
    <h1>Index of ${escapeHtml(path)}</h1>
    <ul>
      ${parentLink}${items.join("")}
    </ul>`;
}

/** @param {string} text */
const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

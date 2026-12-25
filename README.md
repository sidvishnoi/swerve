# swerve

Serve a local folder as a website in your browser.

Open the page, pick a folder, and a service worker serves it from the same origin, like `python -m http.server` would on localhost.

It works in Chromium-based browsers only for now, as it needs the [File System Access API](https://caniuse.com/native-filesystem-api).

## How it works

1. The page registers `sw.js` as a service worker and asks for a folder with `showDirectoryPicker()`.
2. The folder's `FileSystemDirectoryHandle` is stored in IndexedDB, so the worker can read it.
3. The worker intercepts every `fetch` on its origin.
   - For a path in the folder it walks the handle (`getDirectoryHandle`, `getFileHandle`), and answers with the `File` itself (or `file.slice()` for a Range request), so large files are not read into memory up front.
   - For a directory it serves `index.html` when exists, otherwise a generated listing. `/dir` redirects to `/dir/`.
   - `/~swerve/` is a special page (and the start page), `/~swerve/off` stops serving (`?exit` on a page URL does same). `/~swerve/ping` is internal, and lets open tabs check for idle, to stop serving.
4. A worker can't show a permission prompt, only check it with `queryPermission()`.
   - If access was dropped, it returns a page that sends you back to `/~swerve/` to grant it again.
5. HTML responses get a small script appended to support live reload (not HMR, but always full page reload).
   - It reads the same handle in the page and watches it with `FileSystemObserver`, reloading on change.
6. The start page is cached by the worker, so the site loads offline. Turning serving off only deletes the stored handle, and the worker and cache stay.

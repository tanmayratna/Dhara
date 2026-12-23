# Dhara web

Static site: no server code. Search runs in the browser on the same laws.db as the Android app.

- `data/laws.bin` — laws.db, gzipped and AES-256-GCM encrypted by `../tools/web_pack.mjs`
  (the key is masked in `js/k.js`; it must ship with the page, so this deters casual copying only).
- `vendor/sql-wasm.*` — sql.js 1.10.3 (SQLite in WebAssembly, MIT licence).
- `js/db.js` — port of LawDb.kt; `js/reader.js` — section layout and Compare diff; `js/app.js` — UI.
- `sw.js` + `manifest.webmanifest` — offline use and "Add to home screen" on real hosting.

After rebuilding laws.db:
```
node tools/web_pack.mjs LegalApp/app/src/main/assets/laws.db web
```
then bump `CACHE` in `sw.js`, and upload the `web` folder.

Try locally: `cd web && python3 -m http.server 8765`, then open http://localhost:8765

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

## Plain-language layer (website only)

The site's database adds two tables the Android app does not have: `simple` (explanations of
about 140 common BNS, BNSS and BSA sections) and `glossary` (legal words). They come from
`tools/simple_bns.json`, `tools/simple_bnss_bsa.json` and `tools/glossary.json`, which a lawyer
can review and edit. Rebuild:

    python3 tools/web_db.py LegalApp/app/src/main/assets/laws.db build/laws_web.db
    node tools/web_pack.mjs build/laws_web.db web

## Motor Vehicles Act mode (website only)

The side panel (phone) and the header switch (desktop) change the site between criminal law and the
Motor Vehicles Act, 1988. MV sections go into the same `sections` table with code `MVA`, plus
`mv_fines`, `mv_states` and `mv_state_amend`. Sources:

- `pdfs/MVA_1988_Act59_A1988-59.pdf`: India Code, as on 15 August 2026 (split by `tools/extract_mv.py`)
- `tools/mv_fines.json`: central fine per offence, read from that text (edit by hand)
- `tools/mv_states.py` → `tools/mv_states.json`: each state/UT; "verified" only with an official
  source that was opened and read, otherwise "unverified" and the central amounts are shown

Full rebuild:

    python3 -I tools/extract_mv.py pdfs/MVA_1988_Act59_A1988-59.pdf MVA "Motor Vehicles Act, 1988" build/mva_sections.json
    python3 tools/mv_states.py
    python3 tools/web_db.py LegalApp/app/src/main/assets/laws.db build/laws_web.db
    python3 tools/web_mv.py build/mva_sections.json build/laws_web.db
    node tools/web_pack.mjs build/laws_web.db web

# TangibleQR

Printed cards that remember a meeting. The generator turns a meeting (date, time, the people and their voices) into a
pattern printed on each person's card; punched holes show whose cards are stacked together. A phone camera reads a card,
or a stack of cards, and brings the meeting back.

Live site: https://soomsoomsoom.github.io/tangibleqr/

| Folder | What it is |
| --- | --- |
| `generator/` | **Generator 2.0**: event and personal ID cards. 48 × 58.5 mm machine cards (384 dots at 8 dots/mm), header bar, punched holes at the glyph balls, alignment holes, meeting bundle export. Adds corner marks (a dot in each corner, a ring at the top-left) so a phone can find the card and which way up it is. |
| `scanner/` | The card reader on its own: camera or photo in, meeting and who is present out. |
| `app/` | *Museum of encounters*: the phone app. Its Scan tab uses the same reader and keeps the people you meet. |
| `data/archive.json` | Patterns the scanner and app know. A card is recognized only if its pattern is here (or saved in the same browser, or imported). |
| `tools/` | Build script, page templates, and `check_bundle.py` for meeting bundles. |

## Making cards that scan

1. Open the generator and make the meeting (or open a sample under **Archive**).
2. Choose **Save to archive**, then **Archive → Export archive JSON**.
3. Add the entries to `data/archive.json` so every phone knows them. Without this a phone can see the card but can't
   match it: what the generator saves stays in that browser.
4. **Export → Meeting bundle** and check it before printing:

   ```bash
   python3 tools/check_bundle.py meeting_YYYYMMDD_HHMM.zip
   ```

`data/archive.json` already holds the generator's default meeting (2026-11-08 12:12: Yanwen, Eva, Migos, Soomin,
Hollie), with and without corner marks, three more sample meetings, and personal cards for the five.

## Scanning

Open `scanner/` (or the app's Scan tab) over https, allow the camera, and hold the whole card in view, ideally on a dark
surface. A light surface still finds the meeting, but can't tell who is present (an open hole looks like a white card).

## Building

The scanner and app carry a copy of the generator's drawing code, so they draw patterns exactly as printed. After
changing `generator/index.html`, `tools/scanner.template.html` or `tools/app.template.html`:

```bash
node tools/build.js
```

This writes `scanner/index.html` and `app/index.html`. Edit the templates, not those two files.

## Licence

MIT, see [LICENSE](LICENSE). The generator bundles JSZip 3.10.1 (MIT or GPLv3, used here under MIT) with its own
notice kept in `generator/index.html`.

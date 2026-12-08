# TangibleQR

Printed cards that remember a meeting. The generator turns a meeting (date, time, the people and their voices) into a
pattern printed on each person's card; punched holes show whose cards are stacked together. A phone camera reads a card,
or a stack of cards, and brings the meeting back.

Live site: https://soomsoomsoom.github.io/tangibleqr/

| Folder | What it is |
| --- | --- |
| `generator/` | **Generator 2.0** (machine profile 2026-12-05a): event and personal ID cards. 48 × 58.5 mm machine cards (384 dots at 8 dots/mm), header bar, 2.0 mm holes punched at the glyph balls by one head (centre nodes are not punched), alignment holes, each meeting's ink centred on the print strip, a print offset for paper that sits off-centre, meeting bundle export. Adds corner marks (a dot in each corner, a ring at the top-left) so a phone can find the card and which way up it is. |
| `scanner/` | The card reader on its own: camera or photo in, meeting and who is present out. |
| `app/` | *Museum of encounters*: the phone app. Its Scan tab uses the same reader and keeps the people you meet. |
| `data/archive.enc.json` | Patterns the scanner and app know, **encrypted**. A card is recognized only if its pattern is here (or saved in the same browser, or imported). |
| `tools/` | Build script, page templates, `archive-crypt.js` for the encrypted archive, and `check_bundle.py` for meeting bundles. |

## Making cards that scan

1. Open the generator and make the meeting (or open a sample under **Archive**).
2. Export the card (PNG, SVG or a meeting bundle). Exporting saves the meeting in this browser and adds it to the site,
   so any phone can scan the card a minute or two later, once GitHub Pages republishes. Each computer that generates
   cards needs a GitHub token once (**Archive → Send to the site**): a fine-grained token for this repository only, with
   Contents read and write. It stays in that browser.
3. **Export → Meeting bundle** and check it before printing:

   ```bash
   python3 tools/check_bundle.py meeting_YYYYMMDD_HHMM.zip
   ```

## Cards open their own meeting

`data/archive.cards.json` holds each meeting sealed on its own under its card's seats (which grid cells hold an ID). The
seats give both a lookup id and the key, so the file is only ciphertext by id, and only someone holding the card can name
the id and open what comes back. Recordings sit beside it in `data/audio/`, each encrypted with its own key. The
scanner and the app need no code: they read a card's seats and open that one meeting. There are only tens of thousands
of seatings, so this keeps meetings out of casual view; it is not strong secrecy.

The generator commits to this file when a card is exported (the commit message says nothing about the meeting).
`tools/archive-crypt.js encrypt` adds to it as well, keeping what the generator added.

## The site's archive is encrypted

Archive entries hold names, registration numbers and who met whom, so the site keeps them only as
`data/archive.enc.json` (AES-GCM, key derived from an event code with PBKDF2). The first time someone opens the scanner,
the app's Scan tab or the generator's Archive on a device, they enter the event code; the browser remembers it. The code
is shared with the team privately and is never in the repository. Decryption needs https (GitHub Pages is).

To add or change entries (keep the plain file out of the repository; `.gitignore` covers `archive.json`):

```bash
TQR_EVENT_CODE=<code> node tools/archive-crypt.js decrypt > archive.json
# add the generator's exported entries to archive.json, then:
TQR_EVENT_CODE=<code> node tools/archive-crypt.js encrypt archive.json
```

### Recordings

When cards are stacked, the scanner and the app play the recordings of the people in the stack only, in speaking order;
everyone's, only when everyone is there. Each recording is its own encrypted file in `data/audio/`, with a random key kept
inside the encrypted archive, so it can't be played without the event code, and a phone downloads it only when its owner
is in the stack.

- In the generator, **Upload audio** shapes the person's voice from the recording and keeps it for playback;
  **Playback only** keeps a recording without changing the pattern (for cards already printed). With a GitHub token set, exporting
  the card sends its recordings to the site, encrypted. **Archive → Export archive JSON** includes them too.
- For a meeting already in the site's archive: `node tools/archive-crypt.js attach archive.json "2026-11-08 12:12" 125 voice.m4a`
  then encrypt again.

Ask for consent before recording anyone, and remove a recording when asked: delete it from `archive.json`, encrypt
again, and delete its file `data/audio/<rec.id>.bin`.

It currently holds the generator's default meeting (2026-11-08 12:12, five people) with and without corner marks,
three more sample meetings and five personal cards, each meeting twice: as printed with 1.5 mm holes (profile
2026-11-24b) and with 2.0 mm holes (2026-12-05a). Every entry keeps the machine profile it was made with, so cards printed
with either profile still read.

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
notice kept in `generator/index.html`. The fonts (Instrument Sans, JetBrains Mono, Unbounded, Syne, Inter, IBM Plex Mono)
are served from `fonts/` rather than a font service, so no third party sees visitors; they are under the SIL Open Font
License 1.1, with each licence in `fonts/`.

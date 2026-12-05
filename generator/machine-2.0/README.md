# Generator 2.0, machine profile 2026-12-05a

A copy of the live Generator 2.0 (claude.ai artifact, version of 2026-12-05) for the print-and-punch machine.
It sits next to `generator/` and does not replace it: `tools/build.js` still reads `generator/index.html`.

What is new compared with `generator/index.html` (profile 2026-11-24b):

- **2.0 mm holes, one punch head.** White margin 0.05 mm, no centre-hole reserve, the centre node is never punched,
  head-2 settings removed. Profiles saved with the old defaults (hole 1.2 or 1.5 mm, margin 0.5 mm) move to the new values when loaded.
- **Centring.** Each meeting's black ink is centred on the 48 mm print strip; the hole lists move with it.
- **Print offset** (Settings → Machine): moves every printer PNG and hole list sideways for 55–56 mm paper that sits off-centre.
- **Black test-card marks**: hole marks now print black (red did not show on the thermal printer).

Every export works: meeting bundle (printer PNG + `.holes.json` per seat; passes `tools/check_bundle.py`), test cards,
Save SVG / PNG.

Not included: the four corner marks for scanning, and the other changes made in `generator/` since 2026-11-24
(browser-only archive, encrypted site archive, audio upload and playback, self-hosted fonts, 384 px PNG default).
Those still need to be merged into one generator.

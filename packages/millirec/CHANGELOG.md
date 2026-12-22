# Changelog

## 0.3.0

- **char-cnn reads pen strokes much better.** Every option is retrained on pen strokes (UJI Pen
  Characters) as well as scanned handwriting. Read right, of strangers' pen strokes: `lowercase` 84.4 →
  94.4%, `accurate` 94.3 → 96.2%, `digits` 97.8 → 99.0%, `all` 69.5 → 78.5%; the small options gain the
  most. Same file sizes. On scanned handwriting most options are within half
  a point of before; `lowercase-small` is 0.8 points lower, `all` 1.2, `all-fast` 1.7 and `all-small` 2.6.
  The accuracy tables now give both.
- **`personalize()` learns more from each drawing.** A drawing that looks like one of the writer's own
  samples now leans toward that character, and the default `prior` is 0.1 (it was 1). With one sample of
  each character, on people the network never saw: `lowercase` 95.0 → 96.7% (95.8% with the old
  `personalize()`), `all` 77.9 → 83.3% (80.3%). A few samples of the common characters and none of the
  others is fine: the others are read about as before, but for same-shaped ones in `all` (o, O and 0). A
  refit takes as long as before.
- **The pad can be taken down, stepped back and erased.** `attachPad()` and `attach()` return four more
  methods: `destroy()`, `undoStroke()`, `setErasing()` and `isErasing()`.
- **The pad no longer reports a reading of ink that is gone.** Clearing the pad (or drawing on) while a
  character was being read used to be followed by that old reading. A recognizer that fails now fires
  `millirec:error` instead of an unhandled rejection.
- **char-cnn loads in fewer round trips.** The kernel, its wasm and every model file are fetched at
  once instead of one after another, and the wasm once instead of once per network.
- **overlap**: `millirec-overlap:select` gives the word as the box spells it (it was always in capitals,
  even from a lowercase box), and the suggestions no longer touch the buttons under them.
- **teach()**: two `teach(…, { add: true })` calls at once both count (the later one used to win).
- **`millirec/code`: handwritten codes with no server.** A box where a visitor writes (or types) a
  6-character code from a 29-character alphabet the recognizer cannot confuse, and is sent to *your*
  address for it (`data-url="…/{code}"`), optionally after asking your server whether the code exists
  (`data-check`), or from a fixed list (`data-codes`). `generateCode()`, `isCode()` and
  `normalizeCode()` are for the server that hands codes out; they run in Node. A pasted code may hold
  spaces or dashes, and Enter asks again after a lookup that failed. Script tag:
  `dist/code/millirec-code.min.js`. This replaces the self-hosted codes server, which is gone, rooms
  and all.

## 0.2.0

- **`createRecognizer()`: say what to read, not which engine.** `import { createRecognizer } from
  'millirec'`, then `createRecognizer('digits')`, `createRecognizer({ alphabet: 'lowercase', priority:
  'small' })` or `createRecognizer({ examples: { yes: [...], no: [...] } })`. It picks char-cnn for
  digits, capitals, lowercase and all (read from strangers), and char-lite for punctuation and for
  your own symbols, and imports only the engine it picks. `chooseEngine()` says what it would load
  without loading it. The README opens with a guide to which engine suits what.
- **The two engines share their surface.** char-lite gains `recognize(strokes, { only })` (answer
  among some classes, as char-cnn has), `teach()` / `forget()` (read symbols of your own alone, the
  same call as char-cnn's), and `classes` and `engine`; char-cnn gains `engine`. A set with fewer
  than three classes now returns each reading once instead of padding with repeats.
- **The pad on its own: `millirec/pad`.** `attachPad(el, recognizer, options)` drives any
  recognizer with `recognize(strokes)`, the pad-less cores included; the new `recognizeOptions`
  option (also on `attach()`) passes e.g. `{ only: '0123456789' }` to every reading.
- **The pad and overlap keep a stroke begun before the last one's pen-up arrived.** A pointer coming
  down with the same id as the open stroke (the mouse always has one id; a quick next stroke) used to
  throw the open stroke away; it is committed now. A lost pointer capture ends the stroke instead of
  leaving it open until the next pen-down, and while drawing only the new segment is painted (a full
  repaint per move is what made iPadOS drop the next stroke on the project's writing page). overlap
  also reads its box's position once per stroke instead of once per sample, and its colours once.
- **`millirec/char-lite/core`**: char-lite without the pad (5 KB gzipped instead of 8), as
  `millirec/char-cnn/core` is for char-cnn.
- **char-cnn is 2–5× faster.** Strokes are drawn in software instead of on a
  `<canvas>` and read back (about 0.05 ms per character in Chrome), the plain-JS
  network reuses its buffers (the `-small` options: 0.14 ms instead of 0.75 ms), and the WebAssembly
  kernel is 2.3× faster. A single tap is now ink (the dot of an `i`, a full stop).
- **char-cnn reads a little better**: every model's last layer was refitted on its shipped, quantised
  weights (chosen on held-out training data, never the test set). On strangers' EMNIST drawings:
  capitals 98.5 / 97.9 / 96.8%, digits 99.6 / 99.5 / 99.1%, lowercase 93.8 / 91.9 / 90.4%, all
  77.2 / 74.0 / 71.5% (accurate / fast / small).
- **The `-small` options ship their 4-bit model file** (3.8 KB instead of 7.0 KB), so each stays
  under 11 KB gzipped with its runtime.
- `'millirec'` still exports `MillirecCharLite`, `loadSet` and `SETS`, so 0.1 imports work
  unchanged.

## 0.1.3

- **char-cnn: nine new options.** Digits and lowercase letters now come as `accurate` (the existing
  `digits`, `lowercase`), `-fast` and `-small`, like the capitals; and `all`, `all-fast`, `all-small`
  read digits, capitals and lowercase letters in one recognizer (62 classes). On strangers' EMNIST
  drawings: digits 99.6 / 99.4 / 99.1%, lowercase 93.7 / 91.3 / 89.7%, all 76.3 / 72.6 / 70.0%
  (96.2 / 94.2 / 93.4% the likeliest of its own kind — digit, capital or lowercase; characters drawn
  alike across kinds, c/C, o/O/0, l/I/1, make the exact one a toss-up).
- **overlap: input the OS cancels or loses no longer misbehaves.** A touch the OS takes back before
  it moves (a palm, a scroll gesture) used to become a dot and add a letter; it is dropped. A pointer
  whose `pointerup` never arrived used to lock the box against touch and mouse until a pen came; the
  next pointer now finishes that stroke and draws (a palm beside a drawing pen is still ignored), and
  a lost pointer capture ends the stroke.
- **overlap: `assetBase` without its trailing slash works**, as the README says (`/x/overlap`
  used to fetch `/x/overlaptraining.capitals.json`).
- **overlap: a missing or unservable wasm names the file** (`…/millirec.wasm`) instead of
  emscripten's bare "Aborted(both async and sync fetching of the wasm failed)".
- **overlap: `scan()` no longer leaves an unhandled rejection** for a widget that cannot boot; the
  widget still shows the error and emits `error`.
- **char-lite: the result cache keys on stroke boundaries and full-precision coordinates.** The same
  points split into two strokes (which resample differently) and 0–1 drawings that differ slightly
  could share a key and return each other's reading.
- **char-lite: `rawScores(undefined)` returns `null`** like `recognize(undefined)` (it threw).
- **char-cnn: points that are not finite numbers read as `null`** (they returned a letter), and
  `embedding()` of no strokes throws a `TypeError` (it returned a blank image's embedding).
- Types: `millirec/char-cnn` re-exports `Point`, `Stroke`, `Strokes` and `Reading`.
- README: which data each CNN option was trained on; overlap's wasm is 13 KB gzipped.
- `npm pack --json` output is valid JSON (the build's summary goes to stderr).

## 0.1.2

- **char-cnn reads digits and lowercase letters**: two new options, `create('digits')` (99.6% of
  strangers' digits) and `create('lowercase')` (93.7%), the same pair of networks as `accurate`,
  trained on EMNIST plus this project's own writer.
- **`teach()`: symbols of your own with no training.** `rec.teach({ star: [d1, d2, d3], … })` keeps
  each drawing as what the network makes of it and reads new drawings by the nearest example;
  `forget()` undoes it, `create({ examples })` does it at creation. Three examples per class read
  96% of one writer's digits with the capitals-only network.
- **`fast` and `small` now run their own first network.** 0.1.0 and 0.1.1 shipped one `tiny.bin`
  for all three capital-letter options, so `fast` and `small` ran `accurate`'s first network instead
  of the ones they were measured with. Each option's model files now live in
  `dist/char-cnn/options/<name>/` (the option's JSON names them there; the shared wasm kernel stays
  beside the runtime). If you copied `dist/char-cnn/` into your site, copy it again.
- **char-lite and overlap: a new assignment solver, about a quarter faster.** The matcher's
  assignment step is now millirec's own (`cpp/assign.cpp` in the repository), written for this
  problem: it stops as soon as a template provably cannot matter, and it starts from prices that
  account for the points either side may drop. One recognition against 215 templates went from
  0.66 ms to 0.49 ms; the wasm is 27.8 KB (was 29.9). Readings can differ from 0.1.1 in close
  calls — on one writer's held-out drawings top-1 is unchanged for capitals and digits and two
  better of 381 for lowercase. Input the matcher cannot use (thousands of points, NaN
  coordinates) no longer traps.
- **A `recognize()` that timed out no longer poisons its strokes.** When char-lite's worker did
  not answer within 4 s the call resolved `null`, but the request stayed marked as in flight, so
  every later `recognize()` of the same strokes waited 4 s and resolved `null` again without the
  worker being asked. The request is forgotten once nobody is waiting on it (`rawScores()` too).
- A worker that fails after it has booted releases every waiting call with `null` at once; a
  worker that fails to boot is terminated and its blob URL revoked when `create()` rejects.
- README: a complete one-file page to start from (ES module from a CDN) and a complete script-tag
  page; which CDNs work (jsDelivr, unpkg — not esm.sh); pin the full version; how to load the
  overlap widget through a bundler; TypeScript notes; where to report bugs.
- package.json: `repository` (github.com/triplelog/millirec), `bugs` points at its issues.
- The source is public at github.com/triplelog/millirec, with the CNN trainer, one writer's
  handwriting and a walk-through for training a recognizer for your own symbols (not part of the
  npm download).

## 0.1.1

- **Bundlers**: the package found its own folder with `new URL('./', import.meta.url)`, which Vite
  and webpack 5 rewrite into a reference to the module FILE, so `loadSet()` fetched
  `…/index.js/sets/digits.json`. The folder is now sliced from `import.meta.url`. With a bundler,
  copy `dist/char-lite/` / `dist/char-cnn/` to your site and pass `assetBase` (README "Serving the
  files", with Vite and webpack recipes; the old `optimizeDeps` advice did not work in 0.1.0; with this fix `optimizeDeps: { exclude: ['millirec'] }` works in Vite dev only, and builds still need the copy).
- **Clear errors when the files are not served**: `loadSet`, `loadOption`, the CNN model/kernel
  loader and char-lite's worker/wasm boot now say which URL failed, what came back (a 404, an HTML
  page from an SPA fallback, unparseable JSON) and what to do, instead of failing in `JSON.parse` or
  the matcher.
- `"sideEffects"` lists the script-tag files (`dist/**/*.min.js`, `sets/*.js`, `options/*.js`) so a
  bundler keeps `import 'millirec/overlap/millirec-overlap.min.js'`.
- `destroy()`: char-lite resolves pending and later `recognize()`/`rawScores()` with `null`;
  char-cnn's `personalize()` returns `null`, `embedding()` throws `millirec: recognizer destroyed`,
  `depersonalize()` is a no-op (they used to read past an empty stage list).
- char-cnn runs in a Web Worker (draws on `OffscreenCanvas`); webpack no longer tries to bundle the
  kernel's dynamic import (`webpackIgnore`).
- Node / SSR: `create()` outside a browser throws a message saying so; `loadSet`/`loadOption` in
  Node say to import the JSON instead.
- `MillirecCharCnn.create('fast')` = `create({ option: 'fast' })`.
- char-lite's result cache is an LRU of 256 (it grew without bound).
- Types: `Training.version` is `number` (and `mode` a string) so an imported set JSON type-checks;
  `millirec:result` / `millirec:clear` are typed on `HTMLElementEventMap`; declarations for the
  overlap widget's global (`import type {} from 'millirec/overlap'`); `typesVersions` for
  `moduleResolution: node10`.
- package.json: `bugs`, `engines` (node ≥ 18, for tooling that imports the JSON).
- README: browser-only note, `destroy()`, the pad's options and events, overlap gzip sizes,
  stable paths.

## 0.1.0

First release.

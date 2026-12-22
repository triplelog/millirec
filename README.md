# millirec

Small, fast handwriting recognition in the browser. Draw a character, get the
three likeliest readings back. Runs entirely on the device — no server, no
upload of anyone's ink.

**[millirec.com](https://millirec.com)** has a pad to try it on and the measurements ·
source and issues: **[github.com/triplelog/millirec](https://github.com/triplelog/millirec)**

## Try it: one file, no build

Save this as `index.html`, serve the folder (`npx serve`, `python3 -m http.server` — a page opened
straight from disk cannot load the model files) and draw a digit:

```html
<!doctype html>
<meta charset="utf-8">
<div id="pad" style="width: 240px; height: 240px; border: 1px solid #999"></div>
<p id="out">draw a digit</p>
<script type="module">
  import { createRecognizer } from 'https://cdn.jsdelivr.net/npm/millirec@0.3.0/dist/index.js'

  const rec = await createRecognizer('digits')
  rec.attach(document.querySelector('#pad'))
  document.querySelector('#pad').addEventListener('millirec:result', (e) => {
    const r = e.detail.results || []          // best first; empty when the pad was cleared
    document.querySelector('#out').textContent = r.length
      ? r.map((x) => `${x.char} ${Math.round(x.prob * 100)}%`).join('   ')
      : 'draw a digit'
  })
</script>
```

Write another digit after a two-second pause and the pad starts over; scribble over the ink to
clear it.

## Which recognizer?

millirec has two engines, and `createRecognizer()` picks between them for you:

- **char-cnn** — small neural networks trained on scanned handwriting from hundreds of writers
  (EMNIST) and pen strokes from 60 more (UJI Pen Characters). It reads **strangers' handwriting** of
  digits, capital letters and lowercase letters, does not care in which order or direction the strokes
  were drawn, and costs the same however many classes it reads. Its alphabets are fixed when it is trained; `teach()` reads symbols of your own instead.
- **char-lite** — a point-cloud matcher that compares a drawing with stored example drawings. It
  reads **anything you have examples of** — punctuation, emoji, made-up symbols, a digit set with a
  ★ added — and a new symbol is a data edit, not a training run. Its shipped sets are one writer's
  drawings, and it uses stroke order and direction, so it reads best the hand its examples came
  from: the person who drew them, or a writer who draws the way they do.

| you want to read | createRecognizer picks | why |
|---|---|---|
| digits, capitals or lowercase letters, from anyone | char-cnn | trained on hundreds of writers: with a pen, 99.0% of strangers' digits, 96.2% of capitals, 94.4% of lowercase letters |
| digits, capitals and lowercase in one box | char-cnn (`all`) | 78% exact, 96% the right character of its kind (`c`/`C`, `o`/`O`/`0` and `l`/`I`/`1` are drawn alike); restrict the box with `only` when you know what it takes |
| punctuation | char-lite | there is no CNN for it |
| your own symbols, or an alphabet plus a few of your own | char-lite | it can add any class to a set, from a few drawings each |
| the smallest download | char-cnn, `priority: 'small'` | 10 KB gzipped, against 27 KB plus the set for char-lite |
| the fastest reading | char-cnn, `priority: 'fast'` | 0.04–0.06 ms per character; char-lite 0.2–1.1 ms, growing with its set |

How the numbers were measured: char-cnn on pen strokes from 20 people its networks were not trained on;
char-lite by cross-validation on the one writer who drew its sets (99–100% on digits, capitals and
lowercase, 92% on punctuation and on all 68 classes together). **char-lite has not been measured on
other people's handwriting**, so treat its numbers as what one person's own hand reads. Words written
letter over letter in one box are a third piece, overlap, built on char-lite (below).

## What is in it

| import | what | gzip |
|---|---|---|
| `millirec` | `createRecognizer()` and `chooseEngine()`; loads the engine it picks on demand. Also exports char-lite's `MillirecCharLite` and `loadSet`, as 0.1 did, and `attachPad` | 1 KB + the engine (without a bundler, + char-lite's 8 KB module for those re-exports) |
| `millirec/char-cnn` | the CNN recognizer with a drawing pad, 12 shipped options | 10–51 KB with its models |
| `millirec/char-cnn/core` | the same without the pad | |
| `millirec/char-lite` | the matcher with a drawing pad, 5 shipped training sets | 27 KB + the set (digits 4 KB, all 27 KB) |
| `millirec/char-lite/core` | the same without the pad | |
| `millirec/pad` | `attachPad(el, recognizer)`: the drawing pad for any recognizer, your own included | 3 KB |
| `millirec/code` | a box for [short handwritten codes](#handwritten-codes) that opens your page for each one, and the helpers to hand codes out | 3 KB + the handwriting input |
| `millirec/overlap` | whole words written letter over letter in one box (script tag) | 33 KB + training + word list |

Start with `createRecognizer()`. Import an engine directly when you want to fix the choice in your
code, configure it fully, or ship less: a page that captures strokes itself and imports
`millirec/char-cnn/core` loads neither the pad nor the other engine.

## Install

```sh
npm install millirec
```

The package is ES modules only (use `import`, not `require`), or the script-tag builds below.

**Where it runs.** Recognition needs a browser: char-lite runs its matcher in a Web Worker, and
char-cnn runs on a page or inside a Web Worker (it draws strokes in software now, not on a canvas,
but its `create()` still expects a browser or worker, and its wasm kernel is a web build). Importing
the package is safe during server-side rendering; call `create()` on the client. In Node, `create()`
throws a message saying so; the training sets and options can be imported as JSON
(`import digits from 'millirec/char-lite/sets/digits.json' with { type: 'json' }`) for tooling.

**TypeScript**: declarations are included. Importing a set or option as JSON needs
`resolveJsonModule` (and `esModuleInterop` under `moduleResolution: node10`).

## createRecognizer

```js
import { createRecognizer, chooseEngine } from 'millirec'

const rec = await createRecognizer('lowercase')                                  // a string is the alphabet
const rec = await createRecognizer({ alphabet: 'capitals', priority: 'small' })
const rec = await createRecognizer({ alphabet: 'digits', examples: { '★': [s1, s2, s3] } })   // digits and a star
const rec = await createRecognizer({ examples: { yes: [y1, y2, y3], no: [n1, n2, n3] } })     // only your symbols

chooseEngine({ alphabet: 'capitals', priority: 'small' })   // { engine: 'char-cnn', option: 'small', teach: false }, loads nothing
```

| option | | |
|---|---|---|
| `alphabet` | `'digits'`, `'capitals'`, `'lowercase'`, `'all'`, `'punctuation'` | required unless `examples` are given |
| `priority` | `'accurate'` (default), `'fast'`, `'small'` | picks among the CNN options; char-lite has one build |
| `examples` | `{ name: [drawing, …] }` | your own symbols: added to `alphabet`, or read alone without one |
| `engine` | `'auto'` (default), `'cnn'`, `'lite'` | `'cnn'` with `examples` and no alphabet uses char-cnn's `teach()` |
| `assetBase` | default: beside the module | where you serve the package's `dist/` folder (see "Serving the files") |

`auto` takes char-cnn for `digits`, `capitals`, `lowercase` and `all`, and char-lite for
`punctuation` and whenever `examples` are given (the CNN cannot add classes to its alphabets). The
promise resolves to the engine's own recognizer, `MillirecCharCnn` or `MillirecCharLite`; `rec.engine`
says which.

## What both engines do

The two recognizers share their everyday surface, so switching engines is a one-line change:

```js
await rec.recognize(strokes)                    // [{ char, prob }, …] best first, up to three; null for no ink
await rec.recognize(strokes, { only: 'AEIOU' }) // answer among these classes only
rec.attach(el, { recognizeOptions: { only: '0123456789' } })   // a drawing pad (below)
await rec.teach({ star: [d1, d2, d3] })         // read your own symbols instead; { add: true } keeps earlier ones
rec.forget()                                    // back to the shipped classes
rec.classes                                     // the shipped classes (teach() returns the taught names)
rec.engine                                      // 'char-cnn' or 'char-lite'
rec.destroy()                                   // let go of workers and models
```

A drawing is an array of strokes, each an array of `{ x, y }` points in any units (one stroke on its
own works too). `only` takes a string of one-character classes or an array or `Set` of names.

## The drawing pad

`rec.attach(el, options)` — or `attachPad(el, rec, options)` from `millirec/pad`, which works with
any object that has `recognize(strokes)`, a pad-less core included — mounts a canvas in `el` and
returns a `Pad`: `clear()`, `undoStroke()` (take back the last stroke), `undoClear()`,
`setErasing(true)` (the pen rubs strokes out), `isErasing()`, `getStrokes()`, `isStale()`,
`configure()`, `setInk()`, `repaint()`, `canvas`, and `destroy()`, which takes the pad off the page
and leaves the recognizer alone. Options:

| option | default | |
|---|---|---|
| `width`, `height` | 240, 240 | pad size in CSS px |
| `ink` | `'#1e293b'` | ink colour |
| `idleOverwrite` | 2 | seconds of pen-up after which the next stroke starts a new character (0 = off) |
| `scribbleClear` | true | scribbling over the character throws it away |
| `scribble` | null | overrides for the scribble detector's bars (`turns`, `retrace`, `winding`, `cover`) |
| `staleAlpha` | 0.3 | opacity of ink once the character has settled (1 keeps it solid) |
| `onStale` | — | `(stale) => void`, called on every change of the settled state |
| `recognizeOptions` | — | passed to every `recognize()` the pad makes, e.g. `{ only: '0123456789' }` |

`el` fires three events:

- `millirec:result` — after every stroke, `detail = { results, strokes }` (`results` is the top
  three `{ char, prob }`; an empty pad reports `results: []`, so a reading of ink that is gone can be
  cleared). A reading that arrives after the ink has changed is dropped: the next one is on its way;
- `millirec:clear` — the pad dropped its own ink, `detail = { reason: 'idle' | 'scribble', undo }`;
  `undo()` puts it back;
- `millirec:error` — the recognizer failed, `detail = { error, strokes }`. It is also logged to the
  console, unless you call `preventDefault()`.

All are typed on `HTMLElementEventMap`, so `el.addEventListener('millirec:result', (e) => e.detail.results)`
type-checks.

## char-lite

```js
import { MillirecCharLite, loadSet } from 'millirec/char-lite'

const training = await loadSet('digits')        // 'all' | 'capitals' | 'digits' | 'lowercase' | 'punctuation'
const rec = await MillirecCharLite.create({ training })

// a drawing pad that reports after every stroke
const pad = rec.attach(document.querySelector('#pad'))
document.querySelector('#pad').addEventListener('millirec:result', (e) => {
  console.log(e.detail.results)                  // [{ char: '7', prob: 0.91 }, ...]
})

// or your own strokes: arrays of {x, y} points
await rec.recognize([[{ x: 50, y: 10 }, /* ... */ { x: 52, y: 120 }]])

rec.destroy()                                     // when you are done with it
```

Each char-lite instance holds a Web Worker and its own copy of the wasm matcher (a second one while
something is taught), so call `destroy()` when a recognizer is no longer needed (and share one
recognizer between several pads rather than creating one per pad). After `destroy()`,
`recognize()` and `rawScores()` resolve `null`, including calls that were still waiting.

`recognize(strokes, { only })` scores every example exactly, so it is slower than a plain
`recognize()` — which gives up early on examples that cannot win: both give the same first answer,
but the runner-ups and their probabilities can differ. `millirec/char-lite/core` is the same
recognizer without the pad.

### Your own symbols, and your users' strokes

A class name is any string. `teach()` reads symbols of your own alone, from a few drawings each
(the same call as char-cnn's). To ADD drawings or classes to a shipped set — one person's sevens, a
★ beside the digits — build the training with `withSamples()`:

```js
const mine = MillirecCharLite.withSamples(training, {
  '7': [strokesOfASeven, anotherSeven],          // appended to the shipped 7s
  '★': [star1, star2, star3],                    // a brand-new class
})
const rec = await MillirecCharLite.create({ training: mine })
```

Drawings are resampled to the set's points-per-shape, so pass raw strokes.
`{ replace: true }` drops a class's shipped samples instead of appending —
worth it once you have three or four of the writer's own. Keep the raw strokes
(in localStorage, IndexedDB, your server — the library never stores anything)
and rebuild the training object when the recognizer starts. The format is
plain JSON (`version: 2`, see `Training` in the type declarations), so a
training set can also be built offline and loaded with `fetch`.

## char-cnn

```js
import { MillirecCharCnn } from 'millirec/char-cnn'

const rec = await MillirecCharCnn.create()                    // the 'accurate' option: capital letters
// or: await MillirecCharCnn.create({ option: 'digits' })      // see the table below
// (a bare name works too: create('digits'))
rec.attach(document.querySelector('#pad'))
await rec.recognize(strokes, { only: 'AEIOU' })              // restrict the answer to some letters
await rec.personalize({ A: [a1, a2, a3], R: [r1, r2] })      // lean toward this writer's hand (depersonalize() undoes it)
rec.destroy()                                                // let go of the models
```

`personalize()` takes whatever samples there are: one of each character already helps, a few of the common ones
and none of the others is fine, and there is no smallest number. Characters without samples are read much as
before, except by shape alone: in `all`, with samples of `o` and none of `O` or `0`, that shape reads as `o`. Pass
samples of those too if they matter, or `only` where a box can hold one kind of character. Each call replaces the
samples of the last one, and nothing is stored: keep the strokes yourself.

| option | reads | strangers' pen strokes read right | scanned handwriting | gzip, with the pad |
|---|---|---|---|---|
| `accurate` (default) | capitals A–Z | 96.2% | 98.4% | 43 KB |
| `fast` | capitals A–Z | 95.6% | 97.7% | 48 KB |
| `small` | capitals A–Z | 94.4% | 96.3% | 10 KB (no pad, no wasm) |
| `digits` | 0–9 | 99.0% | 99.5% | 42 KB |
| `digits-fast` | 0–9 | 98.8% | 99.4% | 47 KB |
| `digits-small` | 0–9 | 98.8% | 98.8% | 10 KB (no pad, no wasm) |
| `lowercase` | a–z | 94.4% | 93.6% | 43 KB |
| `lowercase-fast` | a–z | 92.8% | 91.9% | 48 KB |
| `lowercase-small` | a–z | 90.1% | 89.6% | 10 KB (no pad, no wasm) |
| `all` | 0–9, A–Z, a–z | 78.5% (95.7% of its own kind) | 76.0% (96.4% of its own kind) | 47 KB |
| `all-fast` | 0–9, A–Z, a–z | 75.9% (93.5% of its own kind) | 72.4% (94.7% of its own kind) | 52 KB |
| `all-small` | 0–9, A–Z, a–z | 73.2% (92.0% of its own kind) | 68.8% (93.6% of its own kind) | 11 KB (no pad, no wasm) |

**Pen strokes** were drawn on a tablet by 20 people (UJI Pen Characters: 400 digits, 1,040 of each letter
case, 2,480 of all 62), and are what a drawing pad gives the recognizer. The figure comes from the same
networks trained without those 20 people; the files here are trained on them too. **Scanned handwriting** is
EMNIST's test images, from hundreds of writers, which no network was trained on. Every
alphabet has the same three shapes: the plain name (`digits`, …) is the `accurate` pair — a small
network answers, a larger one takes the close calls; `-fast` sends fewer calls to a pruned larger
one; `-small` is the small network alone, in plain JavaScript. Most of what `lowercase` gets wrong
is `n`/`m`/`u`, `u`/`v` and `i`/`l`, which people draw alike. `all` reads digits, capitals and lowercase
letters at once, but many letters are drawn the same in both cases (`c C`, `o O 0`, `s S`, `l I 1`),
so the exact character is often a toss-up — the figure in brackets is how often the right one is the
likeliest of its own kind (an `I` among the capitals: `recognize(strokes, { only })` with that kind's
characters gets you that). When you know which alphabet a
box takes, use that alphabet's option.

`millirec/char-cnn/core` is the same recognizer without the drawing pad; it also runs inside a
Web Worker. After `destroy()`, `recognize()` and `personalize()` return `null` and `embedding()`
throws.

### Your own symbols

**No training: `teach()`.** Give the recognizer a few drawings of each symbol and it reads them —
letters of another alphabet, a rating scale, proof-reading marks, emoji:

```js
const rec = await MillirecCharCnn.create()                    // 'accurate' (or 'fast')
await rec.teach({
  star:  [star1, star2, star3],                               // each a drawing: [[{x, y}, …], …]
  heart: [heart1, heart2, heart3],
  '✓':   [tick1, tick2, tick3],
})
await rec.recognize(strokes)                                  // [{ char: 'star', prob: 0.93 }, …]
await rec.teach({ arrow: [a1, a2, a3] }, { add: true })       // one more, keeping the others
rec.forget()                                                  // back to the letters
```

Each example is kept as what the network makes of it, and a new drawing is given to the name of
its nearest example; after `teach()` the recognizer answers among the taught names only. Nothing is
trained and nothing is stored: keep the example strokes yourself (`pad.getStrokes()`) and call
`teach()` again when the page loads, or pass them as `create({ examples })`.

How well it works, measured with the shipped `accurate` network — which was trained on capital
letters only — on one writer's drawings of things it has never seen, tested on that writer's other
drawings:

| examples of each | digits (10) | lowercase (26) | six punctuation marks |
|---|---|---|---|
| 1 | 90% | 84% | 83% |
| 3 | 98% | 94% | 87% |
| 5 | 99% | 97% | 88% |

Three is a good start and five is better; draw the variants people really use. Symbols that
differ only in size or position (`.` and `,`, `o` and `O`) cannot be told apart: every drawing is
scaled to fill the picture before it is read.

**With training.** `create()` also takes any model in the same format:
`MillirecCharCnn.create({ classes, stages, assetBase })`, where `classes` is a string of single
characters or a list of names. Training one from your own drawings — a dozen per symbol, a few
seconds — is a four-command walk-through in the repository:
[train your own recognizer](https://github.com/triplelog/millirec/blob/main/packages/millirec/train/README.md).
That is the route to the last few percent, the smallest download, and a recognizer for many writers.

## overlap: words written in one box

Letters written one on top of another in a single box, read against a word list. Script tag only
for now:

```html
<script src="/millirec/overlap/millirec-overlap.min.js"></script>
<div id="box"></div>
<script>
  MillirecOverlap.create(document.getElementById('box'), { set: 'capitals', words: ['HELLO', 'WORLD'] })
</script>
```

Copy `dist/overlap/` to your site (or load it from a CDN); the script finds its wasm, training and
default word list beside itself. `set` is `capitals`, `lowercase`, `digits`, `punctuation` or `all`.
TypeScript declarations for the `MillirecOverlap` global and its `millirec-overlap:*` events come
with `import type {} from 'millirec/overlap'`. That path is **types only**: the widget itself is
the script tag, and a plain `import 'millirec/overlap'` fails with "path not exported". To pull the
script through a bundler instead, import the file —
`import 'millirec/overlap/millirec-overlap.min.js'` — and pass `assetBase` to `create()`, since a
bundled script can no longer find the files beside it.

## Handwritten codes

Short codes a visitor writes by hand — on a phone, a tablet — to open a page: a shared puzzle, a
game room, a document. A code is 6 characters from 29 that the recognizer cannot confuse with each
other (no `O`/`0`, no `l`/`1`/`I`, no case twins):

```
A C D F H J K L M Q R T U W X Y   a d e h r   2 3 4 5 6 7 8 9
```

There is no millirec server behind them. The box reads what the visitor writes — one character on top
of the last, in one box, or typed — and sends them to **your** address for that code; your server
decides what the code means, as it already does for the page it leads to.

```html
<div data-millirec-code data-url="https://example.com/c/{code}"></div>
<script type="module">
  import { scan } from 'millirec/code'
  scan()
</script>
```

| attribute | |
|---|---|
| `data-url` | where a code leads, with `{code}` in it (absolute, or relative to the page; http(s) only). Leave it out to handle the events yourself |
| `data-check` | an address with `{code}` in it, looked up (GET) before leaving: a 2xx answer means the code exists; anything else shows "no code …" in the box instead of sending the visitor to a missing page |
| `data-codes` | a fixed list as JSON, `{ "ACd2h9": "https://…" }` — for a site with no backend (codes on a poster). A code not in it is missing, unless `data-url` says where all other codes go |
| `data-go="0"` | stay on the page and only fire the events |
| `data-size`, `data-placeholder` | the handwriting box's size (CSS px, default 200) and the typed field's placeholder |

`el` fires `millirec-code:found` (`detail: { code, url }`) and `millirec-code:missing`
(`detail: { code }`). `mount(el, options)` does the same from JavaScript, and the script tag
`dist/code/millirec-code.min.js` mounts every `[data-millirec-code]` by itself.

**Handing codes out is your server's job**, because only it knows which codes are taken. The same
module runs in Node:

```js
import { generateCode, isCode, normalizeCode, CODE_ALPHABET } from 'millirec/code'

let code
do code = generateCode()                 // random, from the alphabet — not yet checked against yours
while (await db.codeExists(code))        // 29⁶ ≈ 595 million codes: clashes are rare, but check
```

`isCode(s)` checks a code you are handed and `normalizeCode(s)` tidies one (drops spaces and characters
outside the alphabet). The handwriting box is the [handwriting input](#overlap-words-written-in-one-box)
on the code alphabet with no word list; it loads from `dist/overlap/` beside the module (`assetBase`
says otherwise, as for the recognizers).

## Serving the files

The recognizers load a worker, a wasm file, training sets and model files at run time, by default
from the folder the module itself is in. That works as-is when the browser loads the package's
files where they are — no bundler, an import map, or a dev server that serves `node_modules`.

**With a bundler** (Vite, webpack, Rollup, esbuild, Parcel …) the JavaScript is moved into your
bundle and the other files are not emitted with it. Copy the recognizer's folder into the folder
your site serves as-is, and pass its URL as `assetBase` to every call that loads something:

With `createRecognizer()`, copy the whole `dist/` folder and pass its URL:

```js
import { createRecognizer } from 'millirec'
const rec = await createRecognizer({ alphabet: 'digits', assetBase: '/millirec/' })   // copied from node_modules/millirec/dist/
```

With an engine imported directly, copy that engine's folder and pass it:

```js
import { MillirecCharLite, loadSet } from 'millirec/char-lite'
import { MillirecCharCnn } from 'millirec/char-cnn'

const lite = '/millirec/char-lite/'               // copied from node_modules/millirec/dist/char-lite/
const training = await loadSet('digits', { assetBase: lite })
const rec = await MillirecCharLite.create({ training, assetBase: lite })

const cnn = await MillirecCharCnn.create({ option: 'fast', assetBase: '/millirec/char-cnn/' })   // dist/char-cnn/
// loadOption(name, { assetBase }) takes it too
```

Vite — copy into `public/`, which is served (and copied into the build) unchanged:

```sh
mkdir -p public/millirec
cp -R node_modules/millirec/dist/char-lite node_modules/millirec/dist/char-cnn public/millirec/
```

(that is the layout `createRecognizer({ assetBase: '/millirec/' })` expects: `char-cnn/` and
`char-lite/` side by side.)

(a `postinstall` script with those two lines keeps it in step with the installed version).
In `vite` dev alone, `optimizeDeps: { exclude: ['millirec'] }` also works without copying (the dev
server then serves the package from `node_modules`), but `vite build` does not emit the files, so a
production build still needs the copy and `assetBase`.

webpack 5 — with `copy-webpack-plugin`:

```js
// webpack.config.js
import CopyPlugin from 'copy-webpack-plugin'
export default {
  plugins: [new CopyPlugin({ patterns: [
    { from: 'node_modules/millirec/dist/char-lite', to: 'millirec/char-lite' },
    { from: 'node_modules/millirec/dist/char-cnn', to: 'millirec/char-cnn' },
  ] })],
}
```

`assetBase` may be absolute, root-relative or relative to the page, with or without the trailing
slash. If the files are not there, the error names the URL it tried and what came back (a dev
server's index.html fallback is recognised as such) instead of failing inside the matcher.

**`assetBase` (and char-cnn's `kernel`) decide which code is loaded** — the worker and kernel are
fetched from there and run. Set them in your own code; never fill them from a URL parameter, a
query string or anything a visitor can type.

### Content-Security-Policy

If your site sends a CSP, the recognizers need:

- `worker-src blob:` — char-lite boots its worker from a blob that loads `worker-stroke.js`;
- `script-src 'wasm-unsafe-eval' 'unsafe-eval'` — the matcher is WebAssembly, and its generated
  bindings (char-lite's worker, overlap) use `new Function`;
- `connect-src` for wherever the files are served from, if that is another origin.

## Script tag / CDN

No build step and no modules — a complete page:

```html
<!doctype html>
<meta charset="utf-8">
<div id="pad" style="width: 240px; height: 240px; border: 1px solid #999"></div>
<p id="out">draw a digit</p>
<script src="https://cdn.jsdelivr.net/npm/millirec@0.3.0/dist/char-lite/millirec-char-lite.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/millirec@0.3.0/dist/char-lite/sets/digits.js"></script>
<script>
  MillirecCharLite.create().then((rec) => {
    rec.attach(document.querySelector('#pad'))
    document.querySelector('#pad').addEventListener('millirec:result', (e) => {
      var r = e.detail.results || []
      document.querySelector('#out').textContent = r.length ? r.map((x) => x.char).join(' ') : 'draw a digit'
    })
  })
</script>
```

`sets/<name>.js` sets `window.MILLIREC_TRAINING`; for char-cnn load
`dist/char-cnn/options/accurate.js` and then `millirec-char-cnn.min.js`. The
script finds its worker and wasm next to itself, on any origin that sends CORS
headers.

**Which CDNs work** (tried in a browser from another origin): **jsDelivr** and **unpkg**, for the
script tags and for the ES modules (`…/dist/char-lite/index.js`, and jsDelivr's `/+esm`). **esm.sh
does not**: it serves a rewritten copy of the JavaScript without the worker and wasm files beside
it, so `create()` reports that they are not served.

**Pin the full version** (`@0.3.0`, not `@0.3`). The script, its worker and its wasm are separate
files that must come from the same release, and a CDN resolves a version range file by file.

## Stable paths

The documented entry points are the stable API: `millirec`, `millirec/char-lite`,
`millirec/char-lite/core`, `millirec/char-cnn`, `millirec/char-cnn/core`, `millirec/pad`, `millirec/code`, `millirec/char-lite/sets/<name>.json`,
`millirec/char-cnn/options/<name>.json`, `millirec/overlap/<file>` and the script-tag files in "Script tag / CDN"
above. `millirec/dist/*` exposes every built file as an escape hatch; the layout under it may change
in any release.

## Where the data comes from

- **char-lite training sets and the overlap templates**: one writer's own handwriting, drawn for
  this project.
- **char-cnn models**: small CNNs trained on scanned handwritten characters from EMNIST (derived from
  NIST Special Database 19), on pen strokes from [UJI Pen Characters (Version
  2)](https://doi.org/10.24432/C5FG8S) by F. Prat, M. Castro, D. Llorens, A. Marzal and J. Vilar
  (2008, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); redrawn as small images, with varied
  copies), and on one writer's own drawings.
- **overlap's default word list** (`words.json`): the 10,000 commonest English words by millirec's
  own count over about 1.9 billion words of English, mostly news — names and offensive words
  removed. It leans toward news vocabulary; pass your own `words` for anything specific.

Recognition runs entirely in the browser: nothing a user draws is sent anywhere by this package.

## Versions

0.x: the API may still change between minor versions. 1.0 will mark it stable. Changes are in
[CHANGELOG.md](https://github.com/triplelog/millirec/blob/main/packages/millirec/CHANGELOG.md).

## Questions and bugs

[Open an issue](https://github.com/triplelog/millirec/issues). A drawing that reads wrong is most
useful with its strokes (`pad.getStrokes()`, or `e.detail.strokes` from the result event) and the
set or option in use.

## License

MIT

---

## This repository

The source of the [`millirec`](https://www.npmjs.com/package/millirec) npm package. The package
itself is [`packages/millirec`](packages/millirec); the folders beside it are what it is built from.

| | |
|---|---|
| `packages/millirec/` | the package: `build.mjs`, the ES-module entry points (`src/`), the type declarations (`types/`), the tests |
| `packages/millirec/train/` | **[train your own recognizer](packages/millirec/train/README.md)**: drawings → a model the package loads, with one writer's handwriting to start from |
| `cnnlab/` | the CNN trainer (`caps.py`, PyTorch), the head refit (`calibrate_head.py`) and what they import |
| `cpp/` | the point-cloud matcher behind char-lite and overlap: `match.cpp` (pair costs, pruning, scoring) and `assign.cpp` (the assignment solver, with an early exit for templates that cannot matter) |
| `library/src/` | the recognizers: `char-lite.js`, `char-lite-core.js`, `char-cnn.js`, `char-cnn-core.js`, `pad.js`, `code.js`, `overlap.js` |
| `core/` | the training format, the stroke math, and the overlap engine (`core/overlap/overlap.js`) |
| `widget/` | the drawing pad (`canvas.js`) and the scribble-to-clear gesture (`scribble.js`) |
| `server/public/wordgpu/` | the CNN's forward pass in plain JavaScript |
| `packages/millirec-clean/` | **[the page cleaner](packages/millirec-clean/README.md)** (`millirec-clean` on npm): photographed handwriting → flattened page, rules removed, words segmented and normalized |
| `clean/` | the cleaner's source: TypeScript passes, and `clean/wasm/` — the C of Pass A, built to `clean/assets/hw.{mjs,wasm}` by `bash clean/wasm/build.sh` (needs Emscripten) |
| `library/templates/`, `dist/lite/` | **prebuilt files** the build copies: the matcher (WebAssembly) and its worker, the CNN kernel and model files, the training sets, the overlap templates and word list |

```sh
npm install        # esbuild (and TypeScript for the cleaner's types)
npm run build      # writes packages/millirec/dist/ and packages/millirec-clean/dist/, the files the npm packages ship
npm test           # builds, then runs both in headless Chrome (needs Google Chrome)
```

The JavaScript is built from source here, and the CNN trainer is here to make models of your own.
The matcher's WebAssembly is rebuilt with `bash scripts/build-wasm-lite.sh` (needs
[Emscripten](https://emscripten.org); set `EMSDK` to its folder), which writes
`dist/lite/millirec.{js,wasm}` — the same bytes that ship. Included as built, without their
sources: the worker that wraps the matcher, the CNN's WebAssembly kernel, and the shipped letter and
digit models (trained on EMNIST, on UJI Pen Characters and on the handwriting in `train/data/`).

The folder layout mirrors the larger private repository this is exported from, which is why a few
paths look deeper than they need to be. Work happens there and is exported here release by
release, so a pull request is best opened as an issue first.

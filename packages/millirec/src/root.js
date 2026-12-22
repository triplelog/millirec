// millirec — the package's front door: say what you want to read and how you
// want it traded off, and createRecognizer() picks the engine and loads it.
//
//   import { createRecognizer } from 'millirec'
//   const rec = await createRecognizer('digits')                       // the CNN, option 'digits'
//   const rec = await createRecognizer({ alphabet: 'lowercase', priority: 'small' })
//   const rec = await createRecognizer({ examples: { star: [d1, d2, d3], heart: [...] } })   // your own symbols
//   rec.attach(document.querySelector('#pad'))
//
// COPIED, NOT BUNDLED, to dist/index.js (build.mjs): its imports name the
// engine entries beside it in dist/, and each engine is imported only when it
// is the one picked, so a char-lite page never downloads the CNN runtime.
//
// The engines stay importable on their own (millirec/char-cnn, millirec/char-lite,
// their /core builds without the pad, millirec/pad); 0.1's
// `import { MillirecCharLite, loadSet } from 'millirec'` still works.
// 0.1 imported char-lite from 'millirec': kept. Without a bundler this re-export makes the browser fetch char-lite's
// module (8 KB gzipped) even when the CNN is picked; a bundler drops it when nothing uses it, and splits both engines
// out of createRecognizer(), which imports each lazily.
export { MillirecCharLite, loadSet, SETS } from './char-lite/index.js'
export { attachPad } from './pad/index.js'

/** What createRecognizer() can read without examples. */
export const ALPHABETS = ['digits', 'capitals', 'lowercase', 'all', 'punctuation']
/** How a CNN option is traded off: the most accurate, the fastest, or the smallest download. */
export const PRIORITIES = ['accurate', 'fast', 'small']
const ENGINES = ['auto', 'cnn', 'lite']
// the CNN option family per alphabet: capitals are the unprefixed 'accurate' / 'fast' / 'small'
const CNN_FAMILY = { capitals: '', digits: 'digits', lowercase: 'lowercase', all: 'all' }

const oneOf = (what, v, list) => { if (!list.includes(v)) throw new Error(`millirec: ${what} "${v}" is not one of ${list.join(', ')}`) }
const hasAny = (examples) => !!examples && typeof examples === 'object' && Object.keys(examples).length > 0

/**
 * The engine and shipped asset createRecognizer() would load, without loading anything:
 * { engine: 'char-cnn', option, teach } or { engine: 'char-lite', set, examples }.
 *
 *   engine 'auto' (default): the CNN for digits, capitals, lowercase and all — trained on hundreds of
 *   writers, it reads strangers' handwriting; the point-cloud matcher (char-lite) for punctuation and
 *   whenever `examples` are given, since it can add any symbol to a set or read symbols alone.
 */
export function chooseEngine(opts) {
  if (typeof opts === 'string') opts = { alphabet: opts }
  const { alphabet = null, priority = 'accurate', engine = 'auto', examples = null } = opts || {}
  if (alphabet != null) oneOf('alphabet', alphabet, ALPHABETS)
  oneOf('priority', priority, PRIORITIES)
  oneOf('engine', engine, ENGINES)
  const own = hasAny(examples)
  if (alphabet == null && !own) throw new Error(`millirec: createRecognizer needs an alphabet (${ALPHABETS.join(', ')}) or examples of your own symbols`)
  const pick = engine !== 'auto' ? engine : own || !(alphabet in CNN_FAMILY) ? 'lite' : 'cnn'
  if (pick === 'cnn') {
    if (alphabet != null && !(alphabet in CNN_FAMILY)) throw new Error(`millirec: there is no CNN for "${alphabet}" — use engine 'lite' (or 'auto')`)
    if (alphabet != null && own) throw new Error("millirec: char-cnn cannot add symbols to a shipped alphabet (its teach() reads the taught symbols alone) — use engine 'lite', or leave out the alphabet")
    const family = CNN_FAMILY[alphabet ?? 'capitals']
    const option = family ? (priority === 'accurate' ? family : `${family}-${priority}`) : priority
    return { engine: 'char-cnn', option, teach: own }
  }
  return { engine: 'char-lite', set: alphabet, examples: own }
}

/**
 * Load a recognizer for `alphabet` (or for your `examples`), traded off by `priority`. A string is the alphabet:
 * createRecognizer('digits'). Resolves to the engine's recognizer — MillirecCharCnn or MillirecCharLite — which
 * both have recognize(strokes, { only }), attach(el), teach(examples), forget(), classes, engine and destroy().
 *
 *   alphabet   'digits' | 'capitals' | 'lowercase' | 'all' | 'punctuation'
 *   priority   'accurate' (default) | 'fast' | 'small' — picks among the CNN options; char-lite has one build
 *   examples   { name: [drawing, …] } — your own symbols: added to `alphabet`, or read alone without one
 *   engine     'auto' (default) | 'cnn' | 'lite' — see chooseEngine()
 *   assetBase  where you serve the package's dist/ folder (it holds char-cnn/ and char-lite/); default: beside this module
 *   anything else goes to the engine's create() (params for char-lite, ...)
 */
export async function createRecognizer(opts) {
  if (typeof opts === 'string') opts = { alphabet: opts }
  const { alphabet, priority, engine, examples, assetBase, ...rest } = opts || {}
  const choice = chooseEngine({ alphabet, priority, engine, examples })
  const under = (dir) => (assetBase ? { assetBase: String(assetBase).replace(/\/?$/, '/') + dir + '/' } : {})
  if (choice.engine === 'char-cnn') {
    const { MillirecCharCnn } = await import('./char-cnn/index.js')
    return MillirecCharCnn.create({ ...rest, ...under('char-cnn'), option: choice.option, ...(choice.teach ? { examples } : {}) })
  }
  const { MillirecCharLite, loadSet } = await import('./char-lite/index.js')
  const base = under('char-lite')
  let training = choice.set ? await loadSet(choice.set, base) : { version: 2, mode: 'stroke', pointsPerShape: 25, classes: {} }
  if (choice.examples) training = MillirecCharLite.withSamples(training, examples)
  if (!Object.keys(training.classes).length) throw new Error('millirec: none of the examples held a usable drawing')
  return MillirecCharLite.create({ ...rest, ...base, training })
}

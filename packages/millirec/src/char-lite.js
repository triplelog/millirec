// millirec/char-lite as an ES module: the script-tag runtime, with its worker
// and wasm found next to this file instead of next to a <script>, and the
// shipped training sets one fetch away.
//
//   import { MillirecCharLite, loadSet } from 'millirec/char-lite'
//   const training = await loadSet('digits')
//   const rec = await MillirecCharLite.create({ training })
//   rec.attach(document.querySelector('#pad'))
//
// Your own strokes: MillirecCharLite.withSamples(training, { '7': [strokes, ...] }).
import { MillirecCharLite as Runtime } from '../../../library/src/char-lite.js'
import { liteOptions } from './sets.js'

export { SETS, loadSet } from './sets.js'

export class MillirecCharLite extends Runtime {
  /** As the script-tag create(), but `training` is required (no window.MILLIREC_TRAINING)
   *  and the worker/wasm are found beside this module unless `assetBase` says otherwise. */
  static create(opts = {}) { return super.create(liteOptions(opts)) }
}

// millirec/char-lite/core as an ES module: the char-lite recognizer without the
// drawing pad, for callers that capture strokes themselves (or add one with
// millirec/pad's attachPad). The worker, wasm and sets are char-lite's own.
//
//   import { MillirecCharLiteCore, loadSet } from 'millirec/char-lite/core'
//   const rec = await MillirecCharLiteCore.create({ training: await loadSet('digits') })
//   await rec.recognize(strokes)                                   // [{char, prob} x3]
import { MillirecCharLiteCore as Runtime } from '../../../library/src/char-lite-core.js'
import { liteOptions } from './sets.js'

export { SETS, loadSet } from './sets.js'

export class MillirecCharLiteCore extends Runtime {
  /** `training` is required; the worker/wasm are found beside this module unless `assetBase` says otherwise. */
  static create(opts = {}) { return super.create(liteOptions(opts)) }
}

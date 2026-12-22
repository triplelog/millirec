// millirec/pad: the drawing pad on its own, for any recognizer with recognize(strokes) —
// the pad-less cores (millirec/char-cnn/core, millirec/char-lite/core) or one of your own.
//
//   import { attachPad } from 'millirec/pad'
//   const pad = attachPad(el, rec, { recognizeOptions: { only: '0123456789' } })
//   el.addEventListener('millirec:result', (e) => console.log(e.detail.results))
export { attachPad } from '../../../library/src/pad.js'

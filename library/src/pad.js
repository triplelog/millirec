// attachPad(el, recognizer, opts) — the drawing pad, for ANY recognizer with
// recognize(strokes). The char-lite and char-cnn pad builds call it from their
// attach(); the pad-less cores (char-lite/core, char-cnn/core) get a pad by
// passing themselves here, so a page can pick the recognizer and the pad apart.
//
// Mounts a canvas in `el`; `el` fires 'millirec:result' ({results, strokes})
// after each stroke, 'millirec:clear' ({reason, undo}) when the pad drops its
// own ink, and 'millirec:error' ({error, strokes}) when the recognizer failed.
//
// The pad reads ONE character, so by default writing in it after a pause
// starts a fresh one (`idleOverwrite`, seconds — 0 turns it off) and
// scribbling over it throws it away (`scribbleClear`). Both are measured:
// see widget/canvas.js and scripts/verify-scribble.mjs.
//
// `recognizeOptions` is passed to every recognize() call (e.g. { only: '0123456789' }).
import { createDrawCanvas } from '../../widget/canvas.js'

export function attachPad(el, recognizer, { width = 240, height = 240, ink = '#1e293b', idleOverwrite = 2, scribbleClear = true, scribble = null, staleAlpha, onStale, recognizeOptions } = {}) {
  if (!recognizer || typeof recognizer.recognize !== 'function') throw new TypeError('millirec: attachPad(el, recognizer) needs a recognizer with recognize(strokes)')
  let destroyed = false
  const fire = (name, detail, cancelable = false) => el.dispatchEvent(new CustomEvent('millirec:' + name, { detail, cancelable }))
  const pad = createDrawCanvas({
    width, height, ink, idleOverwrite, scribbleClear, scribble, onStale, ...(staleAlpha === undefined ? {} : { staleAlpha }),
    onClear: (reason) => fire('clear', { reason, undo: () => pad.undoClear() }),
    onStrokeEnd: async (strokes) => {
      // An empty pad reports too: the cell was scribbled out or erased, and
      // a caller left holding the last reading shows a letter that is gone.
      if (destroyed) return
      if (!strokes.length) { fire('result', { results: [], strokes: [] }); return }
      let results, error = null
      try { results = await (recognizeOptions ? recognizer.recognize(strokes, recognizeOptions) : recognizer.recognize(strokes)) } catch (e) { error = e }
      // Cleared, or drawn on, while it was being read: this reading is of ink that is gone, and the pad has already
      // reported (or is reading) what replaced it.
      if (destroyed || pad.getStrokes() !== strokes) return
      if (!error) fire('result', { results, strokes })
      else if (fire('error', { error, strokes }, true)) console.error(error)   // preventDefault() keeps it off the console
    },
  })
  el.appendChild(pad.el)
  return {
    clear: pad.clear, undoClear: pad.undoClear, undoStroke: pad.undoStroke, setErasing: pad.setErasing, isErasing: pad.isErasing,
    isStale: pad.isStale, configure: pad.configure, setInk: pad.setInk, repaint: pad.repaint, getStrokes: pad.getStrokes, canvas: pad.el,
    /** Take the pad off the page: no more events, no timer left. The recognizer is yours and stays. */
    destroy() { if (destroyed) return; destroyed = true; pad.configure({ idleOverwrite: 0 }); pad.el.remove() },
  }
}

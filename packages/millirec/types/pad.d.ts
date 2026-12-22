import type { AttachOptions, Pad, Strokes, Stroke, Reading } from '../char-lite/index.js'
export type { AttachOptions, Pad, ResultDetail, ClearDetail, ErrorDetail } from '../char-lite/index.js'

/** Anything attachPad can drive: char-cnn, char-lite, their cores, or your own. */
export interface Recognizer { recognize(strokes: Strokes | Stroke, opts?: { only?: string | string[] | Set<string> }): Promise<Reading[] | null> }

/** Mount a drawing pad in `el` that reads each drawing through `recognizer`; `el` fires 'millirec:result' and 'millirec:clear'. */
export declare function attachPad(el: HTMLElement, recognizer: Recognizer, opts?: AttachOptions): Pad

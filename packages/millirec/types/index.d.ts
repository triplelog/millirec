import type { MillirecCharLite, Strokes, Stroke } from './char-lite/index.js'
import type { MillirecCharCnn } from './char-cnn/index.js'
import type { OptionName } from './char-cnn/core.js'

export { MillirecCharLite, SETS, loadSet, type SetName, type Training, type Sample, type Reading, type Point, type Stroke, type Strokes, type Only, type AttachOptions, type Pad, type ResultDetail, type ClearDetail, type ErrorDetail } from './char-lite/index.js'
export { attachPad, type Recognizer } from './pad/index.js'

export declare const ALPHABETS: readonly ['digits', 'capitals', 'lowercase', 'all', 'punctuation']
export type Alphabet = (typeof ALPHABETS)[number]
export declare const PRIORITIES: readonly ['accurate', 'fast', 'small']
export type Priority = (typeof PRIORITIES)[number]

export interface RecognizerOptions {
  /** What to read. Required unless `examples` are given. */
  alphabet?: Alphabet
  /** Among the CNN options: the most accurate (default), the fastest, or the smallest download. char-lite has one build. */
  priority?: Priority
  /** Your own symbols, a few drawings each: added to `alphabet`, or read alone without one. */
  examples?: Record<string, Array<Strokes | Stroke>>
  /** 'auto' (default): the CNN for digits, capitals, lowercase and all; char-lite for punctuation and whenever
   *  `examples` are given. */
  engine?: 'auto' | 'cnn' | 'lite'
  /** Where you serve the package's dist/ folder (it holds char-cnn/ and char-lite/). Default: beside this module.
   *  It decides what code is loaded: never fill it from a URL parameter or user input. */
  assetBase?: string
  /** char-lite matcher overrides. */
  params?: Record<string, number>
}

export type Choice = { engine: 'char-cnn'; option: OptionName; teach: boolean } | { engine: 'char-lite'; set: Alphabet | null; examples: boolean }

/** What createRecognizer() would load, without loading it. */
export declare function chooseEngine(opts: RecognizerOptions | Alphabet): Choice
/** Load the recognizer for an alphabet (a string is the alphabet) or for your own examples. */
export declare function createRecognizer(opts: RecognizerOptions | Alphabet): Promise<MillirecCharCnn | MillirecCharLite>

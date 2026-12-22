/** The 29 characters a code is made of: no case twins, no lookalikes, no four-stroke E. */
export declare const CODE_ALPHABET: 'ACDFHJKLMQRTUWXYadehr23456789'
/** Characters in a code (6: 29⁶ ≈ 595 million codes). */
export declare const CODE_LENGTH: 6
/** What a visitor wrote or typed, as a code: characters outside the alphabet dropped, at most CODE_LENGTH. */
export declare function normalizeCode(s: unknown): string
/** True when `s` is exactly a code. */
export declare function isCode(s: unknown): s is string
/** A random code (cryptographic, unbiased). Random, not unused: check your own records and call again on a clash. */
export declare function generateCode(): string
/** `template` with `{code}` filled in, resolved against `base`; null unless the result is an http(s) address. */
export declare function codeUrl(template: string, code: string, base?: string): string | null

export interface CodeRules {
  /** Where a code leads: an http(s) address, absolute or relative to the page, with `{code}` in it. Omit for events only. */
  url?: string
  /** Looked up first with GET; a 2xx answer means the code exists. An http(s) address with `{code}` in it. */
  check?: string
  /** A fixed list { code: url }, or the address of one as JSON. A code in it goes to its own url. */
  codes?: string | Record<string, string>
}
/** Where a complete code leads ({ url }, url null for events only), or null when it does not exist. */
export declare function resolveCode(code: string, rules?: CodeRules & { base?: string }): Promise<{ url: string | null } | null>

export interface CodeBoxOptions extends CodeRules {
  /** Send the visitor to the code's url (default true); false = only fire the events. */
  go?: boolean
  /** The handwriting box, CSS px (default 200). */
  size?: number | string
  /** The typed field's placeholder. */
  placeholder?: string
  /** The folder holding millirec-overlap.min.js, its wasm and templates. Default: ../overlap/ beside this module.
   *  It decides what code is loaded: never fill it from a URL parameter or user input. */
  assetBase?: string
}
export interface CodeBox { field: HTMLInputElement; destroy(): void }

/** Mount the code box in `el`. */
export declare function mount(el: HTMLElement, opts?: CodeBoxOptions): CodeBox
/** Mount every [data-millirec-code] under `root` from its data- attributes (data-url, data-check, data-codes, data-go, data-size, data-placeholder). */
export declare function scan(root?: ParentNode, defaults?: CodeBoxOptions): CodeBox[]

/** `millirec-code:found` — the code exists; `url` is where it leads (null without data-url). */
export interface CodeFoundDetail { code: string; url: string | null }
/** `millirec-code:missing` — the code is not in the list, or the check said it does not exist. */
export interface CodeMissingDetail { code: string }
declare global {
  interface HTMLElementEventMap {
    'millirec-code:found': CustomEvent<CodeFoundDetail>
    'millirec-code:missing': CustomEvent<CodeMissingDetail>
  }
}

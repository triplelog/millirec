// Handwritten codes — the part with no DOM, safe in Node, a worker or the browser.
//
// A code is CODE_LENGTH characters from CODE_ALPHABET, chosen so the handwriting
// recognizer (and the eye) cannot confuse two of them: no case twins (s/S), no
// digit lookalikes (O/0, l/1/I, B/8, g/9, b/6, S/5, Z/2), none of the pairs the
// overlap gate measured as confusable, and no letter that takes four strokes (E).
// 29 characters, 6 long: 29⁶ ≈ 595 million codes.
//
// millirec keeps no list of codes. Whoever hands codes out (your server) makes
// them with generateCode(), checks its own records for a clash and tries again,
// and serves the page each code leads to; the code box (code.js) only reads what
// the visitor writes and sends them to your address with the code in it.

export const CODE_ALPHABET = 'ACDFHJKLMQRTUWXYadehr23456789'
export const CODE_LENGTH = 6
const SET = new Set(CODE_ALPHABET)

/** What a visitor wrote or typed, as a code: spaces dropped, characters outside the alphabet dropped, at most CODE_LENGTH. */
export function normalizeCode(s) {
  return [...String(s == null ? '' : s)].filter((c) => SET.has(c)).slice(0, CODE_LENGTH).join('')
}

/** True when `s` is exactly a code: CODE_LENGTH characters, every one from the alphabet. */
export function isCode(s) {
  return typeof s === 'string' && [...s].length === CODE_LENGTH && [...s].every((c) => SET.has(c))
}

/**
 * A random code. Unbiased (bytes ≥ 232 are drawn again: 232 = 8 × 29), from the platform's
 * cryptographic random source. It is random, not unused: check it against the codes you have
 * already handed out, and call again on a clash.
 */
export function generateCode() {
  const c = globalThis.crypto
  if (!c || typeof c.getRandomValues !== 'function') throw new Error('millirec: generateCode needs crypto.getRandomValues (Node 19+, or any browser)')
  let out = ''
  while (out.length < CODE_LENGTH) {
    for (const b of c.getRandomValues(new Uint8Array(16))) {
      if (b < 232 && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % 29]
    }
  }
  return out
}

/**
 * `template` with every `{code}` replaced by the (URL-encoded) code, resolved against `base`
 * (the page's address in a browser). Only http(s) results come back; anything else is null —
 * a code can only hold alphabet characters, so the template decides where a visitor can go.
 */
export function codeUrl(template, code, base) {
  if (typeof template !== 'string' || !template || !isCode(code)) return null
  try {
    const u = new URL(template.replaceAll('{code}', encodeURIComponent(code)), base)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch { return null }
}

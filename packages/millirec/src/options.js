// The shipped CNN options (dist/char-cnn/options/<name>.json), shared by
// the char-cnn and char-cnn/core entries. Both bundle their own copy; it is
// small, and a shared chunk would be one more file to resolve.
import { assetBaseOf, fetchAsset } from '../../../library/src/assetbase.js'
import { HERE, nodeFileUrl } from './here.js'

// accurate, fast, small read capital letters A–Z; digits, lowercase and all (digits + capitals + lowercase)
// read what they say, each also as -fast and -small
export const OPTIONS = ['accurate', 'fast', 'small', 'digits', 'digits-fast', 'digits-small', 'lowercase', 'lowercase-fast', 'lowercase-small', 'all', 'all-fast', 'all-small']

/** Fetch a shipped option's config ({ classes, stages, kernel? }). */
export async function loadOption(name, { assetBase = HERE } = {}) {
  if (!OPTIONS.includes(name)) throw new Error(`millirec: no CNN option "${name}" (one of ${OPTIONS.join(', ')})`)
  const base = assetBaseOf(assetBase)
  const url = new URL(`options/${name}.json`, base).href
  nodeFileUrl(url, `millirec/char-cnn/options/${name}.json`)
  return fetchAsset(url, { what: `the ${name} CNN option`, base, recognizer: 'char-cnn' })
}

/** create() options with a shipped option's stages filled in, unless the caller brought their own. */
export async function withOption(opts) {
  if (typeof opts === 'string') opts = { option: opts }   // create('fast')
  opts = opts || {}
  // no canvas needed: strokes are rasterised in software (cnnjs.strokePlane). Model files come by fetch, so
  // outside a browser the assets need an http(s) assetBase (nodeFileUrl says so for a file: one).
  if (typeof fetch === 'undefined') throw new Error('millirec: char-cnn needs fetch to load its model files')
  const assetBase = assetBaseOf(opts.assetBase || HERE)
  const preset = opts.stages ? {} : await loadOption(opts.option || 'accurate', { assetBase })
  return { ...preset, ...opts, assetBase }
}

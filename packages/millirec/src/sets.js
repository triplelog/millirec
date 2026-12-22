// The shipped char-lite training sets (dist/char-lite/sets/<name>.json), shared by the
// char-lite and char-lite/core entries (each bundles its own copy; it is small).
import { assetBaseOf, fetchAsset } from '../../../library/src/assetbase.js'
import { HERE, nodeFileUrl } from './here.js'

/** The shipped training sets, by name (dist/char-lite/sets/<name>.json). */
export const SETS = ['all', 'capitals', 'digits', 'lowercase', 'punctuation']

/** Fetch a shipped training set. `assetBase` defaults to this module's folder; a root-relative
 *  ('/millirec/char-lite') or page-relative path works too. */
export async function loadSet(name, { assetBase = HERE } = {}) {
  if (!SETS.includes(name)) throw new Error(`millirec: no training set "${name}" (one of ${SETS.join(', ')})`)
  const base = assetBaseOf(assetBase)
  const url = new URL(`sets/${name}.json`, base).href
  nodeFileUrl(url, `millirec/char-lite/sets/${name}.json`)
  return fetchAsset(url, { what: `the ${name} training set`, base, recognizer: 'char-lite' })
}

/** create() options for an ES-module build: training required, assets beside the module. */
export function liteOptions(opts = {}) {
  if (!opts.training) throw new Error('MillirecCharLite.create: pass { training } — e.g. await loadSet("digits")')
  return { assetBase: HERE, ...opts }
}

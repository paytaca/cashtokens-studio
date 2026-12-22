import { Buffer } from 'buffer'

/**
 * `cbor-sync` (used internally by `@ngraveio/bc-ur`) checks for a global `Buffer`
 * once, when its module is first evaluated, to decide which CBOR codecs to register.
 * Quasar boot polyfills run after the module graph is loaded, so this shim must be
 * imported before `@ngraveio/bc-ur` to make those codecs available in the browser.
 */
const scope = globalThis as typeof globalThis & {
  Buffer?: typeof Buffer
}

if (!scope.Buffer) {
  scope.Buffer = Buffer
}

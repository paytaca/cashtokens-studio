import { Buffer } from 'buffer'
import process from 'process'
import { defineBoot } from '#q-app/wrappers'

/**
 * Parts of the UR/CBOR stack expect Node-style `Buffer` and `process` globals in the browser.
 * `Buffer` is also made available earlier by `core/cold-connect/ensure-buffer-global` so
 * `cbor-sync` registers its Buffer codec at module-init time; this boot layer covers `process`
 * and any consumers loaded after the app starts.
 */
export default defineBoot(() => {
  const scope = globalThis as typeof globalThis & {
    Buffer?: typeof Buffer
    process?: typeof process
  }
  if (!scope.Buffer) scope.Buffer = Buffer
  if (!scope.process) scope.process = process
})

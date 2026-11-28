import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const config = JSON.parse(
  readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
)
const overrides = {}
if (process.env.ATELIER_UPDATE_ENDPOINT) {
  const url = new URL(process.env.ATELIER_UPDATE_ENDPOINT)
  if (url.protocol !== 'https:') throw Error('An update feed requires HTTPS.')
  overrides.plugins = { updater: { endpoints: [url.href] } }
}
if (process.env.VITE_SENTRY_DSN) {
  const origin = new URL(process.env.VITE_SENTRY_DSN)
  if (origin.protocol !== 'https:') throw Error('The reporting endpoint requires HTTPS.')
  overrides.app = { security: { csp: config.app.security.csp + ' ' + origin.origin } }
}
if (process.env.ATELIER_UPDATER_PUBLIC_KEY) {
  if (!overrides.plugins?.updater)
    throw Error('Set ATELIER_UPDATE_ENDPOINT to the HTTPS feed for signed updates.')
  if (!process.env.TAURI_SIGNING_PRIVATE_KEY)
    throw Error('Set the matching update signing key to generate signed artifacts.')
  overrides.bundle = { createUpdaterArtifacts: true }
}
// Seal the complete local macOS app bundle so System Settings can recognize it.
if (
  process.platform === 'darwin' &&
  !process.env.APPLE_SIGNING_IDENTITY &&
  !process.env.APPLE_CERTIFICATE
) {
  overrides.bundle = { ...overrides.bundle, macOS: { signingIdentity: '-' } }
}
const cli = fileURLToPath(new URL('../node_modules/@tauri-apps/cli/tauri.js', import.meta.url))
const result = spawnSync(
  process.execPath,
  [cli, 'build', '--config', JSON.stringify(overrides), ...process.argv.slice(2)],
  { stdio: 'inherit' },
)
if (result.error) throw result.error
process.exitCode = result.status ?? 1

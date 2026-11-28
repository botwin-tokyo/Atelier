import { readFileSync, existsSync } from 'node:fs'
import { basename } from 'node:path'

// Print the Tauri v2 multi-platform manifest. Feed this command only signed release artifacts.
const [version, base, ...entries] = process.argv.slice(2)
if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version ?? '') || !entries.length)
  throw Error(
    'Usage: node scripts/update-manifest.mjs VERSION HTTPS_BASE_URL PLATFORM=ARTIFACT ...',
  )
const baseUrl = new URL(base.endsWith('/') ? base : base + '/')
if (baseUrl.protocol !== 'https:') throw Error('A release requires an HTTPS artifact URL.')
const platforms = {}
for (const entry of entries) {
  const split = entry.indexOf('='),
    platform = entry.slice(0, split),
    file = entry.slice(split + 1)
  if (
    !/^(darwin|windows|linux)-(aarch64|x86_64|i686)$/.test(platform) ||
    !existsSync(file) ||
    platforms[platform]
  )
    throw Error('Invalid platform or missing artifact: ' + entry)
  const signature = readFileSync(file + '.sig', 'utf8').trim()
  if (
    !signature ||
    !Buffer.from(signature, 'base64').toString('utf8').startsWith('untrusted comment:')
  )
    throw Error('Missing update signature for ' + platform)
  platforms[platform] = {
    signature,
    url: new URL(encodeURIComponent(basename(file)), baseUrl).href,
  }
}
console.log(JSON.stringify({ version, pub_date: new Date().toISOString(), platforms }, null, 2))

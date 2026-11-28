import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import pkg from './package.json'

function publicRepository(mode: string) {
  const { ATELIER_PUBLIC_REPOSITORY: repository = '' } = loadEnv(
    mode,
    process.cwd(),
    'ATELIER_PUBLIC_REPOSITORY',
  )
  if (repository && !/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repository))
    throw Error('Set ATELIER_PUBLIC_REPOSITORY to a GitHub owner/repository.')
  return repository
}

function releaseVersion() {
  try {
    return (
      execFileSync('git', ['describe', '--tags', '--exact-match', '--match', 'v[0-9]*'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .trim()
        .replace(/^v/, '') || pkg.version
    )
  } catch {
    return pkg.version
  }
}
export default defineConfig(({ mode }) => ({
  worker: { format: 'es' },
  optimizeDeps: {
    include: ['ag-psd', 'saxes', '@plist/binary.parse', 'fflate', '@jsquash/webp/encode.js'],
  },
  resolve: {
    alias: Object.fromEntries(
      ['core', 'engine', 'ui', 'state', 'io'].map((name) => [
        '@' + name,
        fileURLToPath(new URL('./src/' + name, import.meta.url)),
      ]),
    ),
  },
  define: {
    __ATELIER_VERSION__: JSON.stringify(releaseVersion()),
    __ATELIER_PUBLIC_REPOSITORY__: JSON.stringify(publicRepository(mode)),
  },
}))

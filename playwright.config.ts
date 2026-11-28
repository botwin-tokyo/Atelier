import { defineConfig } from '@playwright/test'

// The hosted Windows job runs Chromium on SwiftShader. Keep the same workflows and assertions.
const softwareWindows = !!process.env.CI && process.platform === 'win32'

export default defineConfig({
  timeout: softwareWindows ? 120_000 : 30_000,
  expect: { timeout: softwareWindows ? 25_000 : 5_000 },
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5186',
    viewport: { width: 1280, height: 840 },
    launchOptions: {
      executablePath: process.env.ATELIER_CHROMIUM,
      args: process.env.CI
        ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : [],
    },
  },
  webServer: {
    command: 'npm run dev -- --port 5186 --strictPort',
    url: 'http://127.0.0.1:5186',
    reuseExistingServer: false,
  },
})

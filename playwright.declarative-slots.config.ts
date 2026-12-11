import { defineConfig } from '@playwright/test'
import { webServers } from './e2e/servers'

// E2E_MOCK_PORT and E2E_APP_PORT move the servers when another run is using these ports
const mockPort = Number(process.env.E2E_MOCK_PORT ?? 4337)
const appPort = Number(process.env.E2E_APP_PORT ?? 3237)

// e2e/declarative-slots.spec.ts: the slots a theme draws with files, over the built CSS (#1029). The server starts on `mark-both` and the
// mock Strapi names the other fixtures of test/fixtures/drawn-marks while it runs; the category articles give the home more than the two
// categories that share a drawing.
export default defineConfig({
  testDir: 'e2e',
  testMatch: 'declarative-slots.spec.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://127.0.0.1:${appPort}`, colorScheme: 'light', viewport: { width: 1280, height: 800 } },
  webServer: webServers({ mockPort, appPort, theme: 'mark-both', themeDirs: 'test/fixtures/themes/alternates:test/fixtures/code-themes:test/fixtures/drawn-marks', themeSwitch: true, categoryArticles: true }),
})

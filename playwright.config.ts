import { defineConfig } from '@playwright/test'
import { webServers } from './e2e/servers'

// E2E_MOCK_PORT and E2E_APP_PORT move the servers when another run is using these ports
const mockPort = Number(process.env.E2E_MOCK_PORT ?? 4310)
const appPort = Number(process.env.E2E_APP_PORT ?? 3210)

export default defineConfig({
  testDir: 'e2e',
  // Needs its own servers with every module off: playwright.modules-off.config.ts
  // theme-overrides.spec.ts: playwright.theme-overrides.config.ts, a mock Strapi that serves a theme
  // home-page.spec.ts: playwright.home-page.config.ts, a mock Strapi whose site settings name a home page
  // categories.spec.ts: playwright.categories.config.ts, a mock Strapi with articles in garden, kitchen and invierno
  // runtime-theme.spec.ts: playwright.runtime-theme.config.ts, the fixture theme served by the build made for Bogotá
  // theme-switch.spec.ts: playwright.theme-switch.config.ts, the same build, a mock Strapi whose theme changes while the server runs
  // e2e/theme runs in playwright.theme.config.ts (per theme and mode, in the Playwright image)
  // e2e/static runs in playwright.static.config.ts against a generated site (npm run test:static)
  // e2e/playground runs in playwright.playground.config.ts (Chromium, Firefox and WebKit, against the build)
  // e2e/scene runs in playwright.scene.config.ts (Chromium, Firefox and WebKit, against the build)
  // e2e/native-ui runs in playwright.native-ui.config.ts (Chromium, Firefox and WebKit)
  // e2e/preview runs in playwright.preview.config.ts (Chromium, Firefox and WebKit, against the build)
  // e2e/landing runs in playwright.landing.config.ts against a generated landing (npm run test:landing)
  testIgnore: ['modules-off.spec.ts', 'empty-site.spec.ts', 'theme-overrides.spec.ts', 'home-page.spec.ts', 'categories.spec.ts', 'runtime-theme.spec.ts', 'theme-switch.spec.ts', 'declarative-slots.spec.ts', 'theme/**', 'static/**', 'landing/**', 'playground/**', 'contract/**', 'scene/**', 'native-ui/**', 'preview/**'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // The build (E2E_BUILD=1) keeps up with one worker per core; nuxt dev does not
  ...(process.env.E2E_BUILD ? { workers: '100%' } : {}),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'html',
  use: { baseURL: `http://127.0.0.1:${appPort}`, colorScheme: 'light' },
  webServer: webServers({ mockPort, appPort, privacyJurisdiction: 'colombia' }),
})

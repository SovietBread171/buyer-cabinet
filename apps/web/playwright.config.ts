import { defineConfig, devices } from '@playwright/test';

/**
 * Сквозные проверки карточки заявки.
 *
 * Тесты идут по живому приложению (Next.js + API) и меняют состояние заявки
 * в демо-режиме, поэтому запускать их нужно на локальной сборке, а не на
 * публичном демо.
 *
 * Используется установленный в системе Chrome (channel: 'chrome'),
 * чтобы не скачивать браузеры Playwright.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000',
    channel: 'chrome',
    headless: true,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], channel: 'chrome' },
    },
  ],
});

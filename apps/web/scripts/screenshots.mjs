/**
 * Снимки экрана для README: десктоп и телефон в двух состояниях заявки.
 *
 *   node scripts/screenshots.mjs            # из apps/web, при запущенных API и веб
 *   BASE_URL=http://127.0.0.1:3000 node scripts/screenshots.mjs
 *
 * Использует установленный Chrome (channel: 'chrome').
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const OUT_DIR = process.env.OUT_DIR ?? path.resolve(import.meta.dirname, '../../../docs/screenshots');

const SHOTS = [
  { file: 'desktop-matching.png', state: 'matching', width: 1280, height: 1500 },
  { file: 'desktop-offer-ready.png', state: 'offer_ready', width: 1280, height: 900 },
  { file: 'mobile-matching.png', state: 'matching', width: 390, height: 1900, mobile: true },
];

await mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });

for (const shot of SHOTS) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 2,
    isMobile: Boolean(shot.mobile),
    hasTouch: Boolean(shot.mobile),
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
  });
  const page = await context.newPage();

  // Переводим заявку в нужное состояние и открываем карточку.
  await page.goto(`${BASE_URL}/state/${shot.state}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1');

  const file = path.join(OUT_DIR, shot.file);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`${shot.file}  ← ${shot.state}, ${shot.width}×${shot.height}`);

  await context.close();
}

// Возвращаем демо в исходное состояние учебных данных.
const page = await browser.newPage();
await page.goto(`${BASE_URL}/state/matching`, { waitUntil: 'domcontentloaded' });
await page.close();

await browser.close();

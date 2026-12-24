import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Корень репозитория: apps/api/src → apps/api → apps → корень. */
export const REPO_ROOT = path.resolve(here, '../../..');

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '127.0.0.1',
  dbPath: process.env.DATABASE_PATH ?? path.join(REPO_ROOT, 'apps/api/data/cabinet.db'),
  materialsDir: process.env.MATERIALS_DIR ?? path.join(REPO_ROOT, 'materials'),
  fontsDir: process.env.FONTS_DIR ?? path.join(REPO_ROOT, 'apps/api/assets/fonts'),
  /**
   * Демо-режим: разрешает переключение состояний заявки через API.
   * В прототипе включён; в реальном продукте такие ручки закрываются правами доступа.
   */
  demoMode: bool(process.env.DEMO_MODE, true),
  /** Источники, которым разрешены запросы из браузера. */
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
} as const;

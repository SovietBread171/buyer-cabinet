import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config';

/**
 * Используется встроенный в Node модуль `node:sqlite` — без нативных
 * зависимостей. Причина: `better-sqlite3` собирается под конкретную сборку
 * Node и при запуске на другой версии (например, 22.12 вместо 22.22) падает
 * с сегфолтом. Встроенный модуль работает на любой Node ≥ 22.5.
 */
export type Db = DatabaseSync;

/**
 * Схема БД. Сумма по строке (lineTotalKopecks) намеренно не хранится:
 * она всегда вычисляется как quantity × unitPriceKopecks, чтобы в базе
 * не могло появиться расхождение между ценой, количеством и суммой.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  number                TEXT PRIMARY KEY,
  currency              TEXT NOT NULL DEFAULT 'RUB',
  payment_status_source TEXT NOT NULL,
  payer_json            TEXT NOT NULL,
  invoice_number        TEXT NOT NULL,
  invoice_is_training   INTEGER NOT NULL DEFAULT 1,
  invoice_note          TEXT,
  stage                 TEXT NOT NULL,
  -- Когда покупатель последний раз открывал уведомления.
  notifications_read_at TEXT,
  -- Когда покупатель нажал «Я оплатил счёт».
  payment_confirmed_at  TEXT,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  order_number             TEXT NOT NULL REFERENCES orders(number) ON DELETE CASCADE,
  id                       INTEGER NOT NULL,
  client_name              TEXT NOT NULL,
  supplier_name            TEXT,
  supplier_sku             TEXT,
  quantity                 INTEGER NOT NULL,
  unit                     TEXT NOT NULL,
  unit_price_kopecks       INTEGER,
  shipping_eta             TEXT,
  status                   TEXT NOT NULL,
  -- Подобранное предложение поставщика (то, что есть в учётной системе).
  -- Хранится всегда, чтобы позиция не теряла цену при возврате в «ожидает подбора».
  offer_supplier_name      TEXT,
  offer_supplier_sku       TEXT,
  offer_unit_price_kopecks INTEGER,
  offer_shipping_eta       TEXT,
  PRIMARY KEY (order_number, id)
);

`;

export function openDb(dbPath: string = config.dbPath): Db {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Догоняющие миграции для баз, созданных предыдущей версией схемы. */
function migrate(db: Db): void {
  const columns = db.prepare('PRAGMA table_info(orders)').all() as unknown as Array<{ name: string }>;
  const names = new Set(columns.map((column) => column.name));

  if (!names.has('notifications_read_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN notifications_read_at TEXT');
  }

  if (!names.has('payment_confirmed_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN payment_confirmed_at TEXT');
  }
}

/**
 * Транзакция вручную: в node:sqlite нет хелпера-обёртки, зато есть BEGIN/COMMIT.
 * Возвращает результат функции и откатывает всё при любой ошибке.
 */
export function withTransaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // откат не удался — исходная ошибка важнее
    }
    throw error;
  }
}

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config';

export type Db = Database.Database;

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
  payment_state         TEXT NOT NULL,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  order_number                 TEXT NOT NULL REFERENCES orders(number) ON DELETE CASCADE,
  id                           INTEGER NOT NULL,
  client_name                  TEXT NOT NULL,
  supplier_name                TEXT,
  supplier_sku                 TEXT,
  quantity                     INTEGER NOT NULL,
  unit                         TEXT NOT NULL,
  unit_price_kopecks           INTEGER,
  shipping_eta                 TEXT,
  status                       TEXT NOT NULL,
  -- Подобранное предложение поставщика (то, что есть в учётной системе).
  -- Хранится всегда, чтобы позиция не теряла цену при возврате в «ожидает подбора».
  offer_supplier_name          TEXT,
  offer_supplier_sku           TEXT,
  offer_unit_price_kopecks     INTEGER,
  offer_shipping_eta           TEXT,
  PRIMARY KEY (order_number, id)
);

CREATE TABLE IF NOT EXISTS order_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL REFERENCES orders(number) ON DELETE CASCADE,
  at           TEXT NOT NULL,
  kind         TEXT NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_order ON order_events (order_number, at);
`;

export function openDb(dbPath: string = config.dbPath): Db {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

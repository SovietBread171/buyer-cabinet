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
 * Схема БД.
 *
 * `orders` и `order_items` — неизменяемые учебные данные: позиция, её запрос,
 * предложение поставщика (offer_*) и сроки. Этап заявки в них не хранится:
 * он принадлежит не заявке, а посетителю, и лежит в `demo_sessions`.
 * Так два проверяющих не мешают друг другу — каждый видит свой этап.
 *
 * Сумма по строке (lineTotalKopecks) намеренно не хранится: она всегда
 * вычисляется как quantity × unitPriceKopecks.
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
  created_at            TEXT NOT NULL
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
  -- Подобранное предложение поставщика (то, что есть в учётной системе).
  offer_supplier_name      TEXT,
  offer_supplier_sku       TEXT,
  offer_unit_price_kopecks INTEGER,
  offer_shipping_eta       TEXT,
  PRIMARY KEY (order_number, id)
);

-- Демо-сессия посетителя: этап заявки, прочитанные уведомления и
-- подтверждение оплаты. У каждого браузера своя.
CREATE TABLE IF NOT EXISTS demo_sessions (
  id                     TEXT PRIMARY KEY,
  order_number           TEXT NOT NULL,
  stage                  TEXT NOT NULL,
  notifications_read_at  TEXT,
  payment_confirmed_at   TEXT,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);
`;

export function openDb(dbPath: string = config.dbPath): Db {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(SCHEMA);
  migrate(db);
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

/** Догоняющие миграции для баз, созданных предыдущей версией схемы. */
function migrate(db: Db): void {
  const columns = db.prepare('PRAGMA table_info(orders)').all() as unknown as Array<{ name: string }>;
  const names = new Set(columns.map((column) => column.name));

  // В прежней схеме этап хранился в самой заявке и был общим для всех.
  if (names.has('stage') || names.has('notifications_read_at') || names.has('payment_confirmed_at')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`
        CREATE TABLE orders_new (
          number                TEXT PRIMARY KEY,
          currency              TEXT NOT NULL DEFAULT 'RUB',
          payment_status_source TEXT NOT NULL,
          payer_json            TEXT NOT NULL,
          invoice_number        TEXT NOT NULL,
          invoice_is_training   INTEGER NOT NULL DEFAULT 1,
          invoice_note          TEXT,
          created_at            TEXT NOT NULL
        );
        INSERT INTO orders_new (number, currency, payment_status_source, payer_json, invoice_number,
          invoice_is_training, invoice_note, created_at)
          SELECT number, currency, payment_status_source, payer_json, invoice_number,
            invoice_is_training, invoice_note, created_at FROM orders;
        DROP TABLE orders;
        ALTER TABLE orders_new RENAME TO orders;
      `);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const itemColumns = db.prepare('PRAGMA table_info(order_items)').all() as unknown as Array<{
    name: string;
  }>;
  const itemNames = new Set(itemColumns.map((column) => column.name));
  if (!itemNames.has('offer_supplier_name')) {
    db.exec(`
      ALTER TABLE order_items ADD COLUMN offer_supplier_name TEXT;
      ALTER TABLE order_items ADD COLUMN offer_supplier_sku TEXT;
      ALTER TABLE order_items ADD COLUMN offer_unit_price_kopecks INTEGER;
      ALTER TABLE order_items ADD COLUMN offer_shipping_eta TEXT;
    `);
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

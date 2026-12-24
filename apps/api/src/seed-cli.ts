/**
 * Сброс демо-данных к исходному состоянию из материалов задания:
 *   pnpm seed
 * Пересоздаёт базу из materials/order.json и чистит демо-сессии посетителей.
 */
import { DEFAULT_STAGE } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb } from './db';
import { loadOrder, seedOrder } from './store';
import { readMaterialsOrder } from './seed-data';

const db = openDb();
const { number } = readMaterialsOrder();

seedOrder(db);
db.exec('DELETE FROM demo_sessions');

const loaded = loadOrder(db, number);
if (!loaded) throw new Error('Не удалось создать заявку из учебных данных');

console.log(
  `Демо-данные готовы: заявка №${number}, все посетители начнут с этапа «${DEFAULT_STAGE}», база ${config.dbPath}`,
);
db.close();

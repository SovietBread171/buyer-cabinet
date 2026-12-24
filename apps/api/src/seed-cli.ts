/**
 * Сброс демо-данных к исходному состоянию из материалов задания:
 *   pnpm seed
 * Используется, если во время демонстрации заявка ушла в другое состояние.
 */
import { DEFAULT_STAGE } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb } from './db';
import { applyStage, loadOrder, seedOrder } from './store';
import { readMaterialsOrder } from './seed-data';

const db = openDb();
const { number } = readMaterialsOrder();

seedOrder(db);
const loaded = loadOrder(db, number);
if (!loaded) throw new Error('Не удалось создать заявку из учебных данных');

applyStage(db, number, DEFAULT_STAGE);
console.log(
  `Демо-данные готовы: заявка №${number}, этап «${DEFAULT_STAGE}», база ${config.dbPath}`,
);
db.close();

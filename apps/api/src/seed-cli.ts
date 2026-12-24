/**
 * Сброс демо-данных к исходному состоянию из материалов задания:
 *   pnpm seed
 * Используется, если во время демонстрации заявка ушла в другое состояние.
 */
import { DEFAULT_DEMO_PRESET } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb } from './db';
import { applyPreset, loadOrder, seedOrder } from './store';
import { readMaterialsOrder } from './seed-data';

const db = openDb();
const { number } = readMaterialsOrder();

seedOrder(db);
const loaded = loadOrder(db, number);
if (!loaded) throw new Error('Не удалось создать заявку из учебных данных');

applyPreset(db, number, DEFAULT_DEMO_PRESET);
console.log(
  `Демо-данные готовы: заявка №${number}, состояние «${DEFAULT_DEMO_PRESET.title}», база ${config.dbPath}`,
);
db.close();

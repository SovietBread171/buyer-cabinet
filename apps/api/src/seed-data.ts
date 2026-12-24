import fs from 'node:fs';
import path from 'node:path';
import { lineTotalKopecks, type OrderRecord } from '@buyer-cabinet/shared';
import { config } from './config';

/**
 * Демонстрационный аналог для позиции 10 («Тройник DN160/110 45°»), которая
 * в учебных данных ожидает подбора. Нужен только для демо-состояний, где
 * подобраны все 10 позиций: иначе нельзя показать, как ведёт себя интерфейс
 * при готовом предложении. Цена условная — в учебных данных её нет.
 */
export const DEMO_CANDIDATE = {
  supplierName: 'Тройник ПВХ для наружной канализации DN160/110, 45°',
  supplierSku: 'DEMO-010',
  unitPriceKopecks: 124000,
  shippingEta: '5-7 рабочих дней после оплаты',
} as const;

/** Читает учебные данные из materials/order.json и проверяет их целостность. */
export function readMaterialsOrder(): OrderRecord {
  const file = path.join(config.materialsDir, 'order.json');
  if (!fs.existsSync(file)) {
    throw new Error(`Не найден файл учебных данных: ${file}`);
  }
  const record = JSON.parse(fs.readFileSync(file, 'utf8')) as OrderRecord;
  assertOrderIntegrity(record);
  return record;
}

/**
 * Проверки, которые не дают прототипу показывать покупателю неверные суммы:
 * считаем всё заново из количества и цены и сверяем с учебными данными.
 */
export function assertOrderIntegrity(record: OrderRecord): void {
  const problems: string[] = [];

  if (record.items.length !== 10) {
    problems.push(`Ожидалось 10 позиций, получено ${record.items.length}`);
  }

  const matched = record.items.filter((item) => item.status === 'matched');
  const pending = record.items.filter((item) => item.status === 'pending');

  if (matched.length !== 9 || pending.length !== 1) {
    problems.push(`Ожидалось 9 подобранных и 1 ожидающая позиция, получено ${matched.length} и ${pending.length}`);
  }

  let total = 0;
  for (const item of matched) {
    if (item.unitPriceKopecks === null) {
      problems.push(`Позиция №${item.id} помечена как подобранная, но без цены`);
      continue;
    }
    const computed = lineTotalKopecks(item.quantity, item.unitPriceKopecks);
    if (item.lineTotalKopecks !== computed) {
      problems.push(
        `Позиция №${item.id}: сумма в данных ${item.lineTotalKopecks} ≠ ${item.quantity} × ${item.unitPriceKopecks} = ${computed}`,
      );
    }
    total += computed;
  }

  if (record.totalKopecks !== undefined && total !== record.totalKopecks) {
    problems.push(`Итог в данных ${record.totalKopecks} ≠ сумме подобранных позиций ${total}`);
  }

  for (const item of pending) {
    if (
      item.unitPriceKopecks !== null ||
      item.lineTotalKopecks !== null ||
      item.supplierName !== null
    ) {
      problems.push(`Позиция №${item.id} ожидает подбора, но содержит цену или товар поставщика`);
    }
  }

  if (problems.length > 0) {
    throw new Error(`Учебные данные не прошли проверку:\n - ${problems.join('\n - ')}`);
  }
}

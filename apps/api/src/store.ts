import {
  DEFAULT_STAGE,
  STAGE_META,
  lineTotalKopecks,
  validateStage,
  type OrderItemRecord,
  type OrderRecord,
  type Stage,
} from '@buyer-cabinet/shared';
import { withTransaction, type Db } from './db';
import { DEMO_CANDIDATE, readMaterialsOrder } from './seed-data';

export interface LoadedOrder {
  record: OrderRecord;
  stage: Stage;
  createdAt: string;
  updatedAt: string;
  notificationsReadAt: string | null;
  paymentConfirmedAt: string | null;
}

interface OrderRow {
  number: string;
  currency: string;
  payment_status_source: string;
  payer_json: string;
  invoice_number: string;
  invoice_is_training: number;
  invoice_note: string | null;
  stage: string;
  notifications_read_at: string | null;
  payment_confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ItemRow {
  id: number;
  client_name: string;
  supplier_name: string | null;
  supplier_sku: string | null;
  quantity: number;
  unit: string;
  unit_price_kopecks: number | null;
  shipping_eta: string | null;
  status: string;
  offer_supplier_name: string | null;
  offer_supplier_sku: string | null;
  offer_unit_price_kopecks: number | null;
  offer_shipping_eta: string | null;
}

export function loadOrder(db: Db, number: string): LoadedOrder | null {
  const row = db.prepare('SELECT * FROM orders WHERE number = ?').get(number) as
    | OrderRow
    | undefined;
  if (!row) return null;

  const items = db
    .prepare('SELECT * FROM order_items WHERE order_number = ? ORDER BY id')
    .all(number) as unknown as ItemRow[];

  const record: OrderRecord = {
    number: row.number,
    currency: 'RUB',
    paymentStatus: row.payment_status_source,
    payer: JSON.parse(row.payer_json) as OrderRecord['payer'],
    invoice: {
      number: row.invoice_number,
      filename: `invoice-${row.invoice_number}.pdf`,
      isTraining: row.invoice_is_training === 1,
      note: row.invoice_note ?? undefined,
    },
    items: items.map(toItemRecord),
  };

  return {
    record,
    stage: row.stage as Stage,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    notificationsReadAt: row.notifications_read_at ?? null,
    paymentConfirmedAt: row.payment_confirmed_at ?? null,
  };
}

function toItemRecord(row: ItemRow): OrderItemRecord {
  // Сумма по строке не хранится в БД: считаем её из количества и цены.
  const lineTotal =
    row.status === 'matched' && row.unit_price_kopecks !== null
      ? lineTotalKopecks(row.quantity, row.unit_price_kopecks)
      : null;

  return {
    id: row.id,
    clientName: row.client_name,
    supplierName: row.supplier_name,
    supplierSku: row.supplier_sku,
    quantity: row.quantity,
    unit: row.unit,
    unitPriceKopecks: row.unit_price_kopecks,
    lineTotalKopecks: lineTotal,
    shippingEta: row.shipping_eta,
    status: row.status === 'matched' ? 'matched' : 'pending',
    offer: {
      supplierName: row.offer_supplier_name,
      supplierSku: row.offer_supplier_sku,
      unitPriceKopecks: row.offer_unit_price_kopecks,
      shippingEta: row.offer_shipping_eta,
    },
  };
}

/**
 * Заполняет базу учебными данными из materials/order.json.
 * Идемпотентно: если заявка уже есть, ничего не меняет.
 */
export function seedOrder(db: Db, now: Date = new Date()): void {
  const record = readMaterialsOrder();
  const existing = db.prepare('SELECT number FROM orders WHERE number = ?').get(record.number);
  if (existing) return;

  // Дата заявки — из демо-сценария (первое событие), чтобы подписи совпадали.
  const createdAt = '2026-12-24T13:06:00+03:00';

  const insertOrder = db.prepare(`
    INSERT INTO orders (number, currency, payment_status_source, payer_json, invoice_number,
      invoice_is_training, invoice_note, stage, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO order_items (order_number, id, client_name, supplier_name, supplier_sku, quantity, unit,
      unit_price_kopecks, shipping_eta, status, offer_supplier_name, offer_supplier_sku,
      offer_unit_price_kopecks, offer_shipping_eta)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  withTransaction(db, () => {
    insertOrder.run(
      record.number,
      record.currency,
      record.paymentStatus,
      JSON.stringify(record.payer),
      record.invoice.number,
      record.invoice.isTraining ? 1 : 0,
      record.invoice.note ?? null,
      DEFAULT_STAGE,
      createdAt,
      createdAt,
    );

    for (const item of record.items) {
      const isPending = item.status === 'pending';
      // В учебных данных у ожидающей позиции нет предложения поставщика.
      // Для демо-этапов, где подобраны все 10 позиций, берём условный аналог
      // из DEMO_CANDIDATE — в учётной системе он был бы настоящим.
      const offer = isPending
        ? {
            supplierName: DEMO_CANDIDATE.supplierName,
            supplierSku: DEMO_CANDIDATE.supplierSku,
            unitPriceKopecks: DEMO_CANDIDATE.unitPriceKopecks,
            shippingEta: DEMO_CANDIDATE.shippingEta,
          }
        : {
            supplierName: item.supplierName,
            supplierSku: item.supplierSku,
            unitPriceKopecks: item.unitPriceKopecks,
            shippingEta: item.shippingEta,
          };

      insertItem.run(
        record.number,
        item.id,
        item.clientName,
        item.supplierName,
        item.supplierSku,
        item.quantity,
        item.unit,
        item.unitPriceKopecks,
        item.shippingEta,
        item.status,
        offer.supplierName,
        offer.supplierSku,
        offer.unitPriceKopecks,
        offer.shippingEta,
      );
    }
  });

  applyStage(db, record.number, DEFAULT_STAGE, now);
}

/**
 * Отмечает уведомления прочитанными: запоминаем время последнего входящего
 * события текущего этапа, чтобы следующее событие снова считалось новым.
 */
export function markNotificationsRead(
  db: Db,
  orderNumber: string,
  readAt: string | null,
  now: Date = new Date(),
): void {
  if (readAt === null) return;
  db.prepare('UPDATE orders SET notifications_read_at = ?, updated_at = ? WHERE number = ?').run(
    readAt,
    now.toISOString(),
    orderNumber,
  );
}

/**
 * Покупатель подтвердил оплату счёта. Деньги при этом не двигаются: компания
 * сверяет поступление, поэтому этап остаётся «Ожидает оплаты».
 */
export function markPaymentConfirmed(db: Db, orderNumber: string, now: Date = new Date()): void {
  db.prepare('UPDATE orders SET payment_confirmed_at = ?, updated_at = ? WHERE number = ?').run(
    now.toISOString(),
    now.toISOString(),
    orderNumber,
  );
}

export interface ApplyStageResult {
  ok: true;
  stage: Stage;
  matchedCount: number;
}

/**
 * Переводит заявку на нужный этап маршрута.
 * В продукте этапы двигает учётная система, здесь — демо-переключатель,
 * чтобы проверяющий увидел все состояния интерфейса.
 */
export function applyStage(
  db: Db,
  orderNumber: string,
  stage: Stage,
  now: Date = new Date(),
): ApplyStageResult {
  const order = loadOrder(db, orderNumber);
  if (!order) throw new Error(`Заявка ${orderNumber} не найдена`);

  const items = db
    .prepare('SELECT * FROM order_items WHERE order_number = ? ORDER BY id')
    .all(orderNumber) as unknown as ItemRow[];

  const matchedCount = STAGE_META[stage].matchedCount;

  // Проверяем состояние до записи: количество подобранных позиций должно
  // соответствовать этапу, иначе покупатель увидит противоречивые данные.
  const violations = validateStage({
    stage,
    items: items.map((item, index) => ({
      status: index < matchedCount ? ('matched' as const) : ('pending' as const),
    })),
  });
  if (violations.length > 0) {
    throw new Error(`Этап «${stage}» не согласован с составом заявки: ${violations.join('; ')}`);
  }

  const updateItem = db.prepare(`
    UPDATE order_items SET status = ?, supplier_name = ?, supplier_sku = ?,
      unit_price_kopecks = ?, shipping_eta = ?
    WHERE order_number = ? AND id = ?
  `);

  withTransaction(db, () => {
    items.forEach((item, index) => {
      const matched = index < matchedCount;
      if (matched) {
        // Предложение поставщика берём из справочной части строки: она
        // сохраняется, даже если позиция успела побывать «в подборе».
        updateItem.run(
          'matched',
          item.offer_supplier_name,
          item.offer_supplier_sku,
          item.offer_unit_price_kopecks,
          item.offer_shipping_eta,
          orderNumber,
          item.id,
        );
      } else {
        // Пока позиция не подобрана, покупателю не показываются ни товар, ни цена.
        updateItem.run('pending', null, null, null, null, orderNumber, item.id);
      }
    });

    // В демо-режиме переход на другой этап сбрасывает отметку о прочтении:
    // на новом этапе у покупателя снова есть новые уведомления.
    // Демо-переключатель: новый этап — новые уведомления и снятое подтверждение оплаты.
    db.prepare(
      `UPDATE orders
         SET stage = ?, notifications_read_at = NULL, payment_confirmed_at = NULL, updated_at = ?
       WHERE number = ?`,
    ).run(stage, now.toISOString(), orderNumber);
  });

  return { ok: true, stage, matchedCount };
}

import {
  DEFAULT_STAGE,
  STAGE_META,
  STAGES,
  lineTotalKopecks,
  type OrderItemRecord,
  type OrderRecord,
  type Stage,
} from '@buyer-cabinet/shared';
import { withTransaction, type Db } from './db';
import { DEMO_CANDIDATE, readMaterialsOrder } from './seed-data';

export interface LoadedOrder {
  record: OrderRecord;
  createdAt: string;
}

/** Состояние посетителя: этап заявки, уведомления, подтверждение оплаты. */
export interface DemoSession {
  id: string;
  stage: Stage;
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
  created_at: string;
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
  offer_supplier_name: string | null;
  offer_supplier_sku: string | null;
  offer_unit_price_kopecks: number | null;
  offer_shipping_eta: string | null;
}

interface SessionRow {
  id: string;
  stage: string;
  notifications_read_at: string | null;
  payment_confirmed_at: string | null;
}

/**
 * Учебные данные заявки. Не меняются: этап заявки хранится в демо-сессии,
 * а состав строки выводится из этапа при сборке представления.
 */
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

  return { record, createdAt: row.created_at };
}

function toItemRecord(row: ItemRow): OrderItemRecord {
  // Сумма по строке не хранится в БД: считаем её из количества и цены.
  const lineTotal =
    row.unit_price_kopecks === null ? null : lineTotalKopecks(row.quantity, row.unit_price_kopecks);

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
    // В учебных данных позиция 10 ждёт подбора, поэтому её предложение
    // лежит только в справочной части — оно нужно на этапах, где подобрано всё.
    status: row.supplier_name === null && row.unit_price_kopecks === null ? 'pending' : 'matched',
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
      invoice_is_training, invoice_note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO order_items (order_number, id, client_name, supplier_name, supplier_sku, quantity, unit,
      unit_price_kopecks, shipping_eta, offer_supplier_name, offer_supplier_sku,
      offer_unit_price_kopecks, offer_shipping_eta)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        offer.supplierName,
        offer.supplierSku,
        offer.unitPriceKopecks,
        offer.shippingEta,
      );
    }
  });

  void now;
}

// --- Демо-сессии -------------------------------------------------------------

/** Состояние посетителя. Первое обращение всегда открывает учебный этап. */
export function getSession(db: Db, sessionId: string, now: Date = new Date()): DemoSession {
  const row = db
    .prepare('SELECT id, stage, notifications_read_at, payment_confirmed_at FROM demo_sessions WHERE id = ?')
    .get(sessionId) as unknown as SessionRow | undefined;

  if (row) {
    return {
      id: row.id,
      stage: row.stage as Stage,
      notificationsReadAt: row.notifications_read_at,
      paymentConfirmedAt: row.payment_confirmed_at,
    };
  }

  const stamp = now.toISOString();
  db.prepare(`
    INSERT INTO demo_sessions (id, order_number, stage, notifications_read_at, payment_confirmed_at,
      created_at, updated_at)
    VALUES (?, ?, ?, NULL, NULL, ?, ?)
  `).run(sessionId, ORDER_NUMBER_PLACEHOLDER, DEFAULT_STAGE, stamp, stamp);

  return {
    id: sessionId,
    stage: DEFAULT_STAGE,
    notificationsReadAt: null,
    paymentConfirmedAt: null,
  };
}

/** Номер заявки в прототипе один; храним его в сессии для полноты модели. */
const ORDER_NUMBER_PLACEHOLDER = '853933';

export function isValidStage(stage: string): stage is Stage {
  return (STAGES as readonly string[]).includes(stage);
}

export function setSessionStage(db: Db, sessionId: string, stage: Stage, now: Date = new Date()): void {
  // Новый этап — новые уведомления и снятое подтверждение оплаты.
  db.prepare(
    `UPDATE demo_sessions
       SET stage = ?, notifications_read_at = NULL, payment_confirmed_at = NULL, updated_at = ?
     WHERE id = ?`,
  ).run(stage, now.toISOString(), sessionId);
}

export function markNotificationsRead(db: Db, sessionId: string, readAt: string | null, now: Date = new Date()): void {
  if (readAt === null) return;
  db.prepare('UPDATE demo_sessions SET notifications_read_at = ?, updated_at = ? WHERE id = ?').run(
    readAt,
    now.toISOString(),
    sessionId,
  );
}

/**
 * Покупатель подтвердил оплату счёта. Деньги при этом не двигаются: компания
 * сверяет поступление, поэтому этап остаётся «Ожидает оплаты».
 */
export function markPaymentConfirmed(db: Db, sessionId: string, now: Date = new Date()): void {
  db.prepare('UPDATE demo_sessions SET payment_confirmed_at = ?, updated_at = ? WHERE id = ?').run(
    now.toISOString(),
    now.toISOString(),
    sessionId,
  );
}

/** Возврат к исходным данным учебной заявки. */
export function resetSession(db: Db, sessionId: string, now: Date = new Date()): void {
  db.prepare(
    `UPDATE demo_sessions
       SET stage = ?, notifications_read_at = NULL, payment_confirmed_at = NULL, updated_at = ?
     WHERE id = ?`,
  ).run(DEFAULT_STAGE, now.toISOString(), sessionId);
}

export { STAGE_META };

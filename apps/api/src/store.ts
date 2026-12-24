import {
  DEFAULT_DEMO_PRESET,
  formatKopecks,
  lineTotalKopecks,
  type DemoPreset,
  type OrderEventRecord,
  type OrderItemRecord,
  type OrderRecord,
  type PaymentState,
  type ProcessingStage,
} from '@buyer-cabinet/shared';
import { withTransaction, type Db } from './db';
import { DEMO_CANDIDATE, readMaterialsOrder } from './seed-data';

export interface LoadedOrder {
  record: OrderRecord;
  stage: ProcessingStage;
  payment: PaymentState;
  createdAt: string;
  updatedAt: string;
  events: OrderEventRecord[];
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
  payment_state: string;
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

interface EventRow {
  id: number;
  at: string;
  kind: string;
  title: string;
  description: string | null;
}

const STEP_MS = 45 * 60 * 1000;

/** Порядок этапов обработки — для проверки «этап уже достигнут». */
const STAGE_ORDER: readonly ProcessingStage[] = [
  'received',
  'matching',
  'needs_clarification',
  'offer_ready',
  'confirmed',
  'shipped',
  'completed',
];

export function loadOrder(db: Db, number: string): LoadedOrder | null {
  const row = db.prepare('SELECT * FROM orders WHERE number = ?').get(number) as
    | OrderRow
    | undefined;
  if (!row) return null;

  const items = db
    .prepare('SELECT * FROM order_items WHERE order_number = ? ORDER BY id')
    .all(number) as unknown as ItemRow[];
  const events = db
    .prepare(
      'SELECT id, at, kind, title, description FROM order_events WHERE order_number = ? ORDER BY at, id',
    )
    .all(number) as unknown as EventRow[];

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
    stage: row.stage as ProcessingStage,
    payment: row.payment_state as PaymentState,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    events: events.map((event) => ({
      id: event.id,
      at: event.at,
      kind: normalizeKind(event.kind),
      title: event.title,
      description: event.description,
    })),
  };
}

function normalizeKind(kind: string): OrderEventRecord['kind'] {
  return kind === 'done' || kind === 'warn' || kind === 'action' ? kind : 'info';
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
  };
}

/**
 * Заполняет базу учебными данными из materials/order.json.
 * Идемпотентно: если заявка уже есть, ничего не меняет.
 */
export function seedOrder(db: Db, now: Date = new Date()): void {
  const number = readMaterialsOrder().number;
  const existing = db.prepare('SELECT number FROM orders WHERE number = ?').get(number);
  if (existing) return;

  const record = readMaterialsOrder();
  const createdAt = new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString();

  const insertOrder = db.prepare(`
    INSERT INTO orders (number, currency, payment_status_source, payer_json, invoice_number,
      invoice_is_training, invoice_note, stage, payment_state, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      DEFAULT_DEMO_PRESET.stage,
      DEFAULT_DEMO_PRESET.payment,
      createdAt,
      createdAt,
    );

    for (const item of record.items) {
      const isPending = item.status === 'pending';
      // В учебных данных у ожидающей позиции нет предложения поставщика.
      // Для демо-состояний, где подобраны все 10 позиций, берём условный
      // аналог из DEMO_CANDIDATE — в учётной системе он был бы настоящим.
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

  applyPreset(db, record.number, DEFAULT_DEMO_PRESET, now);
}

export interface ApplyPresetResult {
  ok: true;
  stage: ProcessingStage;
  payment: PaymentState;
}

/**
 * Переводит заявку в одно из демонстрационных состояний.
 * В реальном продукте переходы делает сотрудник в учётной системе,
 * здесь — только для того, чтобы проверяющий увидел все состояния интерфейса.
 */
export function applyPreset(
  db: Db,
  orderNumber: string,
  preset: DemoPreset,
  now: Date = new Date(),
): ApplyPresetResult {
  const order = loadOrder(db, orderNumber);
  if (!order) throw new Error(`Заявка ${orderNumber} не найдена`);

  const items = db
    .prepare('SELECT * FROM order_items WHERE order_number = ? ORDER BY id')
    .all(orderNumber) as unknown as ItemRow[];

  const updateItem = db.prepare(`
    UPDATE order_items SET status = ?, supplier_name = ?, supplier_sku = ?,
      unit_price_kopecks = ?, shipping_eta = ?
    WHERE order_number = ? AND id = ?
  `);

  const pendingName = items[preset.matchedCount]?.client_name ?? null;

  withTransaction(db, () => {
    items.forEach((item, index) => {
      const matched = index < preset.matchedCount;
      if (matched) {
        // Предложение поставщика берём из справочной части строки: она
        // сохраняется, даже если позиция уже успела побывать «в подборе».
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

    db.prepare('UPDATE orders SET stage = ?, payment_state = ?, updated_at = ? WHERE number = ?').run(
      preset.stage,
      preset.payment,
      now.toISOString(),
      orderNumber,
    );

    replaceEvents(db, orderNumber, preset, order, pendingName, now);
  });

  return { ok: true, stage: preset.stage, payment: preset.payment };
}

interface EventTemplate {
  kind: OrderEventRecord['kind'];
  title: string;
  description: string | null;
}

function replaceEvents(
  db: Db,
  orderNumber: string,
  preset: DemoPreset,
  order: LoadedOrder,
  pendingName: string | null,
  now: Date,
): void {
  db.prepare('DELETE FROM order_events WHERE order_number = ?').run(orderNumber);

  const totalCount = order.record.items.length;
  const matchedItems = order.record.items.slice(0, preset.matchedCount);
  const totalKopecks = matchedItems.reduce(
    (sum, item) => sum + (item.unitPriceKopecks ?? 0) * item.quantity,
    0,
  );

  const templates: EventTemplate[] = [
    {
      kind: 'done',
      title: 'Заявка получена',
      description: `Заявка №${orderNumber} зарегистрирована: ${totalCount} позиций переданы менеджеру.`,
    },
  ];

  const reached = (stage: ProcessingStage) =>
    preset.stage !== 'canceled' && STAGE_ORDER.indexOf(preset.stage) >= STAGE_ORDER.indexOf(stage);

  if (preset.matchedCount > 0 || preset.stage !== 'received') {
    templates.push({
      kind: 'info',
      title: 'Начат подбор товаров',
      description: 'Менеджер сверяет позиции заявки с номенклатурой поставщиков, фиксирует цены и сроки отгрузки.',
    });
  }

  if (preset.matchedCount > 0) {
    templates.push({
      kind: 'done',
      title: `Подобрано ${preset.matchedCount} из ${totalCount} позиций`,
      description:
        preset.matchedCount < totalCount && pendingName
          ? `Позиция «${pendingName}» ещё в работе.`
          : 'Все позиции оценены, цены и сроки зафиксированы.',
    });
  }

  if (preset.payment === 'provisional') {
    templates.push({
      kind: 'info',
      title: `Сформирован предварительный счёт ${order.record.invoice.number}`,
      description: `Сумма по подобранным позициям — ${formatKopecks(totalKopecks)}. Оплачивать счёт пока не нужно: он изменится после подбора оставшихся позиций.`,
    });
  }

  if (preset.stage === 'needs_clarification') {
    templates.push({
      kind: 'warn',
      title: 'Нужно решение покупателя',
      description: pendingName
        ? `Позицию «${pendingName}» не удалось подобрать однозначно.`
        : 'Часть позиций требует уточнения.',
    });
  }

  if (reached('offer_ready') && preset.stage !== 'needs_clarification') {
    templates.push({
      kind: 'info',
      title: `Предложение готово, счёт ${order.record.invoice.number} окончательный`,
      description: `Итог по всем позициям — ${formatKopecks(totalKopecks)}.`,
    });
  }

  if (reached('confirmed')) {
    templates.push({
      kind: 'done',
      title: 'Предложение подтверждено покупателем',
      description: 'Заявка принята в работу: комплектуем товар.',
    });
  }

  if (preset.payment === 'paid' || preset.payment === 'refunded') {
    templates.push({
      kind: 'done',
      title: 'Оплата получена',
      description: 'Деньги поступили, заказ передан на сборку.',
    });
  }

  if (reached('shipped')) {
    templates.push({
      kind: 'done',
      title: 'Заказ отгружен',
      description: 'Груз передан в доставку.',
    });
  }

  if (reached('completed')) {
    templates.push({
      kind: 'done',
      title: 'Заказ доставлен',
      description: 'Заявка закрыта. Документы остаются доступны в кабинете.',
    });
  }

  const insert = db.prepare(
    'INSERT INTO order_events (order_number, at, kind, title, description) VALUES (?, ?, ?, ?, ?)',
  );
  const firstAt = now.getTime() - (templates.length - 1) * STEP_MS;
  templates.forEach((template, index) => {
    insert.run(
      orderNumber,
      new Date(firstAt + index * STEP_MS).toISOString(),
      template.kind,
      template.title,
      template.description,
    );
  });
}

import { describe, expect, it } from 'vitest';
import orderFixture from '../../../materials/order.json';
import { lineTotalKopecks } from './money';
import type { OrderRecord } from './types';
import { buildOrderView } from './view';

const CREATED_AT = '2026-12-24T06:12:00.000Z';

/** Учебные данные как есть: 9 позиций подобраны, одна ожидает подбора. */
function baseRecord(): OrderRecord {
  return structuredClone(orderFixture) as unknown as OrderRecord;
}

/** Тот же заказ, но все 10 позиций подобраны (цена 10-й — демонстрационная). */
function fullyMatchedRecord(): OrderRecord {
  const record = baseRecord();
  const pending = record.items.find((item) => item.id === 10);
  if (!pending) throw new Error('В учебных данных нет позиции 10');
  pending.supplierName = 'Тройник ПВХ для наружной канализации DN160/110, 45°';
  pending.supplierSku = 'DEMO-010';
  pending.unitPriceKopecks = 124000;
  pending.lineTotalKopecks = lineTotalKopecks(pending.quantity, 124000);
  pending.shippingEta = '5-7 рабочих дней после оплаты';
  pending.status = 'matched';
  return record;
}

describe('данные учебной заявки', () => {
  it('сумма по подобранным позициям равна 131 786,00 ₽', () => {
    const record = baseRecord();
    const total = record.items
      .filter((item) => item.status === 'matched')
      .reduce((sum, item) => sum + lineTotalKopecks(item.quantity, item.unitPriceKopecks!), 0);
    expect(total).toBe(13178600);
    expect(total).toBe(orderFixture.totalKopecks);
  });

  it('сумма каждой строки равна количеству × цене', () => {
    for (const item of baseRecord().items) {
      if (item.status !== 'matched') continue;
      expect(lineTotalKopecks(item.quantity, item.unitPriceKopecks!)).toBe(item.lineTotalKopecks);
    }
  });

  it('у неподобранной позиции нет цены и она не попадает в итог', () => {
    const view = buildOrderView({
      record: baseRecord(),
      stage: 'matching',
      payment: 'provisional',
      createdAt: CREATED_AT,
      events: [],
    });
    const pending = view.items.find((item) => item.id === 10)!;
    expect(pending.status).toBe('pending');
    expect(pending.supplier).toBeNull();
    expect(pending.unitPriceKopecks).toBeNull();
    expect(pending.lineTotalKopecks).toBeNull();
    expect(view.totals.totalKopecks).toBe(13178600);
  });
});

describe('представление заявки для покупателя', () => {
  it('базовое состояние: 9 из 10, предварительный счёт, действий не требуется', () => {
    const view = buildOrderView({
      record: baseRecord(),
      stage: 'matching',
      payment: 'provisional',
      createdAt: CREATED_AT,
      events: [],
    });

    expect(view.number).toBe('853933');
    expect(view.totals.matchedCount).toBe(9);
    expect(view.totals.pendingCount).toBe(1);
    expect(view.totals.totalKopecks).toBe(13178600);
    expect(view.totals.isFinal).toBe(false);
    expect(view.totals.caption).toBe('Итог по 9 позициям из 10');
    expect(view.totals.pendingNote).toContain('Тройник DN160/110 45°');
    expect(view.totals.changeNote).toContain('Итог ещё изменится');
    expect(view.totals.shippingEta).toBe('5-7 рабочих дней после оплаты');
    expect(view.totals.shippingNote).not.toBeNull();

    expect(view.action.kind).toBe('none');
    expect(view.action.required).toBe(false);

    expect(view.payment.state).toBe('provisional');
    expect(view.payment.isPreliminary).toBe(true);
    expect(view.invoice.available).toBe(true);
    expect(view.invoice.preliminary).toBe(true);
    expect(view.invoice.path).toBe('/api/orders/853933/invoice.pdf');

    expect(view.processing.stage).toBe('matching');
    expect(view.processing.steps.map((step) => step.state)).toEqual([
      'done',
      'current',
      'todo',
      'todo',
      'todo',
      'todo',
    ]);
    expect(view.demo.currentKey).toBe('matching');
  });

  it('предложение готово: 10 из 10, итог окончательный, требуется подтверждение', () => {
    const view = buildOrderView({
      record: fullyMatchedRecord(),
      stage: 'offer_ready',
      payment: 'awaiting_payment',
      createdAt: CREATED_AT,
      events: [],
    });

    expect(view.totals.matchedCount).toBe(10);
    expect(view.totals.pendingCount).toBe(0);
    expect(view.totals.totalKopecks).toBe(13674600);
    expect(view.totals.isFinal).toBe(true);
    expect(view.totals.pendingNote).toBeNull();
    expect(view.totals.changeNote).toBeNull();
    expect(view.action.kind).toBe('confirm');
    expect(view.action.required).toBe(true);
    expect(view.invoice.preliminary).toBe(false);
    // Сроки по позициям разные, поэтому показываем ориентир по самому длинному.
    expect(view.totals.shippingEta).toBe('5-7 рабочих дней после оплаты');
    expect(view.totals.shippingNote).toContain('самый длинный');
  });

  it('оплата ожидается только после подтверждения и только по окончательному счёту', () => {
    const view = buildOrderView({
      record: fullyMatchedRecord(),
      stage: 'confirmed',
      payment: 'awaiting_payment',
      createdAt: CREATED_AT,
      events: [],
    });
    expect(view.action.kind).toBe('pay');
    expect(view.action.description).toContain('DEMO-853933');
    expect(view.processing.steps.map((step) => step.state)).toEqual([
      'done',
      'done',
      'done',
      'current',
      'todo',
      'todo',
    ]);
  });

  it('после оплаты покупателю ничего не нужно делать', () => {
    const view = buildOrderView({
      record: fullyMatchedRecord(),
      stage: 'confirmed',
      payment: 'paid',
      createdAt: CREATED_AT,
      events: [],
    });
    expect(view.action.required).toBe(false);
    expect(view.payment.state).toBe('paid');
  });

  it('в состоянии «заявка получена» счёта ещё нет', () => {
    const record = baseRecord();
    for (const item of record.items) {
      item.status = 'pending';
      item.supplierName = null;
      item.supplierSku = null;
      item.unitPriceKopecks = null;
      item.lineTotalKopecks = null;
      item.shippingEta = null;
    }
    const view = buildOrderView({
      record,
      stage: 'received',
      payment: 'not_issued',
      createdAt: CREATED_AT,
      events: [],
    });
    expect(view.totals.totalKopecks).toBe(0);
    expect(view.totals.isFinal).toBe(false);
    expect(view.invoice.available).toBe(false);
    expect(view.invoice.path).toBeNull();
    expect(view.invoice.unavailableReason).not.toBeNull();
    expect(view.action.kind).toBe('none');
  });

  it('ветка уточнения показывает проблему как задачу покупателю, а не как ошибку', () => {
    const view = buildOrderView({
      record: baseRecord(),
      stage: 'needs_clarification',
      payment: 'provisional',
      createdAt: CREATED_AT,
      events: [],
    });
    expect(view.processing.branch).not.toBeNull();
    expect(view.processing.branch?.title).toContain('позиции 10');
    expect(view.action.kind).toBe('clarify');
    expect(view.action.required).toBe(true);
  });
});

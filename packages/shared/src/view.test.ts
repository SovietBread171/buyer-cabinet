import { describe, expect, it } from 'vitest';
import orderFixture from '../../../materials/order.json';
import { formatMoney, lineTotalKopecks } from './money';
import { SCENARIO_BATCHES, SCENARIO_EVENTS, SCENARIO_REPLY } from './scenario';
import type { OrderRecord } from './types';
import { buildOrderView, formatDateLong, formatWhen } from './view';

const CREATED_AT = '2026-12-24T13:06:00+03:00';

/** Учебные данные как есть: 9 позиций подобраны, одна ожидает подбора. */
function baseRecord(): OrderRecord {
  return structuredClone(orderFixture) as unknown as OrderRecord;
}

/**
 * Заявка с подобранной десятой позицией — так её отдаёт API на этапах
 * с полностью подобранным составом (цена 10-й позиции условная, DEMO-010).
 */
function fullyMatchedRecord(): OrderRecord {
  const record = baseRecord();
  const pending = record.items.find((item) => item.id === 10)!;
  pending.supplierName = 'Тройник ПВХ для наружной канализации DN160/110, 45°';
  pending.supplierSku = 'DEMO-010';
  pending.unitPriceKopecks = 124000;
  pending.lineTotalKopecks = lineTotalKopecks(pending.quantity, 124000);
  pending.shippingEta = '5-7 рабочих дней после оплаты';
  pending.status = 'matched';
  return record;
}

describe('данные учебной заявки', () => {
  it('сумма по подобранным позициям равна 131 786 ₽', () => {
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

  it('всего 106 штук по 10 позициям', () => {
    const total = baseRecord().items.reduce((sum, item) => sum + item.quantity, 0);
    expect(total).toBe(106);
  });
});

describe('состояние «подбираем товары» — 9 из 10', () => {
  const view = buildOrderView({ record: baseRecord(), stage: 'matching', createdAt: CREATED_AT });

  it('итог считается только по подобранным позициям', () => {
    expect(view.matchedCount).toBe(9);
    expect(view.pendingCount).toBe(1);
    expect(view.totalKopecks).toBe(13178600);
    expect(view.totalLabel).toBe('131\u00a0786\u00a0₽');
    expect(view.summaryLabel).toBe('За 9 позиций');
    expect(view.amountLabel).toBe('131\u00a0786\u00a0₽');
    expect(view.countLabel).toBe('Подобрано 9 из 10');
  });

  it('неподобранная позиция показана как «в подборе», без цены', () => {
    const pending = view.items.find((item) => item.id === 10)!;
    expect(pending.matched).toBe(false);
    expect(pending.name).toBe('Тройник DN160/110 45°');
    expect(pending.positionLabel).toBe('Позиция 10');
    expect(pending.priceLabel).toBe('—');
    expect(pending.totalLabel).toBe('—');
    expect(pending.deliveryValue).toBe('Уточняется');
    expect(pending.smallLabel).toBe('В подборе');
  });

  it('подобранная позиция показывает товар поставщика, запрос и артикул', () => {
    const first = view.items[0]!;
    expect(first.name).toBe('Труба ПВХ Sinikon DN110×3,2 SN4, 3000 мм');
    expect(first.request).toBe('Труба НПВХ для наружной канализации SN4 Ду110, 3 м');
    expect(first.smallLabel).toBe('Запрос · Труба НПВХ для наружной канализации SN4 Ду110, 3 м');
    expect(first.positionLabel).toBe('DEMO-001');
    expect(first.priceLabel).toBe('2\u00a0038\u00a0₽');
    expect(first.totalLabel).toBe('16\u00a0304\u00a0₽');
  });

  it('позиции разложены по двум поставкам согласно срокам отгрузки', () => {
    expect(view.items.slice(0, 7).every((item) => item.batchIndex === 0)).toBe(true);
    expect(view.items.slice(7).every((item) => item.batchIndex === 1)).toBe(true);
    expect(view.batches.map((batch) => batch.day)).toEqual(['30 декабря', '12 января']);
    expect(view.batches.map((batch) => batch.state)).toEqual(['По плану', 'По плану']);
    expect(view.batches[0]!.dayLong).toBe('30 декабря 2026');
    expect(view.batches[1]!.dayLong).toBe('12 января 2027');
  });

  it('маршрут: пройдено — заявка и подбор, дальше согласование', () => {
    expect(view.route.map((step) => step.label)).toEqual([
      'Заявка',
      'Подбор',
      'Согласование',
      'Оплата',
      'Сборка №1',
      '1-я поставка',
      '2-я поставка',
      'Получено',
    ]);
    expect(view.route.map((step) => step.state)).toEqual([
      'passed',
      'present',
      'future',
      'future',
      'future',
      'future',
      'future',
      'future',
    ]);
    expect(view.route[0]!.stamp).toBe('24 дек · 13:06');
    expect(view.route[1]!.stamp).toBe('Сейчас');
    expect(view.route[5]!.stamp).toBe('План · 30 дек');
    expect(view.route[6]!.stamp).toBe('План · 12 янв');
  });

  it('хронология содержит два события и не содержит будущих', () => {
    expect(view.history).toHaveLength(2);
    expect(view.history[0]!.title).toBe('Подбираем товары');
    expect(view.history[1]!.title).toBe('Заявка получена');
  });

  it('счёт предварительный, покупателю ничего не нужно делать', () => {
    expect(view.invoice.kind).toBe('Предварительный');
    expect(view.invoice.version).toBe(1);
    expect(view.invoice.downloadName).toBe('DEMO-853933-v1.pdf');
    expect(view.invoice.available).toBe(true);
    expect(view.action.visible).toBe(false);
    expect(view.notice).toBeNull();
    expect(view.payment.state).toBe('provisional');
  });
});

describe('этап уточнения', () => {
  const view = buildOrderView({ record: baseRecord(), stage: 'clarification', createdAt: CREATED_AT });

  it('просит решение по позиции 10 и подсвечивает бейдж', () => {
    expect(view.badgeAttention).toBe(true);
    expect(view.notice).toEqual({
      visible: true,
      title: 'Позиция 10',
      text: 'Подойдёт тройник DN160/110, 45°?',
      itemId: 10,
    });
    const pending = view.items.find((item) => item.id === 10)!;
    expect(pending.smallLabel).toBe('Требуется уточнение');
    expect(pending.clarifying).toBe(true);
  });

  it('в маршруте появляется этап «Уточнение»', () => {
    expect(view.route.map((step) => step.label)).toContain('Уточнение');
    expect(view.route[2]!.state).toBe('present');
  });
});

describe('предложение готово — все 10 позиций', () => {
  const view = buildOrderView({ record: fullyMatchedRecord(), stage: 'offer_ready', createdAt: CREATED_AT });

  it('итог 136 746 ₽ и кнопка подтверждения', () => {
    expect(view.matchedCount).toBe(10);
    expect(view.pendingCount).toBe(0);
    expect(view.totalKopecks).toBe(13674600);
    expect(view.totalLabel).toBe('136\u00a0746\u00a0₽');
    expect(view.action.visible).toBe(true);
    expect(view.action.label).toBe('Подтвердить предложение');
    expect(view.invoice.kind).toBe('Предварительный');
    expect(view.invoice.version).toBe(2);
  });

  it('в хронологии появляется ответ покупателя', () => {
    expect(view.history).toHaveLength(5);
    const reply = view.history.find((entry) => entry.title === SCENARIO_REPLY.title);
    expect(reply).toBeDefined();
  });
});

describe('оплата и поставки', () => {
  it('«Ожидает оплаты»: счёт окончательный, но ещё не оплачен', () => {
    const view = buildOrderView({ record: fullyMatchedRecord(), stage: 'awaiting_payment', createdAt: CREATED_AT });
    expect(view.invoice.kind).toBe('Окончательный');
    expect(view.invoice.version).toBe(3);
    expect(view.payment.state).toBe('awaiting_payment');
    // На этом этапе сводка читается как требование оплаты, а не как «Итого».
    expect(view.summaryLabel).toBe('К оплате');
    // Кнопки «оплатить» нет: оплата идёт по реквизитам, в интерфейсе — инструкция.
    expect(view.action.visible).toBe(false);
    expect(view.payment.dueLabel).toBe('25 декабря 2026');
    expect(view.payment.recipient.inn).toBe('0000000001');
    expect(view.payment.purpose).toBe('Оплата счёта № DEMO-853933');
    expect(view.payment.steps).toHaveLength(3);
    expect(view.payment.confirmed).toBe(false);
  });

  it('«Заказ собирают»: оплачено, первая поставка на сборке', () => {
    const view = buildOrderView({ record: fullyMatchedRecord(), stage: 'assembly', createdAt: CREATED_AT });
    expect(view.summaryLabel).toBe('Оплачено');
    expect(view.payment.state).toBe('paid');
    expect(view.invoice.kind).toBe('Оплачен');
    expect(view.invoice.version).toBe(3);
    expect(view.batches.map((batch) => batch.state)).toEqual(['На сборке', 'По плану']);
    expect(view.countLabel).toBe('10 позиций · 106 шт.');
  });

  it('первая поставка в пути, вторая ещё по плану', () => {
    const view = buildOrderView({ record: fullyMatchedRecord(), stage: 'transit_1', createdAt: CREATED_AT });
    expect(view.batches.map((batch) => batch.state)).toEqual(['В пути', 'По плану']);
    expect(view.route[6]!.stamp).toBe('В пути');
  });

  it('первая поставка получена: у её позиций подпись «Доставлено»', () => {
    const view = buildOrderView({ record: fullyMatchedRecord(), stage: 'delivered_1', createdAt: CREATED_AT });
    expect(view.batches.map((batch) => batch.state)).toEqual(['Получено', 'На сборке']);
    expect(view.items[0]!.deliveryLabel).toBe('Доставлено');
    expect(view.items[9]!.deliveryLabel).toBe('Доставка');
    // На этом этапе появляется вторая сборка.
    expect(view.route.map((step) => step.label)).toContain('Сборка №2');
    expect(view.mobileStage.title).toBe('Собираем вторую поставку');
  });

  it('доставлено: все этапы пройдены, заголовок «Заказ доставлен»', () => {
    const view = buildOrderView({ record: fullyMatchedRecord(), stage: 'delivered', createdAt: CREATED_AT });
    expect(view.progressTitle).toBe('Заказ доставлен');
    expect(view.route.every((step) => step.state === 'passed')).toBe(true);
    expect(view.batches.map((batch) => batch.state)).toEqual(['Получено', 'Получено']);
    expect(view.route).toHaveLength(10);
  });
});

describe('состояние «заявка получена»', () => {
  const view = buildOrderView({ record: baseRecord(), stage: 'received', createdAt: CREATED_AT });

  it('ничего не подобрано, счёта нет', () => {
    expect(view.matchedCount).toBe(0);
    expect(view.totalKopecks).toBe(0);
    expect(view.amountLabel).toBe('В расчёте');
    expect(view.countLabel).toBe('10 позиций');
    expect(view.invoice.available).toBe(false);
    expect(view.payment.state).toBe('not_issued');
    expect(view.items.every((item) => !item.matched)).toBe(true);
  });

  it('у поставок нет плановой подписи, пока подбор не начат', () => {
    expect(view.route[5]!.stamp).toBe('');
    expect(view.route[6]!.stamp).toBe('');
  });
});

describe('вспомогательные форматы', () => {
  it('деньги без копеек и с неразрывным пробелом', () => {
    expect(formatMoney(13178600)).toBe('131\u00a0786\u00a0₽');
    expect(formatMoney(203800)).toBe('2\u00a0038\u00a0₽');
    expect(formatMoney(90500)).toBe('905\u00a0₽');
    expect(formatMoney(0)).toBe('0\u00a0₽');
  });

  it('время события и дата заявки', () => {
    expect(formatWhen('2026-12-24T13:06')).toBe('24 дек · 13:06');
    expect(formatDateLong('2026-12-24T13:06')).toBe('24 декабря 2026');
    expect(formatDateLong(SCENARIO_BATCHES[1]!.iso)).toBe('12 января 2027');
  });

  it('демо-сценарий содержит 10 состояний', () => {
    const view = buildOrderView({ record: baseRecord(), stage: 'matching', createdAt: CREATED_AT });
    expect(view.demo.scenarios).toHaveLength(10);
    expect(view.demo.scenarios.map((scenario) => scenario.title)).toEqual(
      SCENARIO_EVENTS.map((event) => event.title),
    );
  });
});

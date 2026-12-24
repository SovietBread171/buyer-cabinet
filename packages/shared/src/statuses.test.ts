import { describe, expect, it } from 'vitest';
import orderFixture from '../../../materials/order.json';
import { SCENARIO_EVENTS } from './scenario';
import { STAGES, STAGE_META, paymentForStage, validateStage } from './statuses';

function itemsWithMatched(matchedCount: number) {
  return Array.from({ length: 10 }, (_, index) => ({
    status: index < matchedCount ? ('matched' as const) : ('pending' as const),
  }));
}

describe('маршрут заявки', () => {
  it('десять этапов, названия совпадают с событиями сценария', () => {
    expect(STAGES).toHaveLength(10);
    expect(STAGES.map((stage) => STAGE_META[stage].title)).toEqual(
      SCENARIO_EVENTS.map((event) => event.title),
    );
  });

  it('каждый этап согласован с составом заявки', () => {
    for (const stage of STAGES) {
      const meta = STAGE_META[stage];
      expect(validateStage({ stage, items: itemsWithMatched(meta.matchedCount) }), stage).toEqual([]);
    }
  });

  it('расхождение этапа и состава ловится', () => {
    const violations = validateStage({ stage: 'offer_ready', items: itemsWithMatched(9) });
    expect(violations.join(' ')).toContain('подобрано 10 позиций, а в заявке 9');
  });

  it('состояние оплаты выводится из этапа', () => {
    expect(paymentForStage('received')).toBe('not_issued');
    expect(paymentForStage('matching')).toBe('provisional');
    expect(paymentForStage('clarification')).toBe('provisional');
    expect(paymentForStage('offer_ready')).toBe('provisional');
    expect(paymentForStage('awaiting_payment')).toBe('awaiting_payment');
    expect(paymentForStage('assembly')).toBe('paid');
    expect(paymentForStage('delivered')).toBe('paid');
  });

  it('учебные данные соответствуют этапу «подбираем товары»', () => {
    const violations = validateStage({
      stage: 'matching',
      items: orderFixture.items.map((item) => ({ status: item.status as 'matched' | 'pending' })),
    });
    expect(violations).toEqual([]);
  });

  it('счёт не выставляется, пока ничего не подобрано', () => {
    expect(STAGE_META.received.matchedCount).toBe(0);
    expect(STAGE_META.received.payment).toBe('not_issued');
  });
});

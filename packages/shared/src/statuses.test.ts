import { describe, expect, it } from 'vitest';
import { DEMO_PRESETS } from './demo';
import orderFixture from '../../../materials/order.json';
import {
  canTransitionPayment,
  canTransitionProcessing,
  validateOrderState,
  type ProcessingStage,
} from './statuses';

const TOTAL_ITEMS = 10;

function itemsForMatchedCount(matchedCount: number) {
  return Array.from({ length: TOTAL_ITEMS }, (_, index) => ({
    status: index < matchedCount ? ('matched' as const) : ('pending' as const),
  }));
}

describe('стейт-машина статусов', () => {
  it('каждый демо-пресет — корректное состояние заявки', () => {
    for (const preset of DEMO_PRESETS) {
      const violations = validateOrderState({
        stage: preset.stage,
        payment: preset.payment,
        items: itemsForMatchedCount(preset.matchedCount),
      });
      expect(violations, `пресет ${preset.key}`).toEqual([]);
    }
  });

  it('окончательный счёт запрещён, пока есть неподобранные позиции', () => {
    const violations = validateOrderState({
      stage: 'offer_ready',
      payment: 'awaiting_payment',
      items: itemsForMatchedCount(9),
    });
    expect(violations.join(' ')).toContain('неподобранные позиции');
  });

  it('нельзя уйти в работу без окончательного счёта', () => {
    const violations = validateOrderState({
      stage: 'confirmed',
      payment: 'provisional',
      items: itemsForMatchedCount(10),
    });
    expect(violations.length).toBeGreaterThan(0);
  });

  it('предварительный счёт допустим только во время подбора', () => {
    expect(
      validateOrderState({ stage: 'matching', payment: 'provisional', items: itemsForMatchedCount(9) }),
    ).toEqual([]);
    expect(
      validateOrderState({ stage: 'shipped', payment: 'provisional', items: itemsForMatchedCount(10) })
        .length,
    ).toBeGreaterThan(0);
  });

  it('разрешённые переходы процесса', () => {
    expect(canTransitionProcessing('received', 'matching')).toBe(true);
    expect(canTransitionProcessing('matching', 'offer_ready')).toBe(true);
    expect(canTransitionProcessing('matching', 'needs_clarification')).toBe(true);
    expect(canTransitionProcessing('offer_ready', 'confirmed')).toBe(true);
    expect(canTransitionProcessing('confirmed', 'shipped')).toBe(true);
    expect(canTransitionProcessing('shipped', 'completed')).toBe(true);

    expect(canTransitionProcessing('received', 'shipped')).toBe(false);
    expect(canTransitionProcessing('completed', 'matching')).toBe(false);
    expect(canTransitionProcessing('matching', 'completed')).toBe(false);
  });

  it('разрешённые переходы оплаты', () => {
    expect(canTransitionPayment('not_issued', 'provisional')).toBe(true);
    expect(canTransitionPayment('provisional', 'awaiting_payment')).toBe(true);
    expect(canTransitionPayment('awaiting_payment', 'paid')).toBe(true);
    expect(canTransitionPayment('paid', 'refunded')).toBe(true);

    expect(canTransitionPayment('paid', 'awaiting_payment')).toBe(false);
    expect(canTransitionPayment('not_issued', 'paid')).toBe(false);
  });

  it('состояние из учебных данных (9 из 10, счёт не оплачен) корректно', () => {
    const violations = validateOrderState({
      stage: 'matching',
      payment: 'provisional',
      items: orderFixture.items.map((item) => ({ status: item.status as 'matched' | 'pending' })),
    });
    expect(violations).toEqual([]);
  });

  it('список этапов обработки не содержит этапов оплаты', () => {
    const stages: ProcessingStage[] = ['received', 'matching', 'offer_ready', 'confirmed', 'shipped', 'completed'];
    for (const stage of stages) {
      expect(['paid', 'unpaid', 'awaiting_payment']).not.toContain(stage);
    }
  });
});

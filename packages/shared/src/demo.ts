import type { PaymentState, ProcessingStage } from './statuses';

/**
 * Демонстрационные состояния заявки.
 *
 * В прототипе заказ один, но интерфейс должен быть проверен во всех
 * ключевых состояниях. Пресет — это пара «этап обработки + состояние оплаты»
 * плюс количество подобранных позиций.
 */
export interface DemoPreset {
  key: string;
  title: string;
  hint: string;
  stage: ProcessingStage;
  payment: PaymentState;
  /** Сколько из 10 позиций подобрано в этом состоянии. */
  matchedCount: number;
  isDefault?: boolean;
}

export const DEMO_PRESETS: readonly DemoPreset[] = [
  {
    key: 'received',
    title: 'Заявка получена',
    hint: 'Ничего ещё не подобрано, счёта нет. Покупателю ничего не нужно делать.',
    stage: 'received',
    payment: 'not_issued',
    matchedCount: 0,
  },
  {
    key: 'matching',
    title: 'Подбираем товары — 9 из 10',
    hint: 'Исходное состояние учебных данных: 9 позиций оценены, одна ожидает подбора, счёт предварительный.',
    stage: 'matching',
    payment: 'provisional',
    matchedCount: 9,
    isDefault: true,
  },
  {
    key: 'clarification',
    title: 'Нужно уточнение по позиции',
    hint: 'Ветка с действием покупателя: позицию 10 не удалось подобрать однозначно.',
    stage: 'needs_clarification',
    payment: 'provisional',
    matchedCount: 9,
  },
  {
    key: 'offer_ready',
    title: 'Предложение готово',
    hint: 'Все 10 позиций подобраны, счёт окончательный, нужно подтверждение покупателя.',
    stage: 'offer_ready',
    payment: 'awaiting_payment',
    matchedCount: 10,
  },
  {
    key: 'confirmed',
    title: 'Заявка в работе',
    hint: 'Покупатель подтвердил предложение, счёт окончательный и ожидает оплаты.',
    stage: 'confirmed',
    payment: 'awaiting_payment',
    matchedCount: 10,
  },
  {
    key: 'paid',
    title: 'Оплачено, собираем',
    hint: 'Оплата получена: заказ комплектуется, от покупателя ничего не требуется.',
    stage: 'confirmed',
    payment: 'paid',
    matchedCount: 10,
  },
  {
    key: 'shipped',
    title: 'Отгружено',
    hint: 'Заказ передан в доставку.',
    stage: 'shipped',
    payment: 'paid',
    matchedCount: 10,
  },
  {
    key: 'completed',
    title: 'Завершено',
    hint: 'Заказ доставлен, заявка закрыта.',
    stage: 'completed',
    payment: 'paid',
    matchedCount: 10,
  },
] as const;

export const DEFAULT_DEMO_PRESET = DEMO_PRESETS.find((preset) => preset.isDefault) ?? DEMO_PRESETS[0]!;

export function findDemoPreset(key: string): DemoPreset | undefined {
  return DEMO_PRESETS.find((preset) => preset.key === key);
}

export function presetByState(
  stage: ProcessingStage,
  payment: PaymentState,
  matchedCount: number,
): DemoPreset | undefined {
  return DEMO_PRESETS.find(
    (preset) =>
      preset.stage === stage && preset.payment === payment && preset.matchedCount === matchedCount,
  );
}

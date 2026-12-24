import type { OrderItemRecord } from './types';

/**
 * Маршрут заявки: десять этапов от получения списка до доставки.
 * Оплата — один из этапов маршрута, но состояние оплаты хранится отдельно
 * (см. PAYMENT_META): «предварительный счёт» и «оплачено» — это про деньги,
 * а не про движение заказа.
 */
export const STAGES = [
  'received',
  'matching',
  'clarification',
  'offer_ready',
  'awaiting_payment',
  'assembly',
  'transit_1',
  'delivered_1',
  'transit_2',
  'delivered',
] as const;

export type Stage = (typeof STAGES)[number];

export const PAYMENT_STATES = [
  'not_issued',
  'provisional',
  'awaiting_payment',
  'paid',
  'refunded',
] as const;

export type PaymentState = (typeof PAYMENT_STATES)[number];

export interface StageMeta {
  index: number;
  /** Заголовок состояния — он же бейдж на странице и запись в хронологии. */
  title: string;
  /** Состояние оплаты, соответствующее этапу. */
  payment: PaymentState;
  /** Сколько позиций подобрано на этом этапе. */
  matchedCount: number;
  /** Подпись раздела «Итог» в сводке. */
  summaryLabel: 'Итого' | 'За 9 позиций' | 'К оплате' | 'Оплачено';
  /** Тип документа в блоке счёта. */
  invoiceKind: 'Предварительный' | 'Окончательный' | 'Оплачен';
}

const STAGE_LIST: readonly StageMeta[] = [
  { index: 0, title: 'Заявка получена', payment: 'not_issued', matchedCount: 0, summaryLabel: 'Итого', invoiceKind: 'Предварительный' },
  { index: 1, title: 'Подбираем товары', payment: 'provisional', matchedCount: 9, summaryLabel: 'За 9 позиций', invoiceKind: 'Предварительный' },
  { index: 2, title: 'Нужно уточнение', payment: 'provisional', matchedCount: 9, summaryLabel: 'За 9 позиций', invoiceKind: 'Предварительный' },
  { index: 3, title: 'Предложение готово', payment: 'provisional', matchedCount: 10, summaryLabel: 'Итого', invoiceKind: 'Предварительный' },
  { index: 4, title: 'Ожидает оплаты', payment: 'awaiting_payment', matchedCount: 10, summaryLabel: 'К оплате', invoiceKind: 'Окончательный' },
  { index: 5, title: 'Заказ собирают', payment: 'paid', matchedCount: 10, summaryLabel: 'Оплачено', invoiceKind: 'Оплачен' },
  { index: 6, title: 'Первая поставка в пути', payment: 'paid', matchedCount: 10, summaryLabel: 'Оплачено', invoiceKind: 'Оплачен' },
  { index: 7, title: 'Первая поставка получена', payment: 'paid', matchedCount: 10, summaryLabel: 'Оплачено', invoiceKind: 'Оплачен' },
  { index: 8, title: 'Вторая поставка в пути', payment: 'paid', matchedCount: 10, summaryLabel: 'Оплачено', invoiceKind: 'Оплачен' },
  { index: 9, title: 'Доставлено', payment: 'paid', matchedCount: 10, summaryLabel: 'Оплачено', invoiceKind: 'Оплачен' },
];

/** Состояние учебных данных: 9 позиций подобраны, одна ожидает подбора. */
export const DEFAULT_STAGE: Stage = 'matching';

export const STAGE_META = Object.fromEntries(
  STAGES.map((stage, index) => [stage, STAGE_LIST[index]!]),
) as Record<Stage, StageMeta>;

export interface PaymentMeta {
  title: string;
  /** Короткая подпись для счёта и подсказок. */
  short: string;
  description: string;
}

export const PAYMENT_META: Record<PaymentState, PaymentMeta> = {
  not_issued: {
    title: 'Счёт не выставлен',
    short: 'Нет счёта',
    description: 'Счёт появится, когда мы подберём товары и зафиксируем цены.',
  },
  provisional: {
    title: 'Предварительный счёт',
    short: 'Предварительный',
    description:
      'Счёт подготовлен по уже подобранным позициям. Оплачивать его пока не нужно: после завершения подбора он будет перевыставлен на окончательную сумму.',
  },
  awaiting_payment: {
    title: 'Ожидает оплаты',
    short: 'Ждём оплату',
    description: 'Счёт окончательный: все позиции подобраны. Оплата запускает сборку и отгрузку.',
  },
  paid: {
    title: 'Оплачено',
    short: 'Оплачено',
    description: 'Оплата получена. Собираем и отгружаем заказ.',
  },
  refunded: {
    title: 'Возврат',
    short: 'Возврат',
    description: 'Деньги возвращены покупателю, заявка закрыта по оплате.',
  },
};

export function paymentForStage(stage: Stage): PaymentState {
  return STAGE_META[stage].payment;
}

export function matchedCountForStage(stage: Stage): number {
  return STAGE_META[stage].matchedCount;
}

export function countMatched(items: readonly Pick<OrderItemRecord, 'status'>[]): number {
  return items.filter((item) => item.status === 'matched').length;
}

export function countPending(items: readonly Pick<OrderItemRecord, 'status'>[]): number {
  return items.filter((item) => item.status === 'pending').length;
}

/**
 * Проверка согласованности этапа и состава заявки: количество подобранных
 * позиций должно соответствовать этапу. Используется в тестах и при
 * переключении демо-состояний.
 */
export function validateStage(input: {
  stage: Stage;
  items: readonly Pick<OrderItemRecord, 'status'>[];
}): string[] {
  const violations: string[] = [];
  const expected = matchedCountForStage(input.stage);
  const actual = countMatched(input.items);

  if (actual !== expected) {
    violations.push(
      `На этапе «${STAGE_META[input.stage].title}» подобрано ${expected} позиций, а в заявке ${actual}`,
    );
  }

  return violations;
}

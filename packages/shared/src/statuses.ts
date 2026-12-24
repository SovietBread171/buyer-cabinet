import type { ItemStatus, OrderItemRecord } from './types';

/**
 * Две независимые оси состояния заявки.
 *
 * 1. Обработка (PROCESSING) — что делает торговая компания.
 * 2. Оплата (PAYMENT) — где находится документ и деньги.
 *
 * Их нельзя смешивать в одну цепочку: заявка может быть полностью
 * обработана и при этом не оплачена, а счёт может быть предварительным,
 * пока подбор ещё идёт. Покупателю важно видеть обе оси отдельно.
 */

export const PROCESSING_STAGES = [
  'received',
  'matching',
  'needs_clarification',
  'offer_ready',
  'confirmed',
  'shipped',
  'completed',
  'canceled',
] as const;

export type ProcessingStage = (typeof PROCESSING_STAGES)[number];

/** Основная линия обработки — то, что рисуется «шагами» в интерфейсе. */
export const MAIN_PIPELINE = [
  'received',
  'matching',
  'offer_ready',
  'confirmed',
  'shipped',
  'completed',
] as const satisfies readonly ProcessingStage[];

export type PipelineStage = (typeof MAIN_PIPELINE)[number];

export const PAYMENT_STATES = [
  'not_issued',
  'provisional',
  'awaiting_payment',
  'paid',
  'refunded',
] as const;

export type PaymentState = (typeof PAYMENT_STATES)[number];

export interface StageMeta {
  /** Название глазами покупателя — без внутреннего жаргона. */
  title: string;
  /** Короткая подпись для мобильной версии и степпера. */
  short: string;
  /** Что происходит на этом этапе. */
  description: string;
  /** Что будет дальше. */
  nextHint: string;
}

export const STAGE_META: Record<ProcessingStage, StageMeta> = {
  received: {
    title: 'Заявка получена',
    short: 'Получена',
    description:
      'Мы получили список товаров и зарегистрировали заявку. Она передана менеджеру, который будет её вести.',
    nextHint: 'Начнём подбор товаров у поставщиков.',
  },
  matching: {
    title: 'Подбираем товары',
    short: 'Подбор',
    description:
      'Ищем позиции у поставщиков и фиксируем цены и сроки отгрузки. Позиции появляются в заявке по мере подбора.',
    nextHint: 'Когда все позиции будут оценены, вы получите предложение и счёт.',
  },
  needs_clarification: {
    title: 'Нужно ваше уточнение',
    short: 'Уточнение',
    description:
      'Часть позиций не удалось подобрать однозначно. Нужно ваше решение, чтобы продолжить обработку.',
    nextHint: 'После вашего ответа вернёмся к подбору и завершим предложение.',
  },
  offer_ready: {
    title: 'Предложение готово',
    short: 'Предложение',
    description:
      'Все позиции подобраны: видны товары поставщиков, цены, суммы и сроки отгрузки. Счёт сформирован.',
    nextHint: 'Дальше — заявка в работе: сборка и отгрузка начнутся после оплаты.',
  },
  confirmed: {
    title: 'Заявка в работе',
    short: 'В работе',
    description:
      'Предложение подтверждено, заявка принята в работу: комплектуем товар и готовим отгрузку.',
    nextHint: 'Дальше — сборка, отгрузка и доставка.',
  },
  shipped: {
    title: 'Отгружено',
    short: 'Отгружено',
    description: 'Заказ передан в доставку и едет к вам.',
    nextHint: 'Осталось получить груз — после этого заявка будет закрыта.',
  },
  completed: {
    title: 'Завершено',
    short: 'Завершено',
    description: 'Заказ доставлен. Заявка закрыта.',
    nextHint: 'Документы по заявке остаются доступны в этом кабинете.',
  },
  canceled: {
    title: 'Заявка отменена',
    short: 'Отменена',
    description: 'Заявка отменена. Позиции больше не обрабатываются.',
    nextHint: 'Если товар всё ещё нужен, создайте новую заявку.',
  },
};

export interface PaymentMeta {
  title: string;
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

/**
 * Разрешённые переходы процесса обработки.
 * Машина состояний описана здесь один раз и используется и API, и интерфейсом.
 */
export const PROCESSING_TRANSITIONS: Record<ProcessingStage, ProcessingStage[]> = {
  received: ['matching', 'canceled'],
  matching: ['offer_ready', 'needs_clarification', 'canceled'],
  needs_clarification: ['matching', 'offer_ready', 'canceled'],
  offer_ready: ['confirmed', 'matching', 'canceled'],
  confirmed: ['shipped', 'canceled'],
  shipped: ['completed'],
  completed: [],
  canceled: [],
};

export const PAYMENT_TRANSITIONS: Record<PaymentState, PaymentState[]> = {
  not_issued: ['provisional', 'awaiting_payment'],
  provisional: ['awaiting_payment'],
  awaiting_payment: ['paid'],
  paid: ['refunded'],
  refunded: [],
};

export function canTransitionProcessing(from: ProcessingStage, to: ProcessingStage): boolean {
  return PROCESSING_TRANSITIONS[from].includes(to);
}

export function canTransitionPayment(from: PaymentState, to: PaymentState): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to);
}

/** Позиции, которые ещё не оценены, — считаем по фактическому составу заявки. */
export function countPending(items: readonly Pick<OrderItemRecord, 'status'>[]): number {
  return items.filter((item) => item.status === 'pending').length;
}

export function countMatched(items: readonly Pick<OrderItemRecord, 'status'>[]): number {
  return items.filter((item) => item.status === 'matched').length;
}

/**
 * Сквозные правила, связывающие две оси.
 * Возвращает список нарушений; пустой список — состояние корректно.
 */
export function validateOrderState(input: {
  stage: ProcessingStage;
  payment: PaymentState;
  items: readonly Pick<OrderItemRecord, 'status'>[];
}): string[] {
  const { stage, payment, items } = input;
  const violations: string[] = [];
  const pending = countPending(items);

  const paymentAfterOffer: PaymentState[] = ['awaiting_payment', 'paid', 'refunded'];

  if (paymentAfterOffer.includes(payment)) {
    if (pending > 0) {
      violations.push(
        `Окончательный счёт (${payment}) невозможен, пока есть неподобранные позиции: ${pending} шт.`,
      );
    }
    if (!['offer_ready', 'confirmed', 'shipped', 'completed'].includes(stage)) {
      violations.push(`Окончательный счёт (${payment}) недопустим на этапе «${stage}».`);
    }
  }

  if (payment === 'provisional' && !['received', 'matching', 'needs_clarification'].includes(stage)) {
    violations.push(
      `Предварительный счёт имеет смысл только во время подбора, а не на этапе «${stage}».`,
    );
  }

  if (['confirmed', 'shipped', 'completed'].includes(stage) && !paymentAfterOffer.includes(payment)) {
    violations.push(
      `Заявка на этапе «${stage}» требует окончательного счёта, а оплата в состоянии «${payment}».`,
    );
  }

  if (stage === 'offer_ready' && payment === 'not_issued') {
    violations.push('На этапе «Предложение готово» счёт уже должен быть выставлен.');
  }

  return violations;
}

/** Статус строки заявки, который увидит покупатель. */
export const ITEM_STATUS_META: Record<ItemStatus, { title: string; hint: string }> = {
  matched: {
    title: 'Подобрано',
    hint: 'Позиция оценена, входит в итог и в счёт.',
  },
  pending: {
    title: 'Ожидает подбора',
    hint: 'Цена ещё не известна. Позиция не входит в итог и не считается бесплатной.',
  },
};

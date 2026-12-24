import { formatMoney, lineTotalKopecks } from './money';
import {
  SCENARIO_BATCHES,
  SCENARIO_EVENTS,
  SCENARIO_PAYMENT,
  SCENARIO_REPLY,
  STAGE_INFO,
  type EventIcon,
  type ScenarioBatch,
  type ScenarioEvent,
} from './scenario';
import {
  PAYMENT_META,
  STAGE_META,
  STAGES,
  countMatched,
  countPending,
  type PaymentState,
  type Stage,
} from './statuses';
import type { OrderEventRecord, OrderItemRecord, OrderRecord, PayerRecord } from './types';

const MSK = 'Europe/Moscow';

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** Части даты в московском времени — без Intl, чтобы сервер и браузер совпадали. */
function parts(iso: string): { day: number; month: number; year: number; hours: number; minutes: number } {
  const date = new Date(iso);
  const formatted = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MSK,
  }).formatToParts(date);
  const pick = (type: string) => Number(formatted.find((part) => part.type === type)?.value ?? 0);
  return { day: pick('day'), month: pick('month'), year: pick('year'), hours: pick('hour'), minutes: pick('minute') };
}

/** «24 дек · 13:06» — как подписи под этапами и в хронологии. */
export function formatWhen(iso: string): string {
  const p = parts(iso);
  const time = `${String(p.hours).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')}`;
  return `${p.day} ${MONTHS_SHORT[p.month - 1]} · ${time}`;
}

/** «30 дек» — короткая подпись плановой даты. */
export function formatDayShort(iso: string): string {
  const p = parts(iso);
  return `${p.day} ${MONTHS_SHORT[p.month - 1]}`;
}

/** «30 декабря» — как в плане поставок. */
export function formatDayLong(iso: string): string {
  const p = parts(iso);
  return `${p.day} ${LONG_MONTHS[p.month - 1]}`;
}

const LONG_MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

/** «24 декабря 2026» — дата заявки. */
export function formatDateLong(iso: string): string {
  const p = parts(iso);
  return `${p.day} ${LONG_MONTHS[p.month - 1]} ${p.year}`;
}

export type RouteIcon = EventIcon | 'document' | 'card';

export interface RouteStepView {
  id: string;
  label: string;
  icon: RouteIcon;
  state: 'passed' | 'present' | 'future';
  stamp: string;
  isDelivery: boolean;
  ariaLabel: string;
}

export interface NotificationView {
  id: string;
  icon: EventIcon;
  iso: string;
  when: string;
  who: string;
  title: string;
  message: string;
  unread: boolean;
}

export interface HistoryEntryView {
  id: string;
  icon: EventIcon;
  iso: string;
  when: string;
  who: string;
  title: string;
  message: string;
}

export interface ItemView {
  id: number;
  /** Исходная формулировка покупателя. */
  request: string;
  /** Заголовок строки: товар поставщика, если позиция подобрана. */
  name: string;
  matched: boolean;
  /** Позиция, по которой на этапе уточнения ждут ответа покупателя. */
  clarifying: boolean;
  image: string;
  quantity: number;
  unit: string;
  quantityLabel: string;
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  priceLabel: string;
  totalLabel: string;
  sku: string | null;
  positionLabel: string;
  smallLabel: string;
  /** Предложение поставщика — есть и у позиции, ожидающей решения. */
  offer: {
    name: string;
    sku: string;
    unitPriceKopecks: number;
    unitPriceLabel: string;
    lineTotalKopecks: number;
    lineTotalLabel: string;
  } | null;
  /** Данные страницы позиции: заголовок, поля, пояснение, действие. */
  page: {
    heading: string;
    skuLabel: string | null;
    priceLabel: string | null;
    totalLabel: string | null;
    shippingLabel: string;
    shippingValue: string;
    deliveryLabel: string;
    deliveryValue: string;
    statusLabel: string | null;
    note: string | null;
    action: { label: string; targetStage: Stage } | null;
  };
  searchText: string;
  batchIndex: 0 | 1;
  /** Срок отгрузки из учебных данных: «2-3 рабочих дня после оплаты». */
  shippingEta: string | null;
  /** Подпись и значение срока отгрузки для строки позиции. */
  shippingLabel: 'Отгрузка' | 'Отгружено';
  /** Плановая доставка (демо-сценарий, при оплате 25 декабря). */
  deliveryLabel: 'Доставка' | 'Доставлено';
  deliveryValue: string;
  deliveryIso: string | null;
  deliveryDayLong: string | null;
}

export interface BatchView {
  index: 0 | 1;
  title: string;
  day: string;
  dayLong: string;
  iso: string;
  state: 'По плану' | 'На сборке' | 'В пути' | 'Получено';
  icon: 'truck' | 'check' | 'clock';
  itemIds: number[];
}

export interface OrderView {
  number: string;
  createdAtIso: string;
  createdAtLabel: string;
  stage: Stage;
  stageIndex: number;
  badge: string;
  badgeAttention: boolean;
  progressTitle: string;
  route: RouteStepView[];
  mobileStage: { title: string; stamp: string; iso: string };
  history: HistoryEntryView[];
  items: ItemView[];
  batches: BatchView[];
  matchedCount: number;
  pendingCount: number;
  totalKopecks: number;
  totalLabel: string;
  summaryLabel: string;
  amountLabel: string;
  countLabel: string;
  /** Уведомления покупателю: входящие события сценария и счётчик непрочитанных. */
  notifications: {
    items: NotificationView[];
    unreadCount: number;
    readAt: string | null;
  };
  /** Инструкция по оплате и реквизиты получателя — только на этапе оплаты. */
  paymentBlockVisible: boolean;
  /** Самый длинный срок отгрузки среди подобранных позиций. */
  shippingEta: string | null;
  info: string;
  action: { visible: boolean; label: string; targetStage: Stage | null };
  notice: { visible: boolean; title: string; text: string; itemId: number } | null;
  invoice: {
    number: string;
    kind: string;
    version: 1 | 2 | 3;
    available: boolean;
    path: string | null;
    downloadName: string;
    fileLabel: string;
  };
  payment: {
    state: PaymentState;
    title: string;
    short: string;
    description: string;
    /** Срок оплаты из демо-сценария. */
    dueLabel: string;
    /** Назначение платежа — по нему компания сверяет поступление. */
    purpose: string;
    /** Реквизиты получателя: куда платить. */
    recipient: {
      name: string;
      inn: string;
      kpp: string;
      bank: string;
      bik: string;
      account: string;
    };
    /** Порядок действий покупателя на этапе оплаты. */
    steps: string[];
    /** Покупатель нажал «Я оплатил счёт». */
    confirmed: boolean;
    confirmedLabel: string | null;
  };
  payer: PayerRecord & { isFictional: boolean };
  demo: { scenarios: Array<{ index: number; title: string }> };
}

function etaUpperBoundDays(eta: string): number {
  const range = /(\d+)\s*[-–—]\s*(\d+)/.exec(eta);
  if (range) return Number(range[2]);
  const single = /(\d+)/.exec(eta);
  return single ? Number(single[1]) : 0;
}

/** Срок отгрузки заявки — самый длинный из подобранных позиций. */
function longestEta(items: OrderItemRecord[], matchedCount: number): string | null {
  const etas = items
    .filter((item) => item.id <= matchedCount && item.shippingEta)
    .map((item) => item.shippingEta as string);
  const unique = [...new Set(etas)];
  unique.sort((a, b) => etaUpperBoundDays(b) - etaUpperBoundDays(a));
  return unique[0] ?? null;
}

/** Итог заявки, если согласовать ожидающую позицию с указанной суммой. */
function totalKopecksWithOffer(record: OrderRecord, itemId: number, offerLineTotal: number): number {
  const base = record.items
    .filter((item) => item.status === 'matched' && item.id !== itemId)
    .reduce((sum, item) => sum + (item.unitPriceKopecks ?? 0) * item.quantity, 0);
  return base + offerLineTotal;
}

/** SKU берётся из учебных данных, а для неподобранной позиции — по номеру. */
function skuFor(item: OrderItemRecord): string {
  return item.supplierSku ?? `DEMO-${String(item.id).padStart(3, '0')}`;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[×хx]/g, 'x')
    .replace(/[–— -]/g, '');
}

function batchForItem(item: OrderItemRecord): 0 | 1 {
  return item.id >= SCENARIO_BATCHES[1]!.firstItemId ? 1 : 0;
}

function batchState(batch: ScenarioBatch, stageIndex: number): BatchView['state'] {
  if (stageIndex >= batch.deliveredStage) return 'Получено';
  if (stageIndex >= batch.sentStage) return 'В пути';
  if (stageIndex >= (batch.index === 0 ? 5 : 7)) return 'На сборке';
  return 'По плану';
}

function buildBatches(items: ItemView[], stageIndex: number): BatchView[] {
  return SCENARIO_BATCHES.map((batch) => {
    const state = batchState(batch, stageIndex);
    return {
      index: batch.index,
      title: batch.title,
      day: batch.day,
      dayLong: formatDateLong(batch.iso),
      iso: batch.iso,
      state,
      icon: state === 'Получено' ? 'check' : 'truck',
      itemIds: items.filter((item) => item.batchIndex === batch.index).map((item) => item.id),
    };
  });
}

function buildItems(record: OrderRecord, stageIndex: number, matchedCount: number): ItemView[] {
  return record.items.map((item) => {
    const matched = item.id <= matchedCount;
    const clarifying = stageIndex === 2 && !matched;
    const batch = SCENARIO_BATCHES[batchForItem(item)]!;
    const delivered = stageIndex >= batch.deliveredStage;
    // Предложение поставщика: у подобранной позиции — из строки заявки,
    // у ожидающей решения — из справочной части (демо-аналог).
    const offerName = item.supplierName ?? item.offer?.supplierName ?? null;
    const offerPrice = item.unitPriceKopecks ?? item.offer?.unitPriceKopecks ?? null;
    const offerSku = item.supplierSku ?? item.offer?.supplierSku ?? null;
    const offerEta = item.shippingEta ?? item.offer?.shippingEta ?? null;

    const unitPrice = matched ? offerPrice : null;
    const lineTotal = unitPrice === null ? null : lineTotalKopecks(item.quantity, unitPrice);
    const sku = matched ? (offerSku ?? `DEMO-${String(item.id).padStart(3, '0')}`) : null;
    const request = item.clientName;
    const offer =
      offerName !== null && offerPrice !== null && offerSku !== null
        ? {
            name: offerName,
            sku: offerSku,
            unitPriceKopecks: offerPrice,
            unitPriceLabel: formatMoney(offerPrice),
            lineTotalKopecks: lineTotalKopecks(item.quantity, offerPrice),
            lineTotalLabel: formatMoney(lineTotalKopecks(item.quantity, offerPrice)),
          }
        : null;

    const asking = stageIndex === 2 && !matched && offer !== null;
    const heading = matched || asking ? (offerName ?? request) : request;
    const batchIsDelivered = delivered;

    const page: ItemView['page'] = {
      heading,
      skuLabel: matched ? sku : null,
      priceLabel: matched || asking ? (offer?.unitPriceLabel ?? null) : null,
      totalLabel: matched ? (lineTotal === null ? null : formatMoney(lineTotal)) : (offer?.lineTotalLabel ?? null),
      shippingLabel: stageIndex >= batch.sentStage ? 'Отгружено' : 'Срок отгрузки',
      shippingValue: offerEta ?? 'уточняется',
      deliveryLabel: batchIsDelivered ? 'Доставлено' : 'Плановая доставка',
      deliveryValue: formatDateLong(batch.iso),
      statusLabel: matched || asking ? null : 'В подборе',
      note: asking
        ? `При оплате 25 декабря поставщик планирует доставку ${batch.day}. После согласования итог составит ${formatMoney(
            totalKopecksWithOffer(record, item.id, offer?.lineTotalKopecks ?? 0),
          )}.`
        : matched && item.id === record.items.length
          ? '24 декабря в 14:36 покупатель подтвердил диаметр и угол 45°.'
          : matched && stageIndex < 5
            ? 'Прогноз при оплате 25 декабря 2026 года.'
            : null,
      action: asking ? { label: 'Согласовать тройник', targetStage: 'offer_ready' as Stage } : null,
    };

    return {
      id: item.id,
      request,
      name: matched ? (offerName ?? request) : request,
      matched,
      clarifying,
      image: `/products/p${item.id}.webp`,
      quantity: item.quantity,
      unit: item.unit,
      quantityLabel: `${item.quantity} ${item.unit}`,
      unitPriceKopecks: unitPrice,
      lineTotalKopecks: lineTotal,
      priceLabel: unitPrice === null ? '—' : formatMoney(unitPrice),
      totalLabel: lineTotal === null ? '—' : formatMoney(lineTotal),
      sku,
      positionLabel: sku ?? `Позиция ${item.id}`,
      smallLabel: matched
        ? `Запрос · ${request}`
        : stageIndex === 2
          ? 'Требуется уточнение'
          : 'В подборе',
      offer,
      page,
      searchText: normalize([matched ? item.supplierName ?? '' : '', request, sku ?? ''].join(' ')),
      batchIndex: batchForItem(item),
      // Срок отгрузки показываем только у подобранной позиции: у той, что
      // ещё в подборе, срока ещё нет.
      shippingEta: matched ? offerEta : null,
      shippingLabel: stageIndex >= batch.sentStage ? 'Отгружено' : 'Отгрузка',
      deliveryLabel: delivered ? 'Доставлено' : 'Доставка',
      deliveryValue: matched ? batch.day : 'Уточняется',
      deliveryIso: matched ? batch.iso : null,
      deliveryDayLong: matched ? formatDateLong(batch.iso) : null,
    };
  });
}

/** Маршрут заявки: состав и подписи зависят от этапа. */
function buildRoute(stageIndex: number): RouteStepView[] {
  const events = SCENARIO_EVENTS;
  const first = SCENARIO_BATCHES[0]!;
  const second = SCENARIO_BATCHES[1]!;

  type Step = { label: string; icon: RouteIcon; iso: string; delivery?: ScenarioBatch };
  const steps: Step[] = [
    { label: 'Заявка', icon: 'list', iso: events[0]!.at },
    { label: 'Подбор', icon: 'search', iso: events[2]!.at },
    ...(stageIndex >= 2
      ? [{ label: 'Уточнение', icon: 'chat' as RouteIcon, iso: SCENARIO_REPLY.at }]
      : []),
    { label: 'Согласование', icon: 'document', iso: events[4]!.at },
    { label: 'Оплата', icon: 'card', iso: events[5]!.at },
    { label: 'Сборка №1', icon: 'box', iso: events[6]!.at },
    { label: '1-я поставка', icon: 'truck', iso: events[7]!.at, delivery: first },
    ...(stageIndex >= 7 ? [{ label: 'Сборка №2', icon: 'box' as RouteIcon, iso: events[8]!.at }] : []),
    { label: '2-я поставка', icon: 'truck', iso: events[9]!.at, delivery: second },
    { label: 'Получено', icon: 'pin', iso: events[9]!.at },
  ];

  return steps.map((step, index) => {
    const done = index < stageIndex || stageIndex === 9;
    const state: RouteStepView['state'] = done ? 'passed' : index === stageIndex ? 'present' : 'future';
    let stamp = done ? formatWhen(step.iso) : state === 'present' ? 'Сейчас' : '';

    // У поставки, которая ещё не наступила, вместо времени — план или «В пути».
    if (step.delivery && !done && stageIndex > 0) {
      stamp =
        stageIndex >= step.delivery.sentStage
          ? 'В пути'
          : `План · ${formatDayShort(step.delivery.iso)}`;
    }

    return {
      id: `${step.label}-${index}`,
      label: step.label,
      icon: step.icon,
      state,
      stamp,
      isDelivery: Boolean(step.delivery),
      ariaLabel: `${step.label} ${stamp}`.trim(),
    };
  });
}

/**
 * Уведомления покупателю — входящие события: от системы, поставщика и склада.
 * Собственные действия покупателя уведомлениями не считаются.
 */
function buildNotifications(
  stageIndex: number,
  readAt: string | null,
): OrderView['notifications'] {
  const items: NotificationView[] = SCENARIO_EVENTS.slice(0, stageIndex + 1)
    .filter((event) => event.who !== 'Покупатель')
    .map((event, index) => ({
      id: `${event.at}-${index}`,
      icon: event.icon,
      iso: event.at,
      when: formatWhen(event.at),
      who: event.who,
      title: event.title,
      message: event.message,
      unread: readAt === null || event.at > readAt,
    }))
    .reverse();

  return {
    items,
    unreadCount: items.filter((item) => item.unread).length,
    readAt,
  };
}

function buildHistory(stageIndex: number): HistoryEntryView[] {
  const entries: ScenarioEvent[] = SCENARIO_EVENTS.slice(0, stageIndex + 1);
  if (stageIndex >= 3) entries.splice(3, 0, SCENARIO_REPLY);

  return [...entries]
    .reverse()
    .map((event, index) => ({
      id: `${event.at}-${index}`,
      icon: event.icon,
      iso: event.at,
      when: formatWhen(event.at),
      who: event.who,
      title: event.title,
      message: event.message,
    }));
}

export interface BuildOrderViewInput {
  record: OrderRecord;
  stage: Stage;
  createdAt: string;
  /** Когда покупатель последний раз открывал уведомления. */
  notificationsReadAt?: string | null;
  /** Когда покупатель подтвердил оплату счёта. */
  paymentConfirmedAt?: string | null;
}

/** Единственное место, где данные заявки превращаются в то, что видит покупатель. */
export function buildOrderView(input: BuildOrderViewInput): OrderView {
  const { record, stage, createdAt } = input;
  const meta = STAGE_META[stage];
  const stageIndex = STAGES.indexOf(stage);
  const matchedCount = meta.matchedCount;
  const items = buildItems(record, stageIndex, matchedCount);
  const batches = buildBatches(items, stageIndex);
  const matchedItems = items.filter((item) => item.matched);
  const totalKopecks = matchedItems.reduce((sum, item) => sum + (item.lineTotalKopecks ?? 0), 0);
  const pendingCount = items.filter((item) => !item.matched).length;
  const route = buildRoute(stageIndex);
  const event = SCENARIO_EVENTS[stageIndex]!;

  const countLabel =
    stageIndex === 0
      ? '10 позиций'
      : stageIndex > 3
        ? `10 позиций · ${items.reduce((sum, item) => sum + item.quantity, 0)} шт.`
        : `Подобрано ${matchedCount} из 10`;

  const invoiceVersion: 1 | 2 | 3 = stageIndex < 3 ? 1 : stageIndex === 3 ? 2 : 3;
  const invoiceAvailable = matchedCount > 0;

  return {
    number: record.number,
    createdAtIso: createdAt,
    createdAtLabel: formatDateLong(createdAt),
    stage,
    stageIndex,
    badge: meta.title,
    badgeAttention: stageIndex === 2,
    progressTitle: stageIndex === 9 ? 'Заказ доставлен' : 'Ход заявки',
    route,
    mobileStage: {
      title: stageIndex === 7 ? 'Собираем вторую поставку' : meta.title,
      stamp: formatWhen(event.at),
      iso: event.at,
    },
    history: buildHistory(stageIndex),
    items,
    batches,
    matchedCount,
    pendingCount,
    totalKopecks,
    totalLabel: formatMoney(totalKopecks),
    summaryLabel: meta.summaryLabel,
    amountLabel: matchedCount > 0 ? formatMoney(totalKopecks) : 'В расчёте',
    countLabel,
    notifications: buildNotifications(stageIndex, input.notificationsReadAt ?? null),
    // Инструкция по оплате и банковские реквизиты получателя нужны только на
    // самом этапе оплаты: до него платить рано, после — уже поздно.
    paymentBlockVisible: stageIndex === 4,
    shippingEta: longestEta(record.items, matchedCount),
    info: STAGE_INFO[stageIndex] ?? '',
    // Основная кнопка есть только на подтверждении предложения: оплата идёт
    // в банке покупателя, в интерфейсе — инструкция и подтверждение.
    action:
      stageIndex === 3
        ? { visible: true, label: 'Подтвердить предложение', targetStage: 'awaiting_payment' as Stage }
        : { visible: false, label: '', targetStage: null },
    notice:
      stageIndex === 2
        ? {
            visible: true,
            title: 'Позиция 10',
            text: 'Подойдёт тройник DN160/110, 45°?',
            itemId: 10,
          }
        : null,
    invoice: {
      number: record.invoice.number,
      kind: meta.invoiceKind,
      version: invoiceVersion,
      available: invoiceAvailable,
      path: invoiceAvailable ? `/api/orders/${record.number}/invoice.pdf` : null,
      downloadName: `DEMO-853933-v${invoiceVersion}.pdf`,
      fileLabel: `${meta.invoiceKind} · PDF`,
    },
    payment: {
      state: meta.payment,
      title: PAYMENT_META[meta.payment].title,
      short: PAYMENT_META[meta.payment].short,
      description: PAYMENT_META[meta.payment].description,
      dueLabel: SCENARIO_PAYMENT.dueLabel,
      purpose: `Оплата счёта № ${record.invoice.number}`,
      recipient: { ...SCENARIO_PAYMENT.recipient },
      steps: [
        `Скачайте счёт и оплатите его в своём банке по реквизитам ниже — сумма ${formatMoney(totalKopecks)}.`,
        `В назначении платежа укажите: «Оплата счёта № ${record.invoice.number}».`,
        'После оплаты нажмите «Я оплатил счёт»: мы сверим поступление и переведём заявку в работу.',
      ],
      confirmed: Boolean(input.paymentConfirmedAt),
      confirmedLabel: input.paymentConfirmedAt ? formatWhen(input.paymentConfirmedAt) : null,
    },
    payer: record.payer,
    demo: {
      scenarios: SCENARIO_EVENTS.map((event, index) => ({ index, title: event.title })),
    },
  };
}

export { formatMoney, countMatched, countPending };

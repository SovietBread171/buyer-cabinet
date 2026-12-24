import { DEMO_PRESETS, presetByState, type DemoPreset } from './demo';
import { formatKopecks, lineTotalKopecks } from './money';
import {
  ITEM_STATUS_META,
  MAIN_PIPELINE,
  PAYMENT_META,
  STAGE_META,
  countMatched,
  countPending,
  type PaymentState,
  type PipelineStage,
  type ProcessingStage,
} from './statuses';
import type { OrderEventRecord, OrderItemRecord, OrderRecord, PayerRecord } from './types';

const MSK = 'Europe/Moscow';

export function formatDateLong(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: MSK,
  })
    .format(new Date(iso))
    .replace(' г.', '');
}

export function formatDateTimeShort(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MSK,
  })
    .format(new Date(iso))
    .replace(' г.', '');
}

export interface ItemView {
  id: number;
  status: OrderItemRecord['status'];
  statusTitle: string;
  statusHint: string;
  clientName: string;
  supplier: { name: string; sku: string | null } | null;
  quantity: number;
  unit: string;
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  shippingEta: string | null;
}

export interface TotalsView {
  matchedCount: number;
  pendingCount: number;
  totalCount: number;
  totalKopecks: number;
  isFinal: boolean;
  /** «Итог по 9 подобранным позициям» */
  caption: string;
  /** Пояснение про неподобранные позиции; null, если их нет. */
  pendingNote: string | null;
  /** Почему итог ещё может измениться. */
  changeNote: string | null;
  vatNote: string;
  shippingEta: string | null;
  shippingNote: string | null;
}

export interface PipelineStepView {
  id: PipelineStage;
  title: string;
  short: string;
  state: 'done' | 'current' | 'todo';
}

export interface ProcessingView {
  stage: ProcessingStage;
  title: string;
  description: string;
  nextHint: string;
  steps: PipelineStepView[];
  canceled: boolean;
  /** Действие покупателя, если процесс приостановлен вопросом к нему. */
  branch: { title: string; description: string } | null;
  progressLabel: string;
}

export interface PaymentView {
  state: PaymentState;
  title: string;
  short: string;
  description: string;
  isPreliminary: boolean;
}

export interface ActionView {
  kind: 'none' | 'confirm' | 'pay' | 'clarify';
  required: boolean;
  title: string;
  description: string;
}

export interface InvoiceView {
  number: string;
  title: string;
  statusTitle: string;
  isTraining: boolean;
  note: string | null;
  preliminary: boolean;
  available: boolean;
  path: string | null;
  unavailableReason: string | null;
}

export interface PayerView extends PayerRecord {}

export interface OrderView {
  number: string;
  createdAtLabel: string;
  payer: PayerView;
  items: ItemView[];
  totals: TotalsView;
  processing: ProcessingView;
  payment: PaymentView;
  action: ActionView;
  invoice: InvoiceView;
  events: OrderEventRecord[];
  demo: {
    presets: readonly DemoPreset[];
    currentKey: string | null;
  };
}

/** Этап обработки → индекс текущего шага в основной линии. */
const STAGE_TO_STEP_INDEX: Record<ProcessingStage, number> = {
  received: 0,
  matching: 1,
  needs_clarification: 1,
  offer_ready: 2,
  confirmed: 3,
  shipped: 4,
  completed: 5,
  canceled: -1,
};

/** «5-7 рабочих дней после оплаты» → 7 (верхняя граница срока в днях). */
function etaUpperBoundDays(eta: string): number {
  const match = /(\d+)\s*[-–—]\s*(\d+)/.exec(eta);
  if (match) return Number(match[2]);
  const single = /(\d+)/.exec(eta);
  return single ? Number(single[1]) : 0;
}

function buildItems(record: OrderRecord): ItemView[] {
  return record.items.map((item) => {
    const meta = ITEM_STATUS_META[item.status];
    const hasOffer = item.status === 'matched' && item.supplierName !== null;
    const unitPrice = hasOffer ? requirePrice(item) : null;
    return {
      id: item.id,
      status: item.status,
      statusTitle: meta.title,
      statusHint: meta.hint,
      clientName: item.clientName,
      supplier: hasOffer
        ? { name: item.supplierName as string, sku: item.supplierSku }
        : null,
      quantity: item.quantity,
      unit: item.unit,
      unitPriceKopecks: unitPrice,
      lineTotalKopecks: unitPrice === null ? null : lineTotalKopecks(item.quantity, unitPrice),
      shippingEta: hasOffer ? item.shippingEta : null,
    };
  });
}

function requirePrice(item: OrderItemRecord): number {
  if (item.unitPriceKopecks === null) {
    throw new Error(`Подобранная позиция №${item.id} без цены`);
  }
  return item.unitPriceKopecks;
}

function buildTotals(record: OrderRecord, items: ItemView[]): TotalsView {
  const matchedCount = countMatched(items);
  const pendingCount = countPending(items);
  const totalCount = items.length;
  const totalKopecks = items.reduce((sum, item) => sum + (item.lineTotalKopecks ?? 0), 0);
  const isFinal = pendingCount === 0 && matchedCount > 0;

  const etas = items
    .filter((item) => item.status === 'matched' && item.shippingEta)
    .map((item) => item.shippingEta as string);
  const uniqueEtas = [...new Set(etas)];
  const longestEta = uniqueEtas.sort((a, b) => etaUpperBoundDays(b) - etaUpperBoundDays(a))[0] ?? null;

  const caption =
    matchedCount === 0
      ? 'Подобранных позиций пока нет'
      : pendingCount === 0
        ? `Итог по ${matchedCount} ${positionsDative(matchedCount)}`
        : `Итог по ${matchedCount} ${positionsDative(matchedCount)} из ${totalCount}`;

  const pendingNote =
    pendingCount === 0
      ? null
      : pendingCount === 1
        ? `${record.items.find((item) => item.status === 'pending')?.clientName ?? 'Одна позиция'} — в итог не включена.`
        : `${pendingCount} ${positionsDative(pendingCount)} — в итог не включены.`;

  const changeNote =
    pendingCount === 0
      ? null
        : matchedCount === 0
          ? 'Сумма появится, когда мы подберём товары и зафиксируем цены.'
          : 'Итог ещё изменится: после подбора оставшихся позиций сумма увеличится, и мы выставим окончательный счёт.';

  const shippingNote =
    uniqueEtas.length > 1
      ? `Разные сроки по позициям — ориентируемся на самый длинный: ${longestEta}.`
      : null;

  return {
    matchedCount,
    pendingCount,
    totalCount,
    totalKopecks,
    isFinal,
    caption,
    pendingNote,
    changeNote,
    vatNote: 'НДС не начисляется: документ учебный.',
    shippingEta: longestEta,
    shippingNote,
  };
}

function positionsDative(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'позиции';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'позициям';
  return 'позициям';
}

function pluralPositionNominative(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'позиция';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'позиции';
  return 'позиций';
}

function buildProcessing(
  stage: ProcessingStage,
  payment: PaymentState,
  items: ItemView[],
): ProcessingView {
  const meta = STAGE_META[stage];
  const currentIndex = STAGE_TO_STEP_INDEX[stage];
  const canceled = stage === 'canceled';

  const steps: PipelineStepView[] = MAIN_PIPELINE.map((id, index) => ({
    id,
    title: STAGE_META[id].title,
    short: STAGE_META[id].short,
    state: canceled
      ? 'todo'
      : index < currentIndex
        ? 'done'
        : index === currentIndex
          ? 'current'
          : 'todo',
  }));

  const matchedCount = countMatched(items);
  const pendingCount = countPending(items);
  const progressLabel =
    stage === 'received'
      ? `Получено ${items.length} ${pluralPositionNominative(items.length)}`
      : pendingCount === 0
        ? `Подобрано ${matchedCount} из ${items.length}`
        : `Подобрано ${matchedCount} из ${items.length}, ещё ${pendingCount} в работе`;

  const branch =
    stage === 'needs_clarification'
      ? {
          title: 'Нужно ваше решение по позиции 10',
          description:
            'Эту позицию не удалось подобрать однозначно. Подтвердите замену или уберите её из заявки — после этого мы завершим предложение.',
        }
      : null;

  return {
    stage,
    title: meta.title,
    description: meta.description,
    nextHint: meta.nextHint,
    steps,
    canceled,
    branch,
    progressLabel,
  };
}

function buildPayment(payment: PaymentState): PaymentView {
  const meta = PAYMENT_META[payment];
  return {
    state: payment,
    title: meta.title,
    short: meta.short,
    description: meta.description,
    isPreliminary: payment === 'provisional',
  };
}

function buildAction(
  stage: ProcessingStage,
  payment: PaymentState,
  invoiceNumber: string,
): ActionView {
  if (stage === 'needs_clarification') {
    return {
      kind: 'clarify',
      required: true,
      title: 'Нужно ваше решение по позиции 10',
      description:
        'Мы не смогли подобрать её однозначно. Подтвердите замену или уберите позицию из заявки — обработка продолжится сразу после ответа.',
    };
  }
  if (stage === 'offer_ready') {
    return {
      kind: 'confirm',
      required: true,
      title: 'Подтвердите предложение',
      description:
        'Проверьте состав, цены и сроки отгрузки. Если всё верно — подтвердите: счёт станет окончательным, и его можно будет оплатить.',
    };
  }
  if (stage === 'confirmed' && payment === 'awaiting_payment') {
    return {
      kind: 'pay',
      required: true,
      title: 'Оплатите счёт',
      description: `Счёт ${invoiceNumber} окончательный. Отгрузка начнётся после оплаты.`,
    };
  }
  if (stage === 'canceled') {
    return {
      kind: 'none',
      required: false,
      title: 'От вас ничего не требуется',
      description: 'Заявка отменена. Если товар всё ещё нужен, создайте новую заявку.',
    };
  }
  if (stage === 'received' || stage === 'matching') {
    return {
      kind: 'none',
      required: false,
      title: 'От вас пока ничего не требуется',
      description:
        'Мы подбираем товары и фиксируем сроки. Обычно это занимает до одного рабочего дня — о результате напишем на почту из реквизитов.',
    };
  }
  if (stage === 'confirmed') {
    return {
      kind: 'none',
      required: false,
      title: 'От вас ничего не требуется',
      description: 'Оплата получена, заказ собирается и готовится к отгрузке.',
    };
  }
  if (stage === 'shipped') {
    return {
      kind: 'none',
      required: false,
      title: 'От вас ничего не требуется',
      description: 'Заказ отгружен и едет к вам.',
    };
  }
  return {
    kind: 'none',
    required: false,
    title: 'От вас ничего не требуется',
    description: 'Заказ доставлен, заявка закрыта.',
  };
}

function buildInvoice(
  record: OrderRecord,
  stage: ProcessingStage,
  payment: PaymentState,
  matchedCount: number,
): InvoiceView {
  const available = payment !== 'not_issued' && matchedCount > 0;
  const preliminary = payment === 'provisional';
  return {
    number: record.invoice.number,
    title: `Счёт №${record.invoice.number}`,
    statusTitle: PAYMENT_META[payment].title,
    isTraining: record.invoice.isTraining,
    note: record.invoice.note ?? null,
    preliminary,
    available,
    path: available ? `/api/orders/${record.number}/invoice.pdf` : null,
    unavailableReason: available ? null : 'Счёт появится, когда мы подберём товары и зафиксируем цены.',
  };
}

export interface BuildOrderViewInput {
  record: OrderRecord;
  stage: ProcessingStage;
  payment: PaymentState;
  createdAt: string;
  events: OrderEventRecord[];
}

/** Единственное место, где сырые данные превращаются в то, что видит покупатель. */
export function buildOrderView(input: BuildOrderViewInput): OrderView {
  const { record, stage, payment, createdAt, events } = input;
  const items = buildItems(record);
  const totals = buildTotals(record, items);
  const processing = buildProcessing(stage, payment, items);
  const paymentView = buildPayment(payment);
  const action = buildAction(stage, payment, record.invoice.number);
  const invoice = buildInvoice(record, stage, payment, totals.matchedCount);
  const preset = presetByState(stage, payment, totals.matchedCount);

  return {
    number: record.number,
    createdAtLabel: formatDateLong(createdAt),
    payer: record.payer,
    items,
    totals,
    processing,
    payment: paymentView,
    action,
    invoice,
    events,
    demo: {
      presets: DEMO_PRESETS,
      currentKey: preset?.key ?? null,
    },
  };
}

export { formatKopecks };

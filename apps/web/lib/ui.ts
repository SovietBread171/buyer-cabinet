import type { PaymentState, ProcessingStage } from '@buyer-cabinet/shared';
import type { BadgeTone } from '@/components/StatusBadge';

/** Цвет статуса обработки: спокойный — в работе, тёплый — нужно действие. */
export function stageTone(stage: ProcessingStage): BadgeTone {
  switch (stage) {
    case 'received':
      return 'neutral';
    case 'matching':
      return 'info';
    case 'needs_clarification':
      return 'warn';
    case 'offer_ready':
      return 'brand';
    case 'confirmed':
      return 'brand';
    case 'shipped':
      return 'info';
    case 'completed':
      return 'ok';
    case 'canceled':
      return 'neutral';
  }
}

/** Цвет статуса оплаты — отдельная ось, отдельная палитра. */
export function paymentTone(state: PaymentState): BadgeTone {
  switch (state) {
    case 'not_issued':
      return 'neutral';
    case 'provisional':
      return 'warn';
    case 'awaiting_payment':
      return 'warn';
    case 'paid':
      return 'ok';
    case 'refunded':
      return 'neutral';
  }
}

'use client';

import { STAGES, type OrderView, type Stage } from '@buyer-cabinet/shared';
import { ORDER_NUMBER, PUBLIC_API_URL } from './config';

/** Этап по номеру сценария: порядок совпадает с демо-сценарием макета. */
export function stageByIndex(index: number): Stage {
  return STAGES[Math.max(0, Math.min(STAGES.length - 1, index))]!;
}

export function stageIndex(stage: Stage): number {
  return STAGES.indexOf(stage);
}

/** Переводит заявку на нужный этап и возвращает новое представление. */
export async function applyStage(stage: Stage): Promise<OrderView> {
  const response = await fetch(`${PUBLIC_API_URL}/api/orders/${ORDER_NUMBER}/demo-state`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ stage }),
  });

  if (!response.ok) {
    let message = `Не удалось перейти на этап «${stage}» (код ${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload.message) message = payload.message;
    } catch {
      // тело ответа не JSON — оставляем сообщение по умолчанию
    }
    throw new Error(message);
  }

  const payload = (await response.json()) as { order: OrderView };
  return payload.order;
}

/** Ссылка на PDF-счёт нужной версии. */
export function invoiceUrl(path: string): string {
  return `${PUBLIC_API_URL}${path}`;
}

/** Отмечает уведомления прочитанными и возвращает обновлённое представление. */
export async function markNotificationsRead(): Promise<OrderView> {
  const response = await fetch(`${PUBLIC_API_URL}/api/orders/${ORDER_NUMBER}/notifications/read`, {
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error(`Не удалось отметить уведомления прочитанными (код ${response.status})`);
  }

  const payload = (await response.json()) as { order: OrderView };
  return payload.order;
}

/** Покупатель нажал «Я оплатил счёт»: платёж ещё нужно сверить. */
export async function confirmPayment(): Promise<OrderView> {
  const response = await fetch(`${PUBLIC_API_URL}/api/orders/${ORDER_NUMBER}/payment-confirmed`, {
    method: 'POST',
  });

  if (!response.ok) {
    let message = `Не удалось подтвердить оплату (код ${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload.message) message = payload.message;
    } catch {
      // тело ответа не JSON — оставляем сообщение по умолчанию
    }
    throw new Error(message);
  }

  const payload = (await response.json()) as { order: OrderView };
  return payload.order;
}

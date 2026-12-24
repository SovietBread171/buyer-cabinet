'use client';

import { STAGES, type OrderView, type Stage } from '@buyer-cabinet/shared';
import { ORDER_NUMBER, PUBLIC_API_URL } from './config';

/** Идентификатор демо-сессии посетителя (его ставит middleware в cookie). */
const SESSION_COOKIE = 'demo_session';

function sessionHeaders(): Record<string, string> {
  if (typeof document === 'undefined') return {};
  const match = document.cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
  return match ? { 'x-demo-session': decodeURIComponent(match[1]!) } : {};
}

/** Этап по номеру сценария: порядок совпадает с демо-сценарием макета. */
export function stageByIndex(index: number): Stage {
  return STAGES[Math.max(0, Math.min(STAGES.length - 1, index))]!;
}

export function stageIndex(stage: Stage): number {
  return STAGES.indexOf(stage);
}

interface ApiError {
  message?: string;
}

async function post(url: string, body?: unknown, fallback = 'Не удалось выполнить действие'): Promise<OrderView> {
  const response = await fetch(`${PUBLIC_API_URL}${url}`, {
    method: 'POST',
    headers: { ...sessionHeaders(), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (!response.ok) {
    let message = `${fallback} (код ${response.status})`;
    try {
      const payload = (await response.json()) as ApiError;
      if (payload.message) message = payload.message;
    } catch {
      // тело ответа не JSON — оставляем сообщение по умолчанию
    }
    throw new Error(message);
  }

  const payload = (await response.json()) as { order: OrderView };
  return payload.order;
}

/** Переводит заявку на нужный этап в сессии посетителя. */
export function applyStage(stage: Stage): Promise<OrderView> {
  return post(
    `/api/orders/${ORDER_NUMBER}/demo-state`,
    { stage },
    `Не удалось перейти на этап «${stage}»`,
  );
}

/** Возвращает заявку к исходным данным учебной заявки. */
export function resetStage(): Promise<OrderView> {
  return post(`/api/orders/${ORDER_NUMBER}/demo-reset`, undefined, 'Не удалось вернуть исходные данные');
}

/** Отмечает уведомления прочитанными. */
export function markNotificationsRead(): Promise<OrderView> {
  return post(`/api/orders/${ORDER_NUMBER}/notifications/read`, undefined, 'Не удалось отметить уведомления');
}

/** Покупатель нажал «Я оплатил счёт»: платёж ещё нужно сверить. */
export function confirmPayment(): Promise<OrderView> {
  return post(`/api/orders/${ORDER_NUMBER}/payment-confirmed`, undefined, 'Не удалось подтвердить оплату');
}

/**
 * Ссылка на PDF-счёт. Этап передаём в запросе, чтобы документ совпадал
 * с тем, что открыто на экране, даже если состояние сессии успело измениться.
 */
export function invoiceUrl(path: string, stage: Stage): string {
  return `${PUBLIC_API_URL}${path}?stage=${stage}`;
}

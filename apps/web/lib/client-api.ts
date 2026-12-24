'use client';

import { ORDER_NUMBER, PUBLIC_API_URL } from './config';

/** Переключение демо-состояния заявки из браузера. */
export async function applyDemoPreset(preset: string): Promise<void> {
  const response = await fetch(`${PUBLIC_API_URL}/api/orders/${ORDER_NUMBER}/demo-state`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preset }),
  });

  if (!response.ok) {
    let message = `Не удалось переключить состояние (код ${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload.message) message = payload.message;
    } catch {
      // тело ответа не JSON — оставляем сообщение по умолчанию
    }
    throw new Error(message);
  }
}

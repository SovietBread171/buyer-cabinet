import { NextResponse } from 'next/server';
import { STAGES, type Stage } from '@buyer-cabinet/shared';
import { API_URL, ORDER_NUMBER } from '@/lib/config';

/**
 * Прямая ссылка на состояние заявки: /state/offer_ready
 * Переводит заявку на нужный этап и возвращает на карточку заявки.
 * Нужна проверяющему: не нужно кликать переключатель, чтобы увидеть состояние.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ preset: string }> },
): Promise<Response> {
  const { preset } = await context.params;
  const stage = preset as Stage;

  if (STAGES.includes(stage)) {
    try {
      await fetch(`${API_URL}/api/orders/${ORDER_NUMBER}/demo-state`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stage }),
        cache: 'no-store',
      });
    } catch {
      // Если API недоступен, карточка заявки сама покажет экран ошибки.
    }
  }

  return NextResponse.redirect(new URL('/', request.url));
}

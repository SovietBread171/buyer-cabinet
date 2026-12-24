import { NextResponse } from 'next/server';
import { STAGES, type Stage } from '@buyer-cabinet/shared';
import { API_URL, ORDER_NUMBER } from '@/lib/config';

/**
 * Прямая ссылка на состояние заявки: /state/offer_ready
 * Переводит заявку на нужный этап **в демо-сессии посетителя** и возвращает
 * на карточку заявки. Нужна проверяющему: не нужно кликать переключатель.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ preset: string }> },
): Promise<Response> {
  const { preset } = await context.params;
  const stage = preset as Stage;

  if (STAGES.includes(stage)) {
    // Сессию берём из cookie запроса — состояние чужого посетителя не трогаем.
    const sessionId = request.headers
      .get('cookie')
      ?.match(/(?:^|; )demo_session=([^;]+)/)?.[1];

    try {
      await fetch(`${API_URL}/api/orders/${ORDER_NUMBER}/demo-state`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(sessionId ? { 'x-demo-session': decodeURIComponent(sessionId) } : {}),
        },
        body: JSON.stringify({ stage }),
        cache: 'no-store',
      });
    } catch {
      // Если API недоступен, карточка заявки сама покажет экран ошибки.
    }
  }

  // Возвращаем на тот же хост, с которого пришли: иначе cookie сессии
  // окажется на другом origin (например, localhost вместо 127.0.0.1).
  const host = request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') ?? 'http';
  const origin = host ? `${proto}://${host}` : new URL(request.url).origin;

  return NextResponse.redirect(new URL('/', origin));
}

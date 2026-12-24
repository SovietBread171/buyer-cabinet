import { NextResponse, type NextRequest } from 'next/server';

/**
 * Демо-сессия посетителя.
 *
 * Этап заявки, прочитанные уведомления и подтверждение оплаты хранятся
 * отдельно для каждого браузера, иначе один проверяющий менял бы состояние
 * всем остальным. Идентификатор сессии живёт в cookie и уходит в API
 * заголовком X-Demo-Session.
 */
const COOKIE = 'demo_session';
const YEAR = 60 * 60 * 24 * 365;

export function middleware(request: NextRequest) {
  const existing = request.cookies.get(COOKIE)?.value;
  const sessionId = existing && existing.length >= 8 ? existing : crypto.randomUUID();

  // Чтобы серверные компоненты этого же запроса уже видели сессию.
  request.cookies.set(COOKIE, sessionId);

  const response = NextResponse.next({ request });
  if (existing !== sessionId) {
    response.cookies.set(COOKIE, sessionId, {
      path: '/',
      maxAge: YEAR,
      sameSite: 'lax',
      httpOnly: false,
    });
  }
  return response;
}

export const config = {
  matcher: ['/', '/state/:path*'],
};

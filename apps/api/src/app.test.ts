import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { STAGES, type OrderView } from '@buyer-cabinet/shared';
import { buildApp } from './app';
import { openDb, type Db } from './db';

/**
 * Проверки API на реальном приложении: база в памяти, данные — из
 * materials/order.json. Ничего внешнего не требуется.
 */
describe('API кабинета покупателя', () => {
  let app: FastifyInstance;
  let db: Db;

  beforeAll(async () => {
    db = openDb(':memory:');
    const built = await buildApp({ db, logger: false });
    app = built.app;
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    db.close();
  });

  const move = async (stage: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { origin: 'http://localhost:3000' },
      payload: { stage },
    });
    return response;
  };

  it('отдаёт заявку с этапом, позициями и итогом', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/orders/853933' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');

    const view = response.json<OrderView>();
    expect(view.number).toBe('853933');
    expect(view.items).toHaveLength(10);
    expect(view.stage).toBe('matching');
    expect(view.matchedCount).toBe(9);
    expect(view.pendingCount).toBe(1);
    expect(view.totalKopecks).toBe(13178600);
    expect(view.payment.state).toBe('provisional');

    const pending = view.items.find((item) => item.id === 10)!;
    expect(pending.matched).toBe(false);
    expect(pending.priceLabel).toBe('—');
    expect(pending.totalLabel).toBe('—');
  });

  it('отдаёт 404 на несуществующую заявку и 400 на некорректный номер', async () => {
    const notFound = await app.inject({ method: 'GET', url: '/api/orders/999999' });
    expect(notFound.statusCode).toBe(404);

    const bad = await app.inject({ method: 'GET', url: '/api/orders/abc' });
    expect(bad.statusCode).toBe(400);
  });

  it('скачивает PDF-счёт с корректными заголовками', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/orders/853933/invoice.pdf' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="DEMO-853933-v1.pdf"',
    );
    expect(response.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(response.rawPayload.byteLength).toBeGreaterThan(10_000);
  });

  it('режим inline отдаёт тот же файл для просмотра в браузере', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/orders/853933/invoice.pdf?inline=1',
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-disposition']).toContain('inline');
  });

  it('проходит все этапы маршрута и не теряет данные при возврате', async () => {
    for (const stage of STAGES) {
      const response = await move(stage);
      expect(response.statusCode, stage).toBe(200);
      const view = response.json<{ order: OrderView }>().order;
      expect(view.stage, stage).toBe(stage);
      expect(view.route.length, stage).toBeGreaterThanOrEqual(8);
      expect(view.history.length, stage).toBeGreaterThanOrEqual(1);
    }

    const offerReady = (await move('offer_ready')).json<{ order: OrderView }>().order;
    expect(offerReady.matchedCount).toBe(10);
    expect(offerReady.totalKopecks).toBe(13674600);
    expect(offerReady.action.visible).toBe(true);

    const received = (await move('received')).json<{ order: OrderView }>().order;
    expect(received.totalKopecks).toBe(0);
    expect(received.invoice.available).toBe(false);

    // Счёт в состоянии «заявка получена» ещё не сформирован.
    const invoice = await app.inject({ method: 'GET', url: '/api/orders/853933/invoice.pdf' });
    expect(invoice.statusCode).toBe(409);

    // Возврат к учебному состоянию восстанавливает цены и итог.
    const back = (await move('matching')).json<{ order: OrderView }>().order;
    expect(back.matchedCount).toBe(9);
    expect(back.totalKopecks).toBe(13178600);
    expect(back.items[0]!.unitPriceKopecks).toBe(203800);
  });

  it('отклоняет переключение из неизвестного источника и на неизвестный этап', async () => {
    const foreign = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { origin: 'http://evil.example' },
      payload: { stage: 'matching' },
    });
    expect(foreign.statusCode).toBe(403);

    // Неизвестный этап отсекает уже схема тела запроса.
    const unknown = await move('nope');
    expect(unknown.statusCode).toBe(400);

    const malformed = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { origin: 'http://localhost:3000' },
      payload: {},
    });
    expect(malformed.statusCode).toBe(400);
  });

  it('ведёт счётчик уведомлений и обнуляет его после прочтения', async () => {
    await move('matching');

    const before = (await app.inject({ method: 'GET', url: '/api/orders/853933' })).json<OrderView>();
    expect(before.notifications.unreadCount).toBe(2);
    expect(before.notifications.items.map((item) => item.title)).toEqual([
      'Подбираем товары',
      'Заявка получена',
    ]);

    const read = await app.inject({ method: 'POST', url: '/api/orders/853933/notifications/read' });
    expect(read.statusCode).toBe(200);
    const after = (await app.inject({ method: 'GET', url: '/api/orders/853933' })).json<OrderView>();
    expect(after.notifications.unreadCount).toBe(0);
    expect(after.notifications.readAt).not.toBeNull();

    // Переход на новый этап приносит новые уведомления.
    await move('clarification');
    const next = (await app.inject({ method: 'GET', url: '/api/orders/853933' })).json<OrderView>();
    expect(next.notifications.unreadCount).toBe(3);
  });

  it('принимает подтверждение оплаты только на этапе оплаты', async () => {
    await move('awaiting_payment');

    const confirm = await app.inject({ method: 'POST', url: '/api/orders/853933/payment-confirmed' });
    expect(confirm.statusCode).toBe(200);
    const view = confirm.json<{ order: OrderView }>().order;
    expect(view.payment.confirmed).toBe(true);
    expect(view.payment.confirmedLabel).not.toBeNull();
    // Этап не меняется: платёж ещё нужно сверить.
    expect(view.stage).toBe('awaiting_payment');

    // На других этапах подтверждать нечего.
    await move('matching');
    const tooEarly = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/payment-confirmed',
    });
    expect(tooEarly.statusCode).toBe(409);
  });

  it('отдаёт документацию OpenAPI и Swagger UI', async () => {
    const spec = await app.inject({ method: 'GET', url: '/api/openapi.json' });
    expect(spec.statusCode).toBe(200);

    const document = spec.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(document.openapi).toBe('3.1.0');
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/orders/{number}',
        '/api/orders/{number}/invoice.pdf',
        '/api/orders/{number}/notifications/read',
        '/api/orders/{number}/demo-state',
        '/api/orders/{number}/payment-confirmed',
      ]),
    );

    const ui = await app.inject({ method: 'GET', url: '/api/docs' });
    expect(ui.statusCode).toBe(200);
    expect(ui.body).toContain('Swagger UI');
  });

  it('сообщает о здоровье сервиса', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ status: string }>().status).toBe('ok');
  });
});

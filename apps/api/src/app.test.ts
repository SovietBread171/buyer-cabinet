import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { OrderView } from '@buyer-cabinet/shared';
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

  it('отдаёт заявку со статусами, позициями и итогом', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/orders/853933' });
    expect(response.statusCode).toBe(200);

    const view = response.json<OrderView>();
    expect(view.number).toBe('853933');
    expect(view.items).toHaveLength(10);
    expect(view.totals.matchedCount).toBe(9);
    expect(view.totals.pendingCount).toBe(1);
    expect(view.totals.totalKopecks).toBe(13178600);
    expect(view.processing.stage).toBe('matching');
    expect(view.payment.state).toBe('provisional');
    expect(view.invoice.available).toBe(true);

    const pending = view.items.find((item) => item.id === 10)!;
    expect(pending.supplier).toBeNull();
    expect(pending.lineTotalKopecks).toBeNull();

    expect(response.headers['cache-control']).toBe('no-store');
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
      'attachment; filename="invoice-DEMO-853933.pdf"',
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

  it('переключает демо-состояния и не теряет данные при возврате', async () => {
    const move = async (preset: string) => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/orders/853933/demo-state',
        headers: { origin: 'http://localhost:3000' },
        payload: { preset },
      });
      expect(response.statusCode).toBe(200);
      return response.json<{ order: OrderView }>().order;
    };

    const offerReady = await move('offer_ready');
    expect(offerReady.processing.stage).toBe('offer_ready');
    expect(offerReady.payment.state).toBe('awaiting_payment');
    expect(offerReady.totals.matchedCount).toBe(10);
    expect(offerReady.totals.totalKopecks).toBe(13674600);
    expect(offerReady.action.kind).toBe('confirm');

    const received = await move('received');
    expect(received.totals.totalKopecks).toBe(0);
    expect(received.invoice.available).toBe(false);

    // Счёт в состоянии «заявка получена» ещё не сформирован.
    const invoice = await app.inject({ method: 'GET', url: '/api/orders/853933/invoice.pdf' });
    expect(invoice.statusCode).toBe(409);

    // Возврат к учебному состоянию восстанавливает цены и итог.
    const back = await move('matching');
    expect(back.totals.matchedCount).toBe(9);
    expect(back.totals.totalKopecks).toBe(13178600);
    expect(back.items[0]!.unitPriceKopecks).toBe(203800);
  });

  it('отклоняет переключение из неизвестного источника и на неизвестное состояние', async () => {
    const foreign = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { origin: 'http://evil.example' },
      payload: { preset: 'matching' },
    });
    expect(foreign.statusCode).toBe(403);

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { origin: 'http://localhost:3000' },
      payload: { preset: 'nope' },
    });
    expect(unknown.statusCode).toBe(404);

    const malformed = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { origin: 'http://localhost:3000' },
      payload: {},
    });
    expect(malformed.statusCode).toBe(400);
  });

  it('сообщает о здоровье сервиса', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ status: string }>().status).toBe('ok');
  });
});

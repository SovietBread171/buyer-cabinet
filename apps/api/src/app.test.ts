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

  /** Посетитель: свой идентификатор демо-сессии в заголовке. */
  const asUser = (session: string) => ({ 'x-demo-session': session });

  const getOrder = async (session?: string) => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/orders/853933',
      headers: session ? asUser(session) : {},
    });
    return response;
  };

  const move = (session: string, stage: string) =>
    app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { ...asUser(session), origin: 'http://localhost:3000' },
      payload: { stage },
    });

  it('отдаёт исходную заявку: 9 позиций и 131 786 ₽', async () => {
    const response = await getOrder('session-initial');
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
    // Срок отгрузки из учебных данных виден, дата доставки — отдельно.
    expect(pending.shippingEta).toBeNull();
    expect(view.items[0]!.shippingEta).toBe('2-3 рабочих дня после оплаты');
    expect(view.items[0]!.shippingLabel).toBe('Отгрузка');
    expect(view.items[0]!.deliveryValue).toBe('30 декабря');
  });

  it('без демо-сессии всегда отдаёт исходное состояние', async () => {
    await move('session-other', 'delivered');

    const anonymous = await app.inject({ method: 'GET', url: '/api/orders/853933' });
    expect(anonymous.statusCode).toBe(200);
    expect(anonymous.json<OrderView>().stage).toBe('matching');
  });

  it('состояния двух посетителей независимы', async () => {
    // Первый посетитель перебирает этапы и останавливается на доставке.
    for (const stage of STAGES) {
      const response = await move('session-user-a', stage);
      expect(response.statusCode, stage).toBe(200);
    }
    const first = (await getOrder('session-user-a')).json<OrderView>();
    expect(first.stage).toBe('delivered');
    expect(first.totalKopecks).toBe(13674600);

    // Второй посетитель открывает заявку впервые — видит учебные данные.
    const second = (await getOrder('session-user-b')).json<OrderView>();
    expect(second.stage).toBe('matching');
    expect(second.matchedCount).toBe(9);
    expect(second.totalKopecks).toBe(13178600);

    // Первый при этом остаётся на своём этапе.
    expect((await getOrder('session-user-a')).json<OrderView>().stage).toBe('delivered');
  });

  it('переключает этапы и не портит учебные данные', async () => {
    const offerReady = (await move('session-user-c', 'offer_ready')).json<{ order: OrderView }>().order;
    expect(offerReady.matchedCount).toBe(10);
    expect(offerReady.totalKopecks).toBe(13674600);
    expect(offerReady.action.visible).toBe(true);

    const received = (await move('session-user-c', 'received')).json<{ order: OrderView }>().order;
    expect(received.totalKopecks).toBe(0);
    expect(received.invoice.available).toBe(false);

    const back = (await move('session-user-c', 'matching')).json<{ order: OrderView }>().order;
    expect(back.matchedCount).toBe(9);
    expect(back.totalKopecks).toBe(13178600);
    expect(back.items[0]!.unitPriceKopecks).toBe(203800);
    // Десятая позиция снова «в подборе» — цену не подставили.
    expect(back.items[9]!.matched).toBe(false);
    expect(back.items[9]!.priceLabel).toBe('—');
  });

  it('возвращает к исходным данным по кнопке сброса', async () => {
    await move('session-reset', 'delivered');
    const reset = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-reset',
      headers: asUser('session-reset'),
    });
    expect(reset.statusCode).toBe(200);
    const view = reset.json<{ order: OrderView }>().order;
    expect(view.stage).toBe('matching');
    expect(view.totalKopecks).toBe(13178600);
  });

  it('отдаёт 404 на несуществующую заявку и 400 на некорректный номер', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/orders/999999' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/orders/abc' })).statusCode).toBe(400);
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

  it('счёт соответствует переданному этапу, а не чужой сессии', async () => {
    await move('session-pdf', 'offer_ready');

    // Скачиваем счёт для этапа подбора — он должен быть первым, с 9 позициями.
    const matching = await app.inject({
      method: 'GET',
      url: '/api/orders/853933/invoice.pdf?stage=matching',
      headers: asUser('session-pdf'),
    });
    expect(matching.headers['content-disposition']).toBe(
      'attachment; filename="DEMO-853933-v1.pdf"',
    );

    const full = await app.inject({
      method: 'GET',
      url: '/api/orders/853933/invoice.pdf?stage=offer_ready',
      headers: asUser('session-pdf'),
    });
    expect(full.headers['content-disposition']).toBe(
      'attachment; filename="DEMO-853933-v2.pdf"',
    );

    const bad = await app.inject({
      method: 'GET',
      url: '/api/orders/853933/invoice.pdf?stage=nope',
    });
    expect(bad.statusCode).toBe(400);
  });

  it('режим inline отдаёт тот же файл для просмотра в браузере', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/orders/853933/invoice.pdf?inline=1',
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-disposition']).toContain('inline');
  });

  it('ведёт счётчик уведомлений в своей сессии и обнуляет его', async () => {
    await move('session-bell', 'matching');

    const before = (await getOrder('session-bell')).json<OrderView>();
    expect(before.notifications.unreadCount).toBe(2);
    expect(before.notifications.items.map((item) => item.title)).toEqual([
      'Подбираем товары',
      'Заявка получена',
    ]);

    const read = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/notifications/read',
      headers: asUser('session-bell'),
    });
    expect(read.statusCode).toBe(200);

    const after = (await getOrder('session-bell')).json<OrderView>();
    expect(after.notifications.unreadCount).toBe(0);

    // У соседнего посетителя счётчик свой.
    expect((await getOrder('session-bell-neighbour')).json<OrderView>().notifications.unreadCount).toBe(2);

    // Новый этап приносит новые уведомления.
    await move('session-bell', 'clarification');
    expect((await getOrder('session-bell')).json<OrderView>().notifications.unreadCount).toBe(3);
  });

  it('принимает подтверждение оплаты только на этапе оплаты', async () => {
    await move('session-pay', 'awaiting_payment');

    const confirm = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/payment-confirmed',
      headers: asUser('session-pay'),
    });
    expect(confirm.statusCode).toBe(200);
    const view = confirm.json<{ order: OrderView }>().order;
    expect(view.payment.confirmed).toBe(true);
    expect(view.payment.confirmedLabel).not.toBeNull();
    // Этап не меняется: платёж ещё нужно сверить.
    expect(view.stage).toBe('awaiting_payment');
    // Реквизиты получателя нужны только здесь.
    expect(view.paymentBlockVisible).toBe(true);
    expect(view.payment.recipient.inn).toBe('0000000001');

    await move('session-pay', 'matching');
    const tooEarly = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/payment-confirmed',
      headers: asUser('session-pay'),
    });
    expect(tooEarly.statusCode).toBe(409);
  });

  it('требует демо-сессию для изменения состояния', async () => {
    const withoutSession = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { origin: 'http://localhost:3000' },
      payload: { stage: 'delivered' },
    });
    expect(withoutSession.statusCode).toBe(400);
    expect(withoutSession.json<{ error: string }>().error).toBe('session_required');
  });

  it('отклоняет переключение из неизвестного источника и на неизвестный этап', async () => {
    const foreign = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { ...asUser('session-bad'), origin: 'http://evil.example' },
      payload: { stage: 'matching' },
    });
    expect(foreign.statusCode).toBe(403);

    // Неизвестный этап отсекает уже схема тела запроса.
    expect((await move('session-bad', 'nope')).statusCode).toBe(400);

    const malformed = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-state',
      headers: { ...asUser('session-bad'), origin: 'http://localhost:3000' },
      payload: {},
    });
    expect(malformed.statusCode).toBe(400);
  });

  it('отдаёт документацию OpenAPI и Swagger UI', async () => {
    const spec = await app.inject({ method: 'GET', url: '/api/openapi.json' });
    expect(spec.statusCode).toBe(200);

    const document = spec.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(document.openapi).toBe('3.1.0');
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/health',
        '/api/openapi.json',
        '/api/orders/{number}',
        '/api/orders/{number}/invoice.pdf',
        '/api/orders/{number}/notifications/read',
        '/api/orders/{number}/payment-confirmed',
        '/api/orders/{number}/demo-state',
        '/api/orders/{number}/demo-reset',
      ]),
    );

    const ui = await app.inject({ method: 'GET', url: '/api/docs' });
    expect(ui.statusCode).toBe(200);
    expect(ui.body).toContain('Swagger UI');
  });

  it('документирует заголовки сессии, форматы ответов и все этапы', async () => {
    const response = await app.inject('/api/openapi.json');
    const { paths, components } = response.json();
    const prefix = '/api/orders/{number}';
    for (const [path, methods] of Object.entries(paths)) {
      if (!path.startsWith(prefix)) continue;
      for (const [method, operation] of Object.entries(methods as Record<string, unknown>)) {
        expect(operation).toMatchObject({
          parameters: expect.arrayContaining([
            expect.objectContaining({ name: 'number', in: 'path', required: true }),
            expect.objectContaining({ name: 'x-demo-session', in: 'header', required: method === 'post' }),
          ]),
        });
      }
    }
    const pdf = paths[prefix + '/invoice.pdf'].get.responses[200];
    expect(pdf.content['application/pdf'].schema.format).toBe('binary');
    expect(pdf.headers['Content-Disposition']).toBeDefined();
    const schema = components.schemas.OrderView;
    expect(schema.properties.stage.enum).toEqual([...STAGES]);
    for (const stage of STAGES) {
      const { order } = (await move('contract-session', stage)).json();
      expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(Object.keys(order)));
      expect(schema.properties.summaryLabel.enum).toContain(order.summaryLabel);
    }
  });

  it('выдаёт одну сессию на страницу Swagger и разделяет посетителей', async () => {
    const readExamples = async () => {
      const { paths } = (await app.inject('/api/docs/json')).json();
      const prefix = '/api/orders/{number}';
      const operations = [paths[prefix].get, paths[prefix + '/demo-state'].post, paths[prefix + '/demo-reset'].post];
      return operations.map(op => op.parameters.find((p: { name: string }) => p.name === 'x-demo-session').example);
    };
    const first = await readExamples();
    expect(new Set(first).size).toBe(1);
    expect(first[0]).toMatch(/^[a-z0-9-]{36}$/);
    expect((await readExamples())[0]).not.toBe(first[0]);
  });

  it('не создаёт сессию при чтении и запрещает сброс с чужого сайта', async () => {
    const session = 'read-only-session';
    await getOrder(session);
    expect(db.prepare('SELECT id FROM demo_sessions WHERE id = ?').get(session)).toBeUndefined();
    const response = await app.inject({
      method: 'POST',
      url: '/api/orders/853933/demo-reset',
      headers: { ...asUser(session), origin: 'https://other.example' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('сообщает о здоровье сервиса', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ status: string }>().status).toBe('ok');
  });
});

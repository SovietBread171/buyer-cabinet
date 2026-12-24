import cors from '@fastify/cors';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { buildOrderView, findDemoPreset, type OrderView } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb, type Db } from './db';
import { renderInvoicePdf } from './invoice';
import { applyPreset, loadOrder, seedOrder } from './store';

const ORDER_NUMBER_PATTERN = /^\d{4,12}$/;

const demoStateBody = z.object({
  preset: z.string().min(1).max(64),
});

export interface AppOptions {
  db?: Db;
  logger?: boolean;
}

function buildView(db: Db, number: string): OrderView | null {
  const loaded = loadOrder(db, number);
  if (!loaded) return null;
  return buildOrderView({
    record: loaded.record,
    stage: loaded.stage,
    payment: loaded.payment,
    createdAt: loaded.createdAt,
    events: loaded.events,
  });
}

export async function buildApp(options: AppOptions = {}): Promise<{ app: FastifyInstance; db: Db }> {
  const db = options.db ?? openDb();
  seedOrder(db);

  const app = Fastify({
    logger: options.logger ?? true,
    disableRequestLogging: false,
  });

  await app.register(cors, {
    origin: config.corsOrigins,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    maxAge: 600,
  });

  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'buyer-cabinet-api',
    demoMode: config.demoMode,
    time: new Date().toISOString(),
  }));

  /** Заявка глазами покупателя: всё, что нужно странице. */
  app.get<{ Params: { number: string } }>('/api/orders/:number', async (request, reply) => {
    const { number } = request.params;
    if (!ORDER_NUMBER_PATTERN.test(number)) {
      return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
    }
    const view = buildView(db, number);
    if (!view) {
      return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
    }
    return reply.header('Cache-Control', 'no-store').send(view);
  });

  /** Счёт в PDF. Документ собирается из текущих данных заявки. */
  app.get<{ Params: { number: string }; Querystring: { inline?: string } }>(
    '/api/orders/:number/invoice.pdf',
    async (request, reply) => {
      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }
      const view = buildView(db, number);
      if (!view) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }
      if (!view.invoice.available) {
        return reply.code(409).send({
          error: 'invoice_not_available',
          message: view.invoice.unavailableReason ?? 'Счёт ещё не сформирован',
        });
      }

      const pdf = await renderInvoicePdf(view);
      const filename = `invoice-${view.invoice.number}.pdf`;
      const disposition = request.query.inline ? 'inline' : 'attachment';

      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `${disposition}; filename="${filename}"`)
        .header('Content-Length', String(pdf.byteLength))
        .header('Cache-Control', 'no-store')
        .send(pdf);
    },
  );

  /**
   * Переключение демонстрационного состояния.
   * Только для прототипа: в продукте статусы меняет сотрудник в учётной системе,
   * а такая ручка была бы закрыта правами доступа.
   */
  app.post<{ Params: { number: string } }>(
    '/api/orders/:number/demo-state',
    async (request, reply) => {
      if (!config.demoMode) {
        return reply.code(403).send({ error: 'demo_disabled', message: 'Демо-режим отключён' });
      }

      const origin = request.headers.origin;
      if (origin && !config.corsOrigins.includes(origin)) {
        return reply.code(403).send({ error: 'forbidden_origin', message: 'Источник запроса не разрешён' });
      }

      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }

      const parsed = demoStateBody.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'bad_request', message: 'Ожидается { preset: string }' });
      }

      const preset = findDemoPreset(parsed.data.preset);
      if (!preset) {
        return reply.code(404).send({ error: 'unknown_preset', message: 'Неизвестное демо-состояние' });
      }

      const existing = loadOrder(db, number);
      if (!existing) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }

      applyPreset(db, number, preset);
      const view = buildView(db, number);
      return reply.header('Cache-Control', 'no-store').send({ applied: preset.key, order: view });
    },
  );

  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({ error: 'not_found', message: `Нет такого маршрута: ${request.method} ${request.url}` }),
  );

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ err: error }, 'Ошибка обработки запроса');
    const status = typeof error.statusCode === 'number' && error.statusCode >= 400 ? error.statusCode : 500;
    return reply.code(status).send({
      error: status === 500 ? 'internal_error' : 'request_error',
      message: status === 500 ? 'Внутренняя ошибка сервера' : error.message,
    });
  });

  return { app, db };
}

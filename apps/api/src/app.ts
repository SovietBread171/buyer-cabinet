import cors from '@fastify/cors';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { STAGES, buildOrderView, type OrderView, type Stage } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb, type Db } from './db';
import { renderInvoicePdf } from './invoice';
import { applyStage, loadOrder, seedOrder } from './store';

const ORDER_NUMBER_PATTERN = /^\d{4,12}$/;

const demoStageBody = z.object({
  stage: z.string().min(1).max(64),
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
    createdAt: loaded.createdAt,
  });
}

export async function buildApp(options: AppOptions = {}): Promise<{ app: FastifyInstance; db: Db }> {
  const db = options.db ?? openDb();
  seedOrder(db);

  const app = Fastify({
    logger: options.logger ?? true,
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
          message: 'Счёт появится, когда мы подберём товары и зафиксируем цены',
        });
      }

      const pdf = await renderInvoicePdf(view);
      // Имя файла соответствует версии счёта: предварительный, полный, окончательный.
      const filename = `${view.invoice.number}-v${view.invoice.version}.pdf`;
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
   * Переключение демо-этапа заявки.
   * Только для прототипа: в продукте этапы двигает учётная система,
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

      const parsed = demoStageBody.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'bad_request', message: 'Ожидается { stage: string }' });
      }

      const stage = parsed.data.stage as Stage;
      if (!STAGES.includes(stage)) {
        return reply.code(404).send({ error: 'unknown_stage', message: 'Неизвестный этап заявки' });
      }

      const existing = loadOrder(db, number);
      if (!existing) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }

      applyStage(db, number, stage);
      const view = buildView(db, number);
      return reply.header('Cache-Control', 'no-store').send({ applied: stage, order: view });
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

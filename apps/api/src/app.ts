import cors from '@fastify/cors';
import swagger, { type FastifyDynamicSwaggerOptions } from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyPluginAsync,
} from 'fastify';
import { z } from 'zod';
import { STAGES, buildOrderView, type OrderView, type Stage } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb, type Db } from './db';
import { renderInvoicePdf } from './invoice';
import { errorSchema, orderParams, orderViewSchema } from './openapi';
import {
  applyStage,
  loadOrder,
  markNotificationsRead,
  markPaymentConfirmed,
  seedOrder,
} from './store';

const ORDER_NUMBER_PATTERN = /^\d{4,12}$/;

const demoStageBody = z.object({
  stage: z.string().min(1).max(64),
});

const demoStageSchema = {
  type: 'object',
  required: ['stage'],
  properties: {
    stage: {
      type: 'string',
      enum: [...STAGES],
      description: 'Этап, на который переводится заявка',
    },
  },
} as const;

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
    notificationsReadAt: loaded.notificationsReadAt,
    paymentConfirmedAt: loaded.paymentConfirmedAt,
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

  // --- Документация API: /api/docs (Swagger UI) и /api/openapi.json ---------
  // Пакет объявляет себя через `export =`, поэтому тип плагина приводим явно.
  await app.register(swagger as unknown as FastifyPluginAsync<FastifyDynamicSwaggerOptions>, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Кабинет покупателя — API',
        description:
          'Прототип кабинета покупателя: заявка, её этапы, счёт и уведомления.\n\n' +
          'Все данные учебные. Ручка `POST /api/orders/{number}/demo-state` нужна только для ' +
          'демонстрации состояний: в продукте этапы двигает учётная система, а покупателю ' +
          'доступны только чтение заявки, скачивание счёта и отметка уведомлений прочитанными.',
        version: '1.0.0',
      },
      tags: [
        { name: 'order', description: 'Заявка глазами покупателя' },
        { name: 'invoice', description: 'Счёт на оплату' },
        { name: 'notifications', description: 'Уведомления покупателю' },
        { name: 'demo', description: 'Демо-режим прототипа (в продукте отсутствует)' },
        { name: 'service', description: 'Служебные ручки' },
      ],
      components: { schemas: { OrderView: orderViewSchema, Error: errorSchema } },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/api/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true, defaultModelsExpandDepth: 2 },
    staticCSP: true,
  });

  app.get(
    '/api/openapi.json',
    {
      schema: {
        tags: ['service'],
        summary: 'Спецификация OpenAPI в JSON',
        hide: true,
      },
    },
    async () => app.swagger(),
  );

  app.get(
    '/api/health',
    {
      schema: {
        tags: ['service'],
        summary: 'Проверка доступности сервиса',
        response: {
          200: {
            description: 'Сервис доступен',
            type: 'object',
            properties: {
              status: { type: 'string', examples: ['ok'] },
              service: { type: 'string', examples: ['buyer-cabinet-api'] },
              demoMode: { type: 'boolean' },
              time: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
    },
    async () => ({
      status: 'ok',
      service: 'buyer-cabinet-api',
      demoMode: config.demoMode,
      time: new Date().toISOString(),
    }),
  );

  /** Заявка глазами покупателя: всё, что нужно странице. */
  app.get<{ Params: { number: string } }>(
    '/api/orders/:number',
    {
      schema: {
        tags: ['order'],
        summary: 'Карточка заявки',
        description:
          'Отдаёт представление заявки: этап и маршрут, позиции с группировкой по поставкам, ' +
          'итог, состояние оплаты, счёт, уведомления и реквизиты.',
        params: orderParams,
        response: {
          200: { ...orderViewSchema, description: 'Представление заявки' },
          400: { description: 'Некорректный номер заявки', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }
      const view = buildView(db, number);
      if (!view) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }
      return reply.header('Cache-Control', 'no-store').send(view);
    },
  );

  /** Счёт в PDF. Документ собирается из текущих данных заявки. */
  app.get<{ Params: { number: string }; Querystring: { inline?: string } }>(
    '/api/orders/:number/invoice.pdf',
    {
      schema: {
        tags: ['invoice'],
        summary: 'Счёт на оплату в PDF',
        description:
          'Файл формируется из текущего состояния заявки: версия v1 — предварительный счёт по ' +
          'подобранным позициям, v2 — по всем подобранным, v3 — окончательный (после подтверждения).',
        params: orderParams,
        querystring: {
          type: 'object',
          properties: {
            inline: {
              type: 'string',
              description: 'Любое значение — отдать файл для просмотра в браузере, а не на скачивание',
              examples: ['1'],
            },
          },
        },
        response: {
          400: { description: 'Некорректный номер заявки', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
          409: {
            description: 'Счёт ещё не сформирован (ни одна позиция не подобрана)',
            ...errorSchema,
          },
        },
      },
    },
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

  /** Отметка уведомлений прочитанными. */
  app.post<{ Params: { number: string } }>(
    '/api/orders/:number/notifications/read',
    {
      schema: {
        tags: ['notifications'],
        summary: 'Отметить уведомления прочитанными',
        description:
          'Запоминает время последнего входящего события текущего этапа. Следующее событие ' +
          'снова считается непрочитанным.',
        params: orderParams,
        response: {
          200: {
            description: 'Заявка с обнулённым счётчиком непрочитанных',
            type: 'object',
            properties: {
              notifications: { type: 'object', additionalProperties: true },
              order: orderViewSchema,
            },
          },
          400: { description: 'Некорректный номер заявки', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }
      const view = buildView(db, number);
      if (!view) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }

      const lastIncoming = view.notifications.items[0]?.iso ?? null;
      markNotificationsRead(db, number, lastIncoming);
      const updated = buildView(db, number);

      return reply
        .header('Cache-Control', 'no-store')
        .send({ notifications: updated?.notifications ?? null, order: updated });
    },
  );

  /** Покупатель нажал «Я оплатил счёт»: платёж ещё нужно сверить. */
  app.post<{ Params: { number: string } }>(
    '/api/orders/:number/payment-confirmed',
    {
      schema: {
        tags: ['order'],
        summary: 'Покупатель подтвердил оплату счёта',
        description:
          'Оплата идёт вне сервиса: покупатель платит по реквизитам в своём банке и подтверждает ' +
          'это кнопкой. Этап не меняется — компания сверяет поступление. В демо-режиме отметка ' +
          'сбрасывается при переходе на другой этап.',
        params: orderParams,
        response: {
          200: {
            description: 'Заявка с отметкой о подтверждении оплаты',
            type: 'object',
            additionalProperties: true,
            properties: { order: { ...orderViewSchema, description: 'Представление заявки' } },
          },
          400: { description: 'Некорректный номер заявки', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
          409: {
            description: 'На этом этапе оплата ещё не запрошена',
            ...errorSchema,
          },
        },
      },
    },
    async (request, reply) => {
      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }
      const view = buildView(db, number);
      if (!view) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }
      if (view.stageIndex !== 4) {
        return reply.code(409).send({
          error: 'payment_not_expected',
          message: 'Подтвердить оплату можно только на этапе «Ожидает оплаты»',
        });
      }

      markPaymentConfirmed(db, number);
      const updated = buildView(db, number);
      return reply.header('Cache-Control', 'no-store').send({ order: updated });
    },
  );

  /**
   * Переключение демо-этапа заявки.
   * Только для прототипа: в продукте этапы двигает учётная система,
   * а такая ручка была бы закрыта правами доступа.
   */
  app.post<{ Params: { number: string } }>(
    '/api/orders/:number/demo-state',
    {
      schema: {
        tags: ['demo'],
        summary: 'Перевести заявку на другой этап (демо)',
        description:
          'Ручка прототипа: позволяет увидеть интерфейс на всех десяти этапах. ' +
          'В продукте её нет. Отключена, если DEMO_MODE=false; принимает только источники из CORS_ORIGINS.',
        params: orderParams,
        body: demoStageSchema,
        response: {
          200: {
            description: 'Этап применён, возвращается обновлённое представление',
            type: 'object',
            properties: {
              applied: { type: 'string', enum: [...STAGES] },
              order: orderViewSchema,
            },
          },
          400: { description: 'Ожидается { stage: string }', ...errorSchema },
          403: { description: 'Демо-режим отключён или источник не разрешён', ...errorSchema },
          404: { description: 'Заявка не найдена или неизвестный этап', ...errorSchema },
        },
      },
    },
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

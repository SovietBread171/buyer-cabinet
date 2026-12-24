import cors from '@fastify/cors';
import swagger, { type FastifyDynamicSwaggerOptions } from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyPluginAsync,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { z } from 'zod';
import { DEFAULT_STAGE, STAGES, buildOrderView, type OrderView, type Stage } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb, type Db } from './db';
import { renderInvoicePdf } from './invoice';
import { errorSchema, orderParams, orderViewSchema } from './openapi';
import {
  getSession,
  isValidStage,
  loadOrder,
  markNotificationsRead,
  markPaymentConfirmed,
  resetSession,
  seedOrder,
  setSessionStage,
} from './store';

const ORDER_NUMBER_PATTERN = /^\d{4,12}$/;
/** Идентификатор демо-сессии посетителя: его ставит фронтенд в cookie. */
const SESSION_HEADER = 'x-demo-session';
const SESSION_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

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

function sessionHeader(request: FastifyRequest): string | null {
  const raw = request.headers[SESSION_HEADER];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && SESSION_PATTERN.test(value) ? value : null;
}

/** Эфемерное состояние для запроса без сессии: учебный этап, ничего не сохраняем. */
function statelessSession() {
  return { id: '', stage: DEFAULT_STAGE as Stage, notificationsReadAt: null, paymentConfirmedAt: null };
}

function buildView(db: Db, number: string, stage: Stage, session?: {
  notificationsReadAt: string | null;
  paymentConfirmedAt: string | null;
}): OrderView | null {
  const loaded = loadOrder(db, number);
  if (!loaded) return null;
  return buildOrderView({
    record: loaded.record,
    stage,
    createdAt: loaded.createdAt,
    notificationsReadAt: session?.notificationsReadAt ?? null,
    paymentConfirmedAt: session?.paymentConfirmedAt ?? null,
  });
}

/** Представление заявки для посетителя: этап берётся из его демо-сессии. */
function viewForRequest(db: Db, request: FastifyRequest, number: string): OrderView | null {
  const sessionId = sessionHeader(request);
  if (!sessionId) return buildView(db, number, DEFAULT_STAGE);
  const session = getSession(db, sessionId);
  return buildView(db, number, session.stage, session);
}

function requireSession(request: FastifyRequest, reply: FastifyReply): string | null {
  const sessionId = sessionHeader(request);
  if (!sessionId) {
    void reply.code(400).send({
      error: 'session_required',
      message: `Нужен заголовок ${SESSION_HEADER}: он отделяет состояние одного посетителя от другого`,
    });
    return null;
  }
  return sessionId;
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
    allowedHeaders: ['Content-Type', 'X-Demo-Session'],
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
          'Все данные учебные. Состояние демо (этап заявки, прочитанные уведомления, ' +
          'подтверждение оплаты) хранится **отдельно для каждого посетителя** и определяется ' +
          'заголовком `X-Demo-Session` — поэтому два проверяющих не мешают друг другу. ' +
          'Без заголовка отдаётся исходное состояние учебных данных.\n\n' +
          'Ручки `POST /api/orders/{number}/demo-state` и `.../demo-reset` нужны только для ' +
          'демонстрации: в продукте этапы двигает учётная система.',
        version: '1.0.0',
      },
      tags: [
        { name: 'order', description: 'Заявка глазами покупателя' },
        { name: 'invoice', description: 'Счёт на оплату' },
        { name: 'notifications', description: 'Уведомления покупателю' },
        { name: 'demo', description: 'Демо-режим прототипа (в продукте отсутствует)' },
        { name: 'service', description: 'Служебные ручки' },
      ],
      components: {
        schemas: { OrderView: orderViewSchema, Error: errorSchema },
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/api/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true, defaultModelsExpandDepth: 2 },
    staticCSP: true,
  });

  app.get(
    '/api/openapi.json',
    { schema: { tags: ['service'], summary: 'Спецификация OpenAPI в JSON', hide: true } },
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
          'Отдаёт представление заявки для посетителя: этап и маршрут, позиции с группировкой ' +
          'по поставкам, итог, состояние оплаты, счёт, уведомления и реквизиты. Этап берётся из ' +
          'демо-сессии посетителя (заголовок X-Demo-Session); без заголовка — исходные данные.',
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
      const view = viewForRequest(db, request, number);
      if (!view) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }
      return reply.header('Cache-Control', 'no-store').send(view);
    },
  );

  /** Счёт в PDF. Документ собирается из состояния, переданного в запросе. */
  app.get<{ Params: { number: string }; Querystring: { inline?: string; stage?: string } }>(
    '/api/orders/:number/invoice.pdf',
    {
      schema: {
        tags: ['invoice'],
        summary: 'Счёт на оплату в PDF',
        description:
          'Документ формируется из состояния заявки. Чтобы скачанный файл всегда совпадал с тем, ' +
          'что открыто на экране, страница передаёт этап в параметре `stage` — иначе берётся этап ' +
          'демо-сессии. Версия счёта определяется этапом: v1 — предварительный по 9 позициям, ' +
          'v2 — предварительный по 10, v3 — окончательный.',
        params: orderParams,
        querystring: {
          type: 'object',
          properties: {
            inline: {
              type: 'string',
              description: 'Любое значение — отдать файл для просмотра в браузере, а не на скачивание',
              examples: ['1'],
            },
            stage: {
              type: 'string',
              enum: [...STAGES],
              description: 'Этап, для которого формируется документ (по умолчанию — этап посетителя)',
            },
          },
        },
        response: {
          400: { description: 'Некорректный номер заявки или этап', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
          409: { description: 'Счёт ещё не сформирован (ни одна позиция не подобрана)', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }

      const requestedStage = request.query.stage;
      if (requestedStage !== undefined && !isValidStage(requestedStage)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Неизвестный этап заявки' });
      }

      const view = requestedStage
        ? buildView(db, number, requestedStage)
        : viewForRequest(db, request, number);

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
          'Запоминает время последнего входящего события текущего этапа в демо-сессии посетителя. ' +
          'Следующее событие снова считается непрочитанным.',
        params: orderParams,
        response: {
          200: {
            description: 'Заявка с обнулённым счётчиком непрочитанных',
            type: 'object',
            additionalProperties: true,
            properties: {
              notifications: { type: 'object', additionalProperties: true },
              order: { ...orderViewSchema, description: 'Представление заявки' },
            },
          },
          400: { description: 'Нет демо-сессии или некорректный номер', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const sessionId = requireSession(request, reply);
      if (!sessionId) return reply;

      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }
      const session = getSession(db, sessionId);
      const view = buildView(db, number, session.stage, session);
      if (!view) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }

      markNotificationsRead(db, sessionId, view.notifications.items[0]?.iso ?? null);
      const updated = buildView(db, number, session.stage, getSession(db, sessionId));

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
          400: { description: 'Нет демо-сессии или некорректный номер', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
          409: { description: 'На этом этапе оплата ещё не запрошена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const sessionId = requireSession(request, reply);
      if (!sessionId) return reply;

      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }

      const session = getSession(db, sessionId);
      const view = buildView(db, number, session.stage, session);
      if (!view) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }
      if (view.stageIndex !== 4) {
        return reply.code(409).send({
          error: 'payment_not_expected',
          message: 'Подтвердить оплату можно только на этапе «Ожидает оплаты»',
        });
      }

      markPaymentConfirmed(db, sessionId);
      const updated = buildView(db, number, session.stage, getSession(db, sessionId));
      return reply.header('Cache-Control', 'no-store').send({ order: updated });
    },
  );

  /**
   * Переключение демо-этапа заявки в сессии посетителя.
   * Только для прототипа: в продукте этапы двигает учётная система.
   */
  app.post<{ Params: { number: string } }>(
    '/api/orders/:number/demo-state',
    {
      schema: {
        tags: ['demo'],
        summary: 'Перевести заявку на другой этап (демо)',
        description:
          'Ручка прототипа: позволяет увидеть интерфейс на всех десяти этапах. Меняет этап ' +
          'только в демо-сессии посетителя — другие посетители своих состояний не теряют. ' +
          'В продукте ручки нет. Отключена, если DEMO_MODE=false.',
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
          400: { description: 'Ожидается { stage: string } или нет демо-сессии', ...errorSchema },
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

      const sessionId = requireSession(request, reply);
      if (!sessionId) return reply;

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

      getSession(db, sessionId);
      setSessionStage(db, sessionId, stage);
      const view = buildView(db, number, stage, getSession(db, sessionId));
      return reply.header('Cache-Control', 'no-store').send({ applied: stage, order: view });
    },
  );

  /** Возврат к исходным данным учебной заявки. */
  app.post<{ Params: { number: string } }>(
    '/api/orders/:number/demo-reset',
    {
      schema: {
        tags: ['demo'],
        summary: 'Вернуть заявку к исходным данным (демо)',
        description:
          'Сбрасывает этап, отметку о прочтении уведомлений и подтверждение оплаты в демо-сессии ' +
          'посетителя: заявка снова на этапе учебных данных (9 позиций подобрано, 131 786 ₽).',
        params: orderParams,
        response: {
          200: {
            description: 'Заявка в исходном состоянии',
            type: 'object',
            additionalProperties: true,
            properties: { order: { ...orderViewSchema, description: 'Представление заявки' } },
          },
          400: { description: 'Нет демо-сессии или некорректный номер', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const sessionId = requireSession(request, reply);
      if (!sessionId) return reply;

      const { number } = request.params;
      if (!ORDER_NUMBER_PATTERN.test(number)) {
        return reply.code(400).send({ error: 'bad_request', message: 'Некорректный номер заявки' });
      }
      if (!loadOrder(db, number)) {
        return reply.code(404).send({ error: 'not_found', message: 'Заявка не найдена' });
      }

      getSession(db, sessionId);
      resetSession(db, sessionId);
      const view = buildView(db, number, DEFAULT_STAGE, getSession(db, sessionId));
      return reply.header('Cache-Control', 'no-store').send({ order: view });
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

export { statelessSession };

import type { OpenAPIV3_1 } from 'openapi-types';
import cors from '@fastify/cors';
import swagger, { type FastifyDynamicSwaggerOptions } from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyPluginAsync,
  type FastifyRequest,
  type FastifyReply,
} from 'fastify';
import { randomUUID } from 'node:crypto';
import { DEFAULT_STAGE, STAGES, buildOrderView, type OrderView, type Stage } from '@buyer-cabinet/shared';
import { config } from './config';
import { openDb, type Db } from './db';
import { renderInvoicePdf } from './invoice';
import { errorSchema, invoiceResponse, orderParams, orderViewSchema, sessionHeader, sessionHeaders } from './openapi';
import {
  getSession,
  loadOrder,
  saveSession,
  seedOrder,
} from './store';

type OrderRequest = { Params: { number: string }; Headers: { 'x-demo-session': string } };
const orderRef = { $ref: 'OrderView#' };

const demoStageSchema = {
  type: 'object',
  required: ['stage'],
  examples: [{ stage: 'awaiting_payment' }],
  properties: {
    stage: {
      type: 'string',
      enum: [...STAGES],
      description: 'Этап, на который переводится заявка',
      examples: ['awaiting_payment'],
    },
  },
} as const;

export interface AppOptions {
  db?: Db;
  logger?: boolean;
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
  const sessionId = request.headers[sessionHeader];
  if (typeof sessionId !== 'string') return buildView(db, number, DEFAULT_STAGE);
  const session = getSession(db, sessionId, number);
  return buildView(db, number, session.stage, session);
}

const orderNotFound = { error: 'not_found', message: 'Заявка не найдена' };

function changeDemoStage(db: Db, number: string, sessionId: string, stage: Stage) {
  const view = buildView(db, number, stage);
  if (!view) return null;
  saveSession(db, number, {
    id: sessionId,
    stage,
    notificationsReadAt: null,
    paymentConfirmedAt: null,
  });
  return view;
}

async function guardDemo(request: FastifyRequest, reply: FastifyReply) {
  if (!config.demoMode) {
    return reply.code(403).send({ error: 'demo_disabled', message: 'Демо-режим отключён' });
  }
  const origin = request.headers.origin;
  if (origin && request.headers['sec-fetch-site'] !== 'same-origin' && !config.corsOrigins.includes(origin)) {
    return reply.code(403).send({ error: 'forbidden_origin', message: 'Источник запроса не разрешён' });
  }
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

  await app.register(swagger as unknown as FastifyPluginAsync<FastifyDynamicSwaggerOptions>, {
    refResolver: {
      buildLocalReference: (schema, _base, _fragment, index) => String(schema.$id ?? 'Schema' + index),
    },
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Кабинет покупателя — API',
        description: [
          'Учебная заявка **853933**. Все суммы в полях `*Kopecks` указаны в копейках. Счета не предназначены для оплаты.',
          '### Проверка сценария',
          '1. Откройте **GET /api/orders/{number}**. В исходной заявке подобраны 9 из 10 позиций на 131 786 ₽.',
          '2. В **demo-state** отправьте `{"stage":"awaiting_payment"}`. Десятая позиция увеличит итог до 136 746 ₽.',
          '3. Скачайте PDF и вызовите **payment-confirmed**. Подтверждение покупателя не означает поступление денег.',
          '4. Вызовите **demo-reset**, чтобы вернуться к подбору.',
          '',
          'Swagger подставляет свой `X-Demo-Session` при загрузке страницы. Сохраните его для повторных запросов. Это идентификатор сценария, а не ключ доступа. Без него GET возвращает учебное состояние, POST требует заголовок.',
          '',
          '[Скачать OpenAPI 3.1](/api/openapi.json)',
        ].join('\n'),
        version: '1.0.0',
      },
      tags: [
        { name: 'order', description: 'Заявка глазами покупателя' },
        { name: 'invoice', description: 'Счёт на оплату' },
        { name: 'notifications', description: 'Уведомления покупателю' },
        { name: 'demo', description: 'Демо-режим прототипа (в продукте отсутствует)' },
        { name: 'service', description: 'Состояние сервиса' },
      ],
    },
  });

  app.addSchema({ $id: 'OrderView', ...orderViewSchema });

  await app.register(swaggerUi, {
    transformSpecification(document, _request, reply) {
      // Каждая вкладка Swagger получает собственный пример сессии для всех операций.
      const id = randomUUID();
      reply.header('Cache-Control', 'no-store');
      for (const path of Object.values(document.paths as OpenAPIV3_1.PathsObject)) {
        for (const operation of [path?.get, path?.post]) {
          const header = operation?.parameters?.find(p => 'name' in p && p.name === sessionHeader);
          if (header && 'name' in header) header.example = id;
        }
      }
      return document;
    },
    routePrefix: '/api/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true, defaultModelsExpandDepth: 0, displayRequestDuration: true },
    staticCSP: true,
  });

  app.get(
    '/api/openapi.json',
    {
      schema: {
        tags: ['service'],
        operationId: 'getOpenApi',
        summary: 'Получить спецификацию OpenAPI 3.1',
        response: {
          200: {
            description: 'JSON для импорта в клиент API или генерации типов',
            type: 'object',
            additionalProperties: true,
            required: ['openapi', 'info', 'paths'],
            properties: {
              openapi: { type: 'string', examples: ['3.1.0'] },
              info: { type: 'object', additionalProperties: true },
              paths: { type: 'object', additionalProperties: true },
            },
          },
        },
      },
    },
    async () => app.swagger(),
  );

  app.get(
    '/api/health',
    {
      schema: {
        tags: ['service'],
        operationId: 'health',
        summary: 'Проверка доступности сервиса',
        response: {
          200: {
            description: 'Сервис доступен',
            type: 'object',
            required: ['status', 'service', 'demoMode', 'time'],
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
        operationId: 'getOrder',
        summary: 'Карточка заявки',
        description:
          'Отдаёт представление заявки для посетителя: этап и маршрут, позиции с группировкой ' +
          'по поставкам, итог, состояние оплаты, счёт, уведомления и реквизиты. Этап берётся из ' +
          'демо-сессии посетителя (заголовок X-Demo-Session); без заголовка — исходные данные.',
        params: orderParams,
        headers: sessionHeaders(false),
        response: {
          200: orderRef,
          400: { description: 'Некорректный номер заявки или идентификатор сессии', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const { number } = request.params;
      const view = viewForRequest(db, request, number);
      if (!view) {
        return reply.code(404).send(orderNotFound);
      }
      return reply.header('Cache-Control', 'no-store').send(view);
    },
  );

  /** Счёт в PDF. Документ собирается из состояния, переданного в запросе. */
  app.get<{ Params: { number: string }; Querystring: { inline?: string; stage?: Stage } }>(
    '/api/orders/:number/invoice.pdf',
    {
      schema: {
        tags: ['invoice'],
        operationId: 'downloadInvoice',
        summary: 'Счёт на оплату в PDF',
        description:
          'Документ формируется из состояния заявки. Чтобы скачанный файл всегда совпадал с тем, ' +
          'что открыто на экране, страница передаёт этап в параметре `stage` — иначе берётся этап ' +
          'демо-сессии. Версия счёта определяется этапом: v1 — предварительный по 9 позициям, ' +
          'v2 — предварительный по 10, v3 — окончательный.',
        params: orderParams,
        headers: sessionHeaders(false),
        querystring: {
          type: 'object',
          properties: {
            inline: {
              type: 'string',
              enum: ['0', '1'],
              description: 'Укажите 1 для просмотра в браузере. Без параметра файл скачивается.',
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
          200: invoiceResponse,
          400: { description: 'Некорректный номер, параметр запроса или идентификатор сессии', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
          409: { description: 'Счёт ещё не сформирован (ни одна позиция не подобрана)', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const { number } = request.params;

      const requestedStage = request.query.stage;

      const view = requestedStage
        ? buildView(db, number, requestedStage)
        : viewForRequest(db, request, number);

      if (!view) {
        return reply.code(404).send(orderNotFound);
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
      const disposition = request.query.inline === '1' ? 'inline' : 'attachment';

      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `${disposition}; filename="${filename}"`)
        .header('Content-Length', String(pdf.byteLength))
        .header('Cache-Control', 'no-store')
        .send(pdf);
    },
  );

  /** Отметка уведомлений прочитанными. */
  app.post<OrderRequest>(
    '/api/orders/:number/notifications/read',
    {
      schema: {
        tags: ['notifications'],
        operationId: 'markNotificationsRead',
        summary: 'Отметить уведомления прочитанными',
        description:
          'Запоминает время последнего входящего события текущего этапа в демо-сессии посетителя. ' +
          'Следующее событие снова считается непрочитанным.',
        params: orderParams,
        headers: sessionHeaders(true),
        response: {
          200: {
            description: 'Заявка с обнулённым счётчиком непрочитанных',
            type: 'object',
            additionalProperties: true,
            required: ['order', 'notifications'],
            properties: {
              notifications: orderViewSchema.properties.notifications,
              order: orderRef,
            },
          },
          400: { description: 'Нет демо-сессии или некорректный номер', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const sessionId = request.headers[sessionHeader];
      const { number } = request.params;
      const session = getSession(db, sessionId, number);
      const view = buildView(db, number, session.stage, session);
      if (!view) {
        return reply.code(404).send(orderNotFound);
      }

      session.notificationsReadAt = view.notifications.items[0]?.iso ?? null;
      saveSession(db, number, session);
      const updated = buildView(db, number, session.stage, session);

      return reply
        .header('Cache-Control', 'no-store')
        .send({ notifications: updated?.notifications ?? null, order: updated });
    },
  );

  /** Покупатель нажал «Я оплатил счёт»: платёж ещё нужно сверить. */
  app.post<OrderRequest>(
    '/api/orders/:number/payment-confirmed',
    {
      schema: {
        tags: ['order'],
        operationId: 'confirmPayment',
        summary: 'Покупатель подтвердил оплату счёта',
        description:
          'Оплата идёт вне сервиса: покупатель платит по реквизитам в своём банке и подтверждает ' +
          'это кнопкой. Этап не меняется — компания сверяет поступление. В демо-режиме отметка ' +
          'сбрасывается при переходе на другой этап.',
        params: orderParams,
        headers: sessionHeaders(true),
        response: {
          200: {
            description: 'Заявка с отметкой о подтверждении оплаты',
            type: 'object',
            additionalProperties: true,
            required: ['order'],
            properties: { order: orderRef },
          },
          400: { description: 'Нет демо-сессии или некорректный номер', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
          409: { description: 'На этом этапе оплата ещё не запрошена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const sessionId = request.headers[sessionHeader];
      const { number } = request.params;

      const session = getSession(db, sessionId, number);
      const view = buildView(db, number, session.stage, session);
      if (!view) {
        return reply.code(404).send(orderNotFound);
      }
      if (view.stage !== 'awaiting_payment') {
        return reply.code(409).send({
          error: 'payment_not_expected',
          message: 'Подтвердить оплату можно только на этапе «Ожидает оплаты»',
        });
      }

      session.paymentConfirmedAt ??= new Date().toISOString();
      saveSession(db, number, session);
      const updated = buildView(db, number, session.stage, session);
      return reply.header('Cache-Control', 'no-store').send({ order: updated });
    },
  );

  /**
   * Переключение демо-этапа заявки в сессии посетителя.
   * Только для прототипа: в продукте этапы двигает учётная система.
   */
  app.post<OrderRequest & { Body: { stage: Stage } }>(
    '/api/orders/:number/demo-state',
    {
      preHandler: guardDemo,
      schema: {
        tags: ['demo'],
        operationId: 'setDemoStage',
        summary: 'Перевести заявку на другой этап (демо)',
        description:
          'Показывает любой из десяти этапов без ожидания предыдущих. Меняет этап ' +
          'только в демо-сессии посетителя — другие посетители своих состояний не теряют. ' +
          'При DEMO_MODE=false изменение и сброс этапа отключены.',
        params: orderParams,
        headers: sessionHeaders(true),
        body: demoStageSchema,
        response: {
          200: {
            description: 'Этап применён, возвращается обновлённое представление',
            type: 'object',
            required: ['order', 'applied'],
            properties: {
              applied: { type: 'string', enum: [...STAGES] },
              order: orderRef,
            },
          },
          400: { description: 'Проверьте номер заявки, заголовок X-Demo-Session и значение stage', ...errorSchema },
          403: { description: 'Демо-режим отключён или источник не разрешён', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const sessionId = request.headers[sessionHeader];
      const { number } = request.params;

      const { stage } = request.body;
      const view = changeDemoStage(db, number, sessionId, stage);
      if (!view) return reply.code(404).send(orderNotFound);
      return reply.header('Cache-Control', 'no-store').send({ applied: stage, order: view });
    },
  );

  /** Возврат к исходным данным учебной заявки. */
  app.post<OrderRequest>(
    '/api/orders/:number/demo-reset',
    {
      preHandler: guardDemo,
      schema: {
        tags: ['demo'],
        operationId: 'resetDemo',
        summary: 'Вернуть заявку к исходным данным (демо)',
        description:
          'Сбрасывает этап, отметку о прочтении уведомлений и подтверждение оплаты в демо-сессии ' +
          'посетителя: заявка снова на этапе учебных данных (9 позиций подобрано, 131 786 ₽).',
        params: orderParams,
        headers: sessionHeaders(true),
        response: {
          200: {
            description: 'Заявка в исходном состоянии',
            type: 'object',
            additionalProperties: true,
            required: ['order'],
            properties: { order: orderRef },
          },
          400: { description: 'Нет демо-сессии или некорректный номер', ...errorSchema },
          403: { description: 'Демо-режим отключён или источник не разрешён', ...errorSchema },
          404: { description: 'Заявка не найдена', ...errorSchema },
        },
      },
    },
    async (request, reply) => {
      const sessionId = request.headers[sessionHeader];
      const { number } = request.params;
      const view = changeDemoStage(db, number, sessionId, DEFAULT_STAGE);
      if (!view) return reply.code(404).send(orderNotFound);
      return reply.header('Cache-Control', 'no-store').send({ order: view });
    },
  );

  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({ error: 'not_found', message: `Нет такого маршрута: ${request.method} ${request.url}` }),
  );

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ err: error }, 'Ошибка обработки запроса');
    if (error.validationContext === 'headers') {
      return reply.code(400).send({
        error: 'session_required',
        message: 'Укажите X-Demo-Session из 8–64 букв латиницы, цифр, дефисов или подчёркиваний',
      });
    }
    const status = typeof error.statusCode === 'number' && error.statusCode >= 400 ? error.statusCode : 500;
    return reply.code(status).send({
      error: status === 500 ? 'internal_error' : 'request_error',
      message: status === 500 ? 'Внутренняя ошибка сервера' : error.message,
    });
  });

  return { app, db };
}

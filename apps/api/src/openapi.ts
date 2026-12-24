
import type { OpenAPIV3_1 } from 'openapi-types';

/**
 * JSON-схемы для OpenAPI: документация ручек и одновременно сериализация
 * ответов Fastify. Схемы повторяют типы `OrderView` из `@buyer-cabinet/shared`.
 *
 * `satisfies` сохраняет строковые литералы (нужны типам Fastify) и запрещает
 * случайные опечатки в названиях полей.
 */

type Schema = OpenAPIV3_1.SchemaObject;

const nullableString = { type: ['string', 'null'] as ['string', 'null'] };

export const errorSchema = {
  type: 'object',
  required: ['error', 'message'],
  properties: {
    error: { type: 'string', description: 'Машиночитаемый код ошибки' },
    message: { type: 'string', description: 'Пояснение для человека' },
  },
} satisfies Schema;

export const orderParams = {
  type: 'object',
  required: ['number'],
  properties: {
    number: {
      type: 'string',
      pattern: '^\\d{4,12}$',
      description: 'Номер заявки',
      examples: ['853933'],
    },
  },
} satisfies Schema;

const iconEnum: string[] = [
  'list',
  'search',
  'chat',
  'box',
  'check',
  'truck',
  'pin',
  'document',
  'card',
];

export const orderViewSchema = {
  type: 'object',
  description: 'Представление заявки: всё, что видит покупатель на странице',
  additionalProperties: true,
  required: ['number', 'stage', 'items', 'route', 'notifications'],
  properties: {
    number: { type: 'string', examples: ['853933'] },
    createdAtIso: { type: 'string', format: 'date-time' },
    createdAtLabel: { type: 'string', examples: ['24 декабря 2026'] },
    stage: {
      type: 'string',
      enum: [
        'received',
        'matching',
        'clarification',
        'offer_ready',
        'awaiting_payment',
        'assembly',
        'transit_1',
        'delivered_1',
        'transit_2',
        'delivered',
      ],
      description: 'Этап маршрута заявки',
    },
    stageIndex: { type: 'integer', minimum: 0, maximum: 9 },
    badge: { type: 'string', description: 'Название этапа для бейджа', examples: ['Подбираем товары'] },
    badgeAttention: {
      type: 'boolean',
      description: 'Этап требует внимания покупателя (выделяется цветом)',
    },
    progressTitle: { type: 'string', examples: ['Ход заявки'] },
    route: {
      type: 'array',
      description: 'Шаги маршрута: что пройдено, что сейчас, что дальше',
      items: {
        type: 'object',
        additionalProperties: true,
        properties: {
          id: { type: 'string' },
          label: { type: 'string', examples: ['Подбор'] },
          icon: { type: 'string', enum: iconEnum },
          state: { type: 'string', enum: ['passed', 'present', 'future'] },
          stamp: {
            type: 'string',
            description: 'Время завершения, «Сейчас», «В пути» или план поставки',
            examples: ['24 дек · 14:06', 'План · 30 дек'],
          },
          isDelivery: { type: 'boolean' },
          ariaLabel: { type: 'string' },
        },
      },
    },
    mobileStage: {
      type: 'object',
      additionalProperties: true,
      properties: {
        title: { type: 'string' },
        stamp: { type: 'string' },
        iso: { type: 'string' },
      },
    },
    history: {
      type: 'array',
      description: 'Хронология: новые события первыми',
      items: {
        type: 'object',
        additionalProperties: true,
        properties: {
          id: { type: 'string' },
          icon: { type: 'string', enum: iconEnum },
          iso: { type: 'string' },
          when: { type: 'string', examples: ['24 дек · 13:06'] },
          who: { type: 'string', examples: ['Поставщик'] },
          title: { type: 'string' },
          message: { type: 'string' },
        },
      },
    },
    notifications: {
      type: 'object',
      description: 'Входящие уведомления покупателю и счётчик непрочитанных',
      additionalProperties: true,
      properties: {
        readAt: nullableString,
        unreadCount: { type: 'integer', minimum: 0 },
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: true,
            properties: {
              id: { type: 'string' },
              icon: { type: 'string', enum: iconEnum },
              iso: { type: 'string' },
              when: { type: 'string' },
              who: { type: 'string' },
              title: { type: 'string' },
              message: { type: 'string' },
              unread: { type: 'boolean' },
            },
          },
        },
      },
    },
    payerVisible: {
      type: 'boolean',
      description: 'Реквизиты плательщика показываются только с этапа оплаты',
    },
    shippingEta: {
      type: ['string', 'null'],
      description: 'Самый длинный срок отгрузки среди подобранных позиций',
      examples: ['5-7 рабочих дней после оплаты'],
    },
    items: {
      type: 'array',
      description: 'Позиции заявки',
      items: {
        type: 'object',
        additionalProperties: true,
        properties: {
          id: { type: 'integer', examples: [1] },
          request: { type: 'string', description: 'Формулировка покупателя' },
          name: { type: 'string', description: 'Заголовок строки: товар поставщика или запрос' },
          matched: { type: 'boolean' },
          clarifying: { type: 'boolean' },
          image: { type: 'string' },
          quantity: { type: 'integer' },
          unit: { type: 'string', examples: ['шт.'] },
          quantityLabel: { type: 'string', examples: ['8 шт.'] },
          unitPriceKopecks: { type: ['integer', 'null'], examples: [203800] },
          lineTotalKopecks: { type: ['integer', 'null'], examples: [1630400] },
          priceLabel: { type: 'string', examples: ['2 038 ₽'] },
          totalLabel: { type: 'string', examples: ['16 304 ₽', '—'] },
          sku: nullableString,
          positionLabel: { type: 'string', examples: ['DEMO-001', 'Позиция 10'] },
          smallLabel: { type: 'string' },
          searchText: { type: 'string' },
          batchIndex: { type: 'integer', enum: [0, 1] },
          deliveryLabel: { type: 'string', enum: ['Доставка', 'Доставлено'] },
          deliveryValue: { type: 'string', examples: ['30 декабря', 'Уточняется'] },
          deliveryIso: nullableString,
          deliveryDayLong: nullableString,
        },
      },
    },
    batches: {
      type: 'array',
      description: 'Поставки: состав, плановая дата и состояние',
      items: {
        type: 'object',
        additionalProperties: true,
        properties: {
          index: { type: 'integer', enum: [0, 1] },
          title: { type: 'string', examples: ['Первая поставка'] },
          day: { type: 'string', examples: ['30 декабря'] },
          dayLong: { type: 'string', examples: ['30 декабря 2026'] },
          iso: { type: 'string' },
          state: { type: 'string', enum: ['По плану', 'На сборке', 'В пути', 'Получено'] },
          icon: { type: 'string', enum: ['truck', 'check', 'clock'] },
          itemIds: { type: 'array', items: { type: 'integer' } },
        },
      },
    },
    matchedCount: { type: 'integer' },
    pendingCount: { type: 'integer' },
    totalKopecks: { type: 'integer', examples: [13178600] },
    totalLabel: { type: 'string', examples: ['131 786 ₽'] },
    summaryLabel: { type: 'string', enum: ['Итого', 'За 9 позиций', 'Оплачено'] },
    amountLabel: { type: 'string', examples: ['131 786 ₽', 'В расчёте'] },
    countLabel: { type: 'string', examples: ['Подобрано 9 из 10'] },
    info: { type: 'string', description: 'Пояснение к итогу на текущем этапе' },
    action: {
      type: 'object',
      additionalProperties: true,
      properties: {
        visible: { type: 'boolean' },
        label: { type: 'string', examples: ['Подтвердить предложение'] },
      },
    },
    invoice: {
      type: 'object',
      additionalProperties: true,
      properties: {
        number: { type: 'string', examples: ['DEMO-853933'] },
        kind: { type: 'string', enum: ['Предварительный', 'Окончательный', 'Оплачен'] },
        version: { type: 'integer', enum: [1, 2, 3] },
        available: { type: 'boolean' },
        path: nullableString,
        downloadName: { type: 'string', examples: ['DEMO-853933-v1.pdf'] },
        fileLabel: { type: 'string', examples: ['Предварительный · PDF'] },
      },
    },
    payment: {
      type: 'object',
      additionalProperties: true,
      properties: {
        state: {
          type: 'string',
          enum: ['not_issued', 'provisional', 'awaiting_payment', 'paid', 'refunded'],
        },
        title: { type: 'string' },
        short: { type: 'string' },
        description: { type: 'string' },
        dueLabel: { type: 'string', examples: ['25 декабря 2026'] },
        purpose: { type: 'string', examples: ['Оплата счёта № DEMO-853933'] },
        confirmed: {
          type: 'boolean',
          description: 'Покупатель нажал «Я оплатил счёт» — платёж ждёт сверки',
        },
        confirmedLabel: nullableString,
        steps: { type: 'array', items: { type: 'string' } },
        recipient: {
          type: 'object',
          additionalProperties: true,
          description: 'Реквизиты получателя платежа (учебные)',
          properties: {
            name: { type: 'string' },
            inn: { type: 'string' },
            kpp: { type: 'string' },
            bank: { type: 'string' },
            bik: { type: 'string' },
            account: { type: 'string' },
          },
        },
      },
    },
    payer: {
      type: 'object',
      additionalProperties: true,
      properties: {
        name: { type: 'string', examples: ['ООО Учебный покупатель'] },
        inn: { type: 'string', examples: ['0000000000'] },
        kpp: { type: 'string', examples: ['000000000'] },
        address: { type: 'string' },
        email: { type: 'string' },
        isFictional: { type: 'boolean' },
      },
    },
    demo: {
      type: 'object',
      additionalProperties: true,
      properties: {
        scenarios: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: true,
            properties: {
              index: { type: 'integer' },
              title: { type: 'string' },
            },
          },
        },
      },
    },
  },
} satisfies Schema;

import { PAYMENT_STATES, STAGES, STAGE_META } from '@buyer-cabinet/shared';
import type { OpenAPIV3_1 } from 'openapi-types';

type Schema = OpenAPIV3_1.SchemaObject;

export const sessionHeader = 'x-demo-session';

export function sessionHeaders(required: boolean) {
  return {
    type: 'object',
    required: required ? [sessionHeader] : [],
    properties: {
      [sessionHeader]: {
        type: 'string',
        pattern: '^[A-Za-z0-9_-]{8,64}$',
        description: 'Идентификатор демонстрации. Используйте одно значение во всех запросах. От 8 до 64 латинских букв, цифр, дефисов или подчёркиваний.',
        examples: ['demo-853933'],
      },
    },
  };
}

export const invoiceResponse = {
  description: 'Учебный PDF в рублях. Имя файла содержит номер и версию счёта.',
  headers: {
    'Content-Disposition': { type: 'string', example: 'attachment; filename="DEMO-853933-v1.pdf"' },
    'Cache-Control': { type: 'string', example: 'no-store' },
  },
  content: {
    'application/pdf': { schema: { type: 'string', format: 'binary' } },
  },
};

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
  required: ['number', 'stage', 'items', 'route', 'notifications', 'payer', 'payment', 'invoice', 'totalKopecks', 'matchedCount', 'pendingCount'],
  properties: {
    number: { type: 'string', examples: ['853933'] },
    createdAtIso: { type: 'string', format: 'date-time' },
    createdAtLabel: { type: 'string', examples: ['24 декабря 2026'] },
    stage: {
      type: 'string',
      enum: [...STAGES],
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
    paymentBlockVisible: {
      type: 'boolean',
      description: 'Показывать ли инструкцию и банковские реквизиты получателя платежа',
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
          shippingEta: {
            type: ['string', 'null'],
            description: 'Срок отгрузки после оплаты. До подбора товара значение равно null.',
            examples: ['2-3 рабочих дня после оплаты'],
          },
          shippingLabel: { type: 'string', enum: ['Отгрузка', 'Отгружено'] },
          offer: {
            type: ['object', 'null'],
            description: 'Вариант поставщика. До согласования может быть виден, но не включён в итог.',
            properties: {
              name: { type: 'string' },
              sku: { type: 'string' },
              unitPriceKopecks: { type: 'integer' },
              unitPriceLabel: { type: 'string' },
              lineTotalKopecks: { type: 'integer' },
              lineTotalLabel: { type: 'string' },
            },
          },
          page: {
            type: 'object',
            description: 'Подробности позиции и доступное действие покупателя.',
            properties: {
              heading: { type: 'string' },
              skuLabel: nullableString,
              priceLabel: nullableString,
              totalLabel: nullableString,
              shippingLabel: { type: 'string' },
              shippingValue: { type: 'string' },
              deliveryLabel: { type: 'string' },
              deliveryValue: { type: 'string' },
              statusLabel: nullableString,
              note: nullableString,
              action: {
                type: ['object', 'null'],
                properties: {
                  label: { type: 'string' },
                  targetStage: { type: 'string', enum: [...STAGES] },
                },
              },
            },
          },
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
    totalKopecks: { type: 'integer', description: 'Сумма подобранных позиций в копейках', examples: [13178600] },
    totalLabel: { type: 'string', examples: ['131 786 ₽'] },
    summaryLabel: { type: 'string', enum: [...new Set(STAGES.map(stage => STAGE_META[stage].summaryLabel))] },
    amountLabel: { type: 'string', examples: ['131 786 ₽', 'В расчёте'] },
    countLabel: { type: 'string', examples: ['Подобрано 9 из 10'] },
    info: { type: 'string', description: 'Пояснение к итогу на текущем этапе' },
    notice: {
      type: ['object', 'null'],
      description: 'Запрос на уточнение позиции.',
      properties: {
        visible: { type: 'boolean' },
        title: { type: 'string' },
        text: { type: 'string' },
        itemId: { type: 'integer' },
      },
    },
    action: {
      type: 'object',
      additionalProperties: true,
      properties: {
        visible: { type: 'boolean' },
        targetStage: { type: ['string', 'null'], enum: [...STAGES, null] },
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
          enum: [...PAYMENT_STATES],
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
        note: { type: 'string' },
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

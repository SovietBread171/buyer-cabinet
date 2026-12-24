/** Сырые данные заявки — соответствуют materials/order.json. */

export type ItemStatus = 'matched' | 'pending';

export interface OrderItemRecord {
  id: number;
  /** Позиция в том виде, как её сформулировал покупатель. */
  clientName: string;
  /** Что подобрал сотрудник у поставщика. null — позиция ещё не подобрана. */
  supplierName: string | null;
  supplierSku: string | null;
  quantity: number;
  unit: string;
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  /** Срок отгрузки, если известен. */
  shippingEta: string | null;
  status: ItemStatus;

  /**
   * Подобранное предложение поставщика из учётной системы. Заполнено и для
   * позиции, которая ещё «в подборе»: на странице позиции покупатель видит,
   * что ему предлагают, и может согласовать замену.
   */
  offer?: {
    supplierName: string | null;
    supplierSku: string | null;
    unitPriceKopecks: number | null;
    shippingEta: string | null;
  };
}

export interface PayerRecord {
  name: string;
  inn: string;
  kpp: string;
  address: string;
  email: string;
  isFictional: boolean;
  note?: string;
}

export interface InvoiceRecord {
  number: string;
  filename: string;
  url?: string;
  isTraining: boolean;
  note?: string;
}

/** Заявка целиком — как она приходит из учётной системы. */
export interface OrderRecord {
  number: string;
  currency: 'RUB';
  /** Статус оплаты из учётной системы: unpaid / paid / ... */
  paymentStatus: string;
  payer: PayerRecord;
  invoice: InvoiceRecord;
  items: OrderItemRecord[];
  processingNote?: string;

  /**
   * Служебные поля исходных данных. В расчётах не используются — только для
   * сверки: приложение считает итог само и падает, если он не совпал с этими.
   */
  processedCount?: number;
  totalCount?: number;
  totalKopecks?: number;
}

export interface OrderEventRecord {
  id: number;
  at: string;
  kind: 'info' | 'action' | 'done' | 'warn';
  title: string;
  description?: string | null;
}

/**
 * Настройки фронтенда.
 *
 * API_URL используется серверными компонентами Next.js, NEXT_PUBLIC_API_URL —
 * браузером (кнопка скачивания счёта и переключатель демо-состояний).
 */
export const API_URL =
  process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';

export const PUBLIC_API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';

/** В прототипе показывается одна заявка — из учебных данных. */
export const ORDER_NUMBER = process.env.NEXT_PUBLIC_ORDER_NUMBER ?? '853933';

export const SELLER_NAME = 'ООО «Учебный поставщик»';

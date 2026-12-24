import type { OrderView } from '@buyer-cabinet/shared';
import { API_URL, ORDER_NUMBER } from './config';

/** Серверный запрос карточки заявки. Кэш отключён: статус меняется. */
export async function fetchOrderView(): Promise<OrderView> {
  const response = await fetch(`${API_URL}/api/orders/${ORDER_NUMBER}`, {
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`API ответил кодом ${response.status}`);
  }

  return (await response.json()) as OrderView;
}

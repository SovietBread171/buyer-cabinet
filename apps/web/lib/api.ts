import { cache } from 'react';
import type { OrderView } from '@buyer-cabinet/shared';
import { API_URL, ORDER_NUMBER } from './config';

/** Серверный запрос представления заявки. Кэш отключён: этап меняется. */
export const getOrderView = cache(async (): Promise<OrderView> => {
  const response = await fetch(`${API_URL}/api/orders/${ORDER_NUMBER}`, {
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`API ответил кодом ${response.status}`);
  }

  return (await response.json()) as OrderView;
});

/**
 * Счётчик непрочитанных уведомлений в заголовке вкладки браузера.
 * Так же выглядит вкладка почтового клиента: «(2) Заявка № 853933».
 */
export function titleWithUnread(view: OrderView, base: string): string {
  const unread = view.notifications.unreadCount;
  return unread > 0 ? `(${unread}) ${base}` : base;
}

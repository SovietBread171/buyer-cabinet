import type { Metadata } from 'next';
import { ApiUnavailable } from '@/components/cabinet/ApiUnavailable';
import { Cabinet } from '@/components/cabinet/Cabinet';
import { getOrderView, titleWithUnread } from '@/lib/api';

// Этап заявки меняется во времени — страница всегда собирается на сервере заново.
export const dynamic = 'force-dynamic';

// Заголовок вкладки отдаём уже со счётчиком непрочитанных: так его видно
// сразу, ещё до загрузки скриптов.
export async function generateMetadata(): Promise<Metadata> {
  try {
    const view = await getOrderView();
    return { title: titleWithUnread(view, `Заявка № ${view.number} · Кабинет покупателя`) };
  } catch {
    return { title: 'Заявка № 853933' };
  }
}

export default async function OrderPage() {
  try {
    const view = await getOrderView();
    return <Cabinet initialView={view} />;
  } catch (error) {
    return <ApiUnavailable details={error instanceof Error ? error.message : undefined} />;
  }
}

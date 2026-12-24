import { ApiUnavailable } from '@/components/cabinet/ApiUnavailable';
import { Cabinet } from '@/components/cabinet/Cabinet';
import { fetchOrderView } from '@/lib/api';

// Этап заявки меняется во времени — страница всегда собирается на сервере заново.
export const dynamic = 'force-dynamic';

export default async function OrderPage() {
  try {
    const view = await fetchOrderView();
    return <Cabinet initialView={view} />;
  } catch (error) {
    return <ApiUnavailable details={error instanceof Error ? error.message : undefined} />;
  }
}

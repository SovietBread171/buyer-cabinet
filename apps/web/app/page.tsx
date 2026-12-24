import type { OrderView } from '@buyer-cabinet/shared';
import { ActionBanner } from '@/components/ActionBanner';
import { ApiUnavailable } from '@/components/ApiUnavailable';
import { EventsCard } from '@/components/EventsCard';
import { InvoiceCard } from '@/components/InvoiceCard';
import { OrderTitle } from '@/components/OrderTitle';
import { PayerCard } from '@/components/PayerCard';
import { PipelineCard } from '@/components/PipelineCard';
import { PositionsCard } from '@/components/PositionsCard';
import { SiteHeader } from '@/components/SiteHeader';
import { TotalsCard } from '@/components/TotalsCard';
import { fetchOrderView } from '@/lib/api';

// Статус заявки меняется во времени — страница всегда собирается на сервере заново.
export const dynamic = 'force-dynamic';

export default async function OrderPage() {
  let view: OrderView;
  try {
    view = await fetchOrderView();
  } catch (error) {
    return <ApiUnavailable details={error instanceof Error ? error.message : undefined} />;
  }

  return (
    <div className="min-h-dvh">
      <SiteHeader view={view} />

      <main className="mx-auto w-full max-w-[1120px] px-4 pt-6 pb-14 sm:px-6 lg:px-8">
        <OrderTitle view={view} />
        <ActionBanner view={view} />

        <div className="order-grid mt-5">
          <div className="[grid-area:pipeline]">
            <PipelineCard view={view} />
          </div>
          <div className="flex flex-col gap-5 [grid-area:aside]">
            <TotalsCard view={view} />
            <InvoiceCard view={view} />
            <PayerCard view={view} />
          </div>
          <div className="[grid-area:positions]">
            <PositionsCard view={view} />
          </div>
          <div className="[grid-area:events]">
            <EventsCard view={view} />
          </div>
        </div>

        <footer className="mt-8 border-t border-line pt-5 text-[12px] leading-relaxed text-faint">
          <p>
            Прототип кабинета покупателя. Реквизиты, товары, суммы и счёт — учебные, вымышленные;
            документы не предназначены для оплаты.
          </p>
        </footer>
      </main>
    </div>
  );
}

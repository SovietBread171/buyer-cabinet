import type { OrderView } from '@buyer-cabinet/shared';
import { invoiceUrl } from '@/lib/url';
import { paymentTone } from '@/lib/ui';
import { StatusBadge } from './StatusBadge';
import { DownloadIcon, InfoIcon } from './icons';

/** Счёт: отдельный блок, потому что это отдельная от обработки сущность. */
export function InvoiceCard({ view }: { view: OrderView }) {
  const { invoice } = view;

  return (
    <section className="card px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] leading-tight font-semibold text-ink">Счёт на оплату</h2>
        <StatusBadge tone={paymentTone(view.payment.state)}>{invoice.statusTitle}</StatusBadge>
      </div>

      <div className="mt-3">
        <p className="text-[15px] font-medium text-ink">{invoice.title}</p>
        <p className="mt-0.5 text-[12.5px] text-muted">
          {invoice.isTraining ? 'Учебный документ, не для реальных платежей' : 'PDF, А4'}
        </p>
      </div>

      {invoice.available && invoice.path ? (
        <>
          <a
            href={invoiceUrl(invoice.path)}
            className="mt-3.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#0f3f49]"
          >
            <DownloadIcon />
            Скачать счёт PDF
          </a>
          <a
            href={`${invoiceUrl(invoice.path)}?inline=1`}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-[12.5px] text-brand hover:underline"
          >
            Открыть в браузере
          </a>
          {invoice.preliminary ? (
            <p className="mt-3 flex items-start gap-2 rounded-[10px] bg-warn-soft px-3 py-2.5 text-[12.5px] leading-snug text-ink-soft">
              <InfoIcon width={15} height={15} className="mt-0.5 shrink-0 text-warn" />
              <span>
                Счёт предварительный: он включает только подобранные позиции. Оплачивать его пока не
                нужно — после завершения подбора мы выставим окончательный.
              </span>
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-3.5 rounded-[10px] bg-[#f7f8fa] px-3 py-2.5 text-[12.5px] leading-snug text-muted">
            {invoice.unavailableReason}
          </p>
          <span className="mt-3.5 inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-line px-4 text-[14px] font-medium text-faint">
            <DownloadIcon />
            Счёт ещё не сформирован
          </span>
        </>
      )}

      {invoice.note && invoice.available ? (
        <p className="mt-3 text-[12px] leading-snug text-faint">{invoice.note}</p>
      ) : null}
    </section>
  );
}

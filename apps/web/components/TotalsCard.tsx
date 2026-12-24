import { formatKopecks, type OrderView } from '@buyer-cabinet/shared';
import { paymentTone } from '@/lib/ui';
import { StatusBadge } from './StatusBadge';
import { AlertIcon, ClockIcon, WalletIcon } from './icons';

/**
 * Итог по заявке. Ключевая мысль блока: сумма считается только по
 * подобранным позициям и ещё может измениться — покупатель не должен
 * воспринимать её как окончательную, пока подбор не завершён.
 */
export function TotalsCard({ view }: { view: OrderView }) {
  const { totals, payment } = view;

  return (
    <section className="card px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] leading-tight font-semibold text-ink">Итог по заявке</h2>
        <StatusBadge tone={paymentTone(payment.state)}>{payment.title}</StatusBadge>
      </div>

      <p className="mt-3 text-[28px] leading-none font-semibold tracking-tight text-ink tabular-nums">
        {formatKopecks(totals.totalKopecks)}
      </p>
      <p className="mt-1.5 text-[13px] text-muted">{totals.caption}</p>

      {totals.matchedCount === 0 ? (
        <p className="mt-3 text-[13px] leading-snug text-muted">
          Мы ещё не подобрали ни одной позиции — сумма появится, когда появятся цены.
        </p>
      ) : null}

      {totals.pendingNote ? (
        <div className="mt-3.5 flex items-start gap-2 rounded-[10px] border border-warn/20 bg-warn-soft px-3 py-2.5">
          <AlertIcon width={15} height={15} className="mt-0.5 shrink-0 text-warn" />
          <div className="min-w-0">
            {totals.matchedCount > 0 ? (
              <p className="text-[12.5px] leading-snug text-ink-soft">
                <span className="text-[13.5px] font-semibold text-ink tabular-nums">
                  + {totals.pendingCount} {totals.pendingCount === 1 ? 'позиция' : 'позиции'}
                </span>{' '}
                {totals.pendingCount === 1 ? 'ещё не оценена' : 'ещё не оценены'}
              </p>
            ) : null}
            <p className="mt-1 text-[12.5px] leading-snug text-ink-soft">{totals.pendingNote}</p>
          </div>
        </div>
      ) : null}

      {totals.changeNote ? (
        <p className="mt-3 text-[13px] leading-snug text-ink-soft">{totals.changeNote}</p>
      ) : (
        <p className="mt-3 text-[13px] leading-snug text-ok">
          Все позиции подобраны — итог окончательный.
        </p>
      )}

      <dl className="mt-4 space-y-2.5 border-t border-line pt-3.5 text-[13px]">
        {totals.shippingEta ? (
          <div className="flex items-start gap-2">
            <ClockIcon className="mt-0.5 shrink-0 text-faint" />
            <div>
              <dt className="inline text-muted">Срок отгрузки: </dt>
              <dd className="inline font-medium text-ink">{totals.shippingEta}</dd>
              {totals.shippingNote ? (
                <p className="mt-0.5 text-[12px] leading-snug text-faint">{totals.shippingNote}</p>
              ) : null}
            </div>
          </div>
        ) : null}
        <div className="flex items-start gap-2">
          <WalletIcon className="mt-0.5 shrink-0 text-faint" />
          <div>
            <dt className="inline text-muted">Оплата: </dt>
            <dd className="inline text-ink-soft">{payment.description}</dd>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-faint" />
          <p className="text-muted">{totals.vatNote}</p>
        </div>
      </dl>
    </section>
  );
}

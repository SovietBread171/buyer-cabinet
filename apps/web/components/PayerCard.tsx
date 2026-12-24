import type { OrderView } from '@buyer-cabinet/shared';
import { BuildingIcon } from './icons';

/** Реквизиты плательщика — то, что покупатель сверяет в первую очередь. */
export function PayerCard({ view }: { view: OrderView }) {
  const { payer } = view;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'ИНН', value: payer.inn, mono: true },
    { label: 'КПП', value: payer.kpp, mono: true },
    { label: 'Адрес', value: payer.address },
    { label: 'E-mail', value: payer.email },
  ];

  return (
    <section className="card px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[15px] leading-tight font-semibold text-ink">Плательщик</h2>
        <BuildingIcon className="shrink-0 text-faint" />
      </div>

      <p className="mt-3 text-[14.5px] leading-snug font-medium text-ink">{payer.name}</p>

      <dl className="mt-3 space-y-2 border-t border-line pt-3 text-[13px]">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 text-muted">{row.label}</dt>
            <dd
              className={`min-w-0 text-right break-words text-ink ${row.mono ? 'font-mono text-[12.5px] tabular-nums' : ''}`}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      {payer.isFictional ? (
        <p className="mt-3.5 rounded-[10px] bg-[#f7f8fa] px-3 py-2.5 text-[12px] leading-snug text-muted">
          {payer.note ?? 'Вымышленные учебные реквизиты. Не для реальных платежей.'}
        </p>
      ) : null}
    </section>
  );
}

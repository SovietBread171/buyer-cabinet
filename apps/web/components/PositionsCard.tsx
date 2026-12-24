import { formatKopecks, type ItemView, type OrderView } from '@buyer-cabinet/shared';
import { SectionCard } from './SectionCard';
import { ClockIcon, SearchIcon, TurnIcon } from './icons';

const PENDING_ROW_CLASS = 'bg-[#fffcf5]';

function PositionsSummary({ view }: { view: OrderView }) {
  const { matchedCount, pendingCount, totalCount } = view.totals;
  const parts = [`${totalCount} ${plural(totalCount)}`];
  parts.push(`${matchedCount} ${plural(matchedCount)} ${matchedCount === 1 ? 'подобрана' : 'подобраны'}`);
  if (pendingCount > 0) parts.push(`${pendingCount} ожидает подбора`);
  return <>{parts.join(' · ')}</>;
}

function plural(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'позиция';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'позиции';
  return 'позиций';
}

function SupplierLine({ item }: { item: ItemView }) {
  if (!item.supplier) return null;
  return (
    <div className="mt-1 flex items-start gap-1.5">
      <TurnIcon className="mt-0.5 shrink-0 text-faint" />
      <div className="min-w-0">
        <p className="text-[13px] leading-snug text-ink-soft">{item.supplier.name}</p>
        {item.supplier.sku ? (
          <p className="mt-0.5 font-mono text-[11px] leading-none text-faint">
            {item.supplier.sku}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function PendingHint() {
  return (
    <div className="mt-1 flex items-start gap-1.5">
      <SearchIcon className="mt-0.5 shrink-0 text-warn" />
      <p className="text-[13px] leading-snug text-ink-soft">
        Подбираем аналог у поставщиков. Цену и срок сообщим, как только закончим подбор.
      </p>
    </div>
  );
}

function EtaLine({ eta }: { eta: string }) {
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-[12px] leading-snug text-muted">
      <ClockIcon className="mt-px shrink-0" />
      <span>Отгрузка: {eta}</span>
    </p>
  );
}

function PendingChip() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-1 text-[11.5px] leading-none font-medium text-warn">
      Ожидает подбора
    </span>
  );
}

/** Таблица позиций для широкого экрана. */
function PositionsTable({ view }: { view: OrderView }) {
  return (
    <table className="w-full border-collapse text-left" data-testid="positions-table">
      <caption className="sr-only">
        Позиции заявки: что запросил покупатель, что предложено поставщиком, количество, цена, сумма и
        срок отгрузки
      </caption>
      <thead>
        <tr className="border-b border-line">
          <th scope="col" className="w-11 px-5 py-3 text-[11px] font-medium tracking-wide text-faint uppercase">
            №
          </th>
          <th scope="col" className="px-3 py-3 text-[11px] font-medium tracking-wide text-faint uppercase">
            Позиция заявки и предложение поставщика
          </th>
          <th scope="col" className="w-[80px] px-3 py-3 text-right text-[11px] font-medium tracking-wide text-faint uppercase">
            Кол-во
          </th>
          <th scope="col" className="w-[104px] px-3 py-3 text-right text-[11px] font-medium tracking-wide text-faint uppercase">
            Цена
          </th>
          <th scope="col" className="w-[112px] px-5 py-3 text-right text-[11px] font-medium tracking-wide text-faint uppercase">
            Сумма
          </th>
        </tr>
      </thead>
      <tbody>
        {view.items.map((item) => {
          const pending = item.status === 'pending';
          return (
            <tr
              key={item.id}
              className={`border-b border-line align-top ${pending ? PENDING_ROW_CLASS : ''}`}
            >
              <td className="px-5 py-3.5 text-[13px] text-faint tabular-nums">{item.id}</td>
              <td className="px-3 py-3.5">
                <p className="text-[14.5px] leading-snug font-medium break-words text-ink">
                  {item.clientName}
                </p>
                {pending ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <PendingChip />
                    <span className="text-[12px] text-faint">в итог не входит</span>
                  </div>
                ) : null}
                {pending ? <PendingHint /> : <SupplierLine item={item} />}
                {item.shippingEta ? <EtaLine eta={item.shippingEta} /> : null}
              </td>
              <td className="px-3 py-3.5 text-right text-[14px] whitespace-nowrap text-ink tabular-nums">
                {item.quantity} {item.unit}
              </td>
              <td className="px-3 py-3.5 text-right text-[14px] whitespace-nowrap text-ink tabular-nums">
                {item.unitPriceKopecks === null ? (
                  <span className="text-faint">—</span>
                ) : (
                  formatKopecks(item.unitPriceKopecks)
                )}
              </td>
              <td className="px-5 py-3.5 text-right whitespace-nowrap">
                {item.lineTotalKopecks === null ? (
                  <>
                    <span className="text-[14px] text-faint">—</span>
                    <span className="mt-1 block text-[11px] leading-none text-faint">
                      цена неизвестна
                    </span>
                  </>
                ) : (
                  <span className="text-[14px] font-medium text-ink tabular-nums">
                    {formatKopecks(item.lineTotalKopecks)}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4} className="px-5 py-4 text-right text-[13px] text-muted">
            {view.totals.caption}
            {view.totals.pendingCount > 0 ? (
              <span className="mt-1 block text-[12px] text-faint">
                {view.totals.pendingNote}
              </span>
            ) : null}
          </td>
          <td className="px-5 py-4 text-right text-[16px] font-semibold whitespace-nowrap text-ink tabular-nums">
            {formatKopecks(view.totals.totalKopecks)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

/** Карточки позиций для телефона и планшета. */
function PositionsCards({ view }: { view: OrderView }) {
  return (
    <ul className="divide-y divide-line md:hidden" data-testid="positions-cards">
      {view.items.map((item) => {
        const pending = item.status === 'pending';
        return (
          <li key={item.id} className={`px-4 py-4 ${pending ? PENDING_ROW_CLASS : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="text-[15px] leading-snug font-medium break-words text-ink">
                {item.clientName}
              </p>
              <span className="mt-0.5 shrink-0 text-[11px] text-faint tabular-nums">
                №{item.id}
              </span>
            </div>

            {pending ? (
              <div className="mt-2 flex items-center gap-2">
                <PendingChip />
                <span className="text-[12px] text-faint">в итог не входит</span>
              </div>
            ) : null}
            {pending ? <PendingHint /> : <SupplierLine item={item} />}

            <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3">
              <div>
                <dt className="text-[11px] tracking-wide text-faint uppercase">Кол-во</dt>
                <dd className="mt-0.5 text-[13.5px] whitespace-nowrap text-ink tabular-nums">
                  {item.quantity} {item.unit}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] tracking-wide text-faint uppercase">Цена</dt>
                <dd className="mt-0.5 text-[13.5px] whitespace-nowrap text-ink tabular-nums">
                  {item.unitPriceKopecks === null ? (
                    <span className="text-faint">—</span>
                  ) : (
                    formatKopecks(item.unitPriceKopecks)
                  )}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-[11px] tracking-wide text-faint uppercase">Сумма</dt>
                <dd className="mt-0.5 text-[13.5px] font-medium whitespace-nowrap text-ink tabular-nums">
                  {item.lineTotalKopecks === null ? (
                    <span className="font-normal text-faint">—</span>
                  ) : (
                    formatKopecks(item.lineTotalKopecks)
                  )}
                </dd>
              </div>
            </dl>

            {item.shippingEta ? <EtaLine eta={item.shippingEta} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function PositionsCard({ view }: { view: OrderView }) {
  return (
    <SectionCard
      title="Товарные позиции"
      subtitle={<PositionsSummary view={view} />}
      bodyClassName=""
      className="overflow-hidden"
    >
      <div className="hidden md:block">
        <PositionsTable view={view} />
      </div>
      <PositionsCards view={view} />
    </SectionCard>
  );
}

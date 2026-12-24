import { formatDateTimeShort, type OrderView } from '@buyer-cabinet/shared';
import type { OrderEventRecord } from '@buyer-cabinet/shared';
import { SectionCard } from './SectionCard';

const DOT_CLASS: Record<OrderEventRecord['kind'], string> = {
  done: 'bg-brand',
  info: 'bg-faint',
  warn: 'bg-warn',
  action: 'bg-warn',
};

/** История обработки: покупатель видит, что уже произошло и когда. */
export function EventsCard({ view }: { view: OrderView }) {
  if (view.events.length === 0) return null;

  return (
    <SectionCard title="Что уже произошло" subtitle="Хронология обработки заявки">
      <ol className="space-y-0">
        {view.events.map((event, index) => (
          <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
            {index < view.events.length - 1 ? (
              <span aria-hidden className="absolute top-5 bottom-0 left-[3.5px] w-px bg-line" />
            ) : null}
            <span
              aria-hidden
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT_CLASS[event.kind]}`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p
                  className={`text-[13.5px] leading-snug ${
                    event.kind === 'warn' ? 'font-medium text-warn' : 'font-medium text-ink'
                  }`}
                >
                  {event.title}
                </p>
                <time className="shrink-0 text-[11.5px] whitespace-nowrap text-faint tabular-nums">
                  {formatDateTimeShort(event.at)}
                </time>
              </div>
              {event.description ? (
                <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{event.description}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}

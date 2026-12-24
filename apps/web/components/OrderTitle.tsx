import type { OrderView } from '@buyer-cabinet/shared';
import { stageTone } from '@/lib/ui';
import { StatusBadge } from './StatusBadge';

export function OrderTitle({ view }: { view: OrderView }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <p className="text-[11px] font-medium tracking-wide text-faint uppercase">Заявка</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-[26px] leading-none font-semibold tracking-tight text-ink tabular-nums sm:text-[30px]">
            № {view.number}
          </h1>
          <StatusBadge tone={stageTone(view.processing.stage)} className="text-[12.5px]">
            {view.processing.title}
          </StatusBadge>
        </div>
        <p className="mt-2 text-[13px] text-muted">
          от {view.createdAtLabel} · {view.processing.progressLabel}
        </p>
      </div>

      <p className="text-[12.5px] leading-snug text-faint">
        Учебные данные
        <br />
        Не для реальных платежей
      </p>
    </div>
  );
}

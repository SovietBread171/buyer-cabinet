import type { OrderView } from '@buyer-cabinet/shared';
import { SELLER_NAME } from '@/lib/config';
import { DemoSwitcher } from './DemoSwitcher';

export function SiteHeader({ view }: { view: OrderView }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand text-[14px] font-bold text-white"
          >
            У
          </span>
          <div className="leading-tight">
            <p className="text-[13.5px] font-semibold text-ink">{SELLER_NAME}</p>
            <p className="text-[11.5px] text-muted">Кабинет покупателя</p>
          </div>
        </div>
        <DemoSwitcher presets={view.demo.presets} currentKey={view.demo.currentKey} />
      </div>
    </header>
  );
}

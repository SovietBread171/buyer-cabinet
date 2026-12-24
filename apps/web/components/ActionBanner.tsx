import type { OrderView } from '@buyer-cabinet/shared';
import { invoiceUrl } from '@/lib/url';
import { DemoActionButton } from './DemoActionButton';
import { AlertIcon, CheckIcon, DownloadIcon, InfoIcon, WalletIcon } from './icons';

/**
 * Главный блок страницы: что происходит и что делать покупателю.
 * Требуется действие или нет — покупатель понимает это с первого экрана.
 */
export function ActionBanner({ view }: { view: OrderView }) {
  const { action, processing, invoice } = view;

  const style = (() => {
    switch (action.kind) {
      case 'confirm':
      case 'clarify':
        return {
          wrapper: 'border-warn/20 bg-warn-soft',
          iconBox: 'bg-white text-warn',
          title: 'text-ink',
          Icon: AlertIcon,
        };
      case 'pay':
        return {
          wrapper: 'border-info/20 bg-info-soft',
          iconBox: 'bg-white text-info',
          title: 'text-ink',
          Icon: WalletIcon,
        };
      default:
        return {
          wrapper: 'border-line bg-surface',
          iconBox: 'bg-ok-soft text-ok',
          title: 'text-ink',
          Icon: CheckIcon,
        };
    }
  })();

  const { Icon } = style;
  const downloadPath = invoice.path;

  return (
    <section
      className={`mt-5 rounded-[14px] border px-4 py-4 sm:px-5 ${style.wrapper}`}
      aria-live="polite"
    >
      <div className="flex items-start gap-3.5">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${style.iconBox}`}
        >
          <Icon width={18} height={18} />
        </span>

        <div className="min-w-0 flex-1">
          <p className={`text-[15px] leading-tight font-semibold sm:text-[16px] ${style.title}`}>
            {action.title}
          </p>
          <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{action.description}</p>

          <p className="mt-2.5 flex items-start gap-1.5 text-[13px] text-muted">
            <InfoIcon width={15} height={15} className="mt-0.5 shrink-0" />
            <span>
              Сейчас: <span className="font-medium text-ink-soft">{processing.title}</span> —{' '}
              {processing.nextHint}
            </span>
          </p>

          {action.required ? (
            <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
              {action.kind === 'confirm' ? (
                <>
                  <DemoActionButton preset="confirmed">Подтвердить предложение</DemoActionButton>
                  {downloadPath ? (
                    <a
                      href={invoiceUrl(downloadPath)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-[14px] font-medium text-ink transition-colors hover:border-brand hover:text-brand"
                    >
                      <DownloadIcon />
                      Скачать счёт PDF
                    </a>
                  ) : null}
                </>
              ) : null}

              {action.kind === 'pay' ? (
                <>
                  <DemoActionButton preset="paid">Оплатить счёт</DemoActionButton>
                  {downloadPath ? (
                    <a
                      href={invoiceUrl(downloadPath)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-[14px] font-medium text-ink transition-colors hover:border-brand hover:text-brand"
                    >
                      <DownloadIcon />
                      Скачать счёт PDF
                    </a>
                  ) : null}
                </>
              ) : null}

              {action.kind === 'clarify' ? (
                <DemoActionButton preset="offer_ready">Согласовать замену</DemoActionButton>
              ) : null}

              <span className="text-[11.5px] leading-snug text-faint">
                Демо: кнопка переводит заявку в следующее состояние.
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

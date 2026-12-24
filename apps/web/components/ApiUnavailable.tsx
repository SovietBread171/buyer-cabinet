import { API_URL, ORDER_NUMBER } from '@/lib/config';
import { AlertIcon } from './icons';

/** Экран на случай, если API недоступен: без белого листа и без стека ошибок. */
export function ApiUnavailable({ details }: { details?: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center px-5 py-16">
      <div className="card px-6 py-6">
        <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-warn-soft text-warn">
          <AlertIcon />
        </span>
        <h1 className="mt-4 text-[20px] leading-tight font-semibold text-ink">
          Не удалось загрузить заявку
        </h1>
        <p className="mt-2 text-[14px] leading-snug text-ink-soft">
          Страница берёт данные из API кабинета. Сейчас он не отвечает. Если вы только что запустили
          <code className="mx-1 font-mono text-[13px] text-ink-soft">pnpm dev</code> — подождите пару
          секунд и обновите страницу; если нет — проверьте, что API запущен.
        </p>
        <dl className="mt-4 space-y-1.5 rounded-[10px] bg-[#f7f8fa] px-3.5 py-3 text-[12.5px] text-muted">
          <div className="flex justify-between gap-3">
            <dt>Адрес API</dt>
            <dd className="font-mono text-ink-soft">{API_URL}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Заявка</dt>
            <dd className="font-mono text-ink-soft">№{ORDER_NUMBER}</dd>
          </div>
          {details ? (
            <div className="flex justify-between gap-3">
              <dt>Ответ</dt>
              <dd className="font-mono text-ink-soft">{details}</dd>
            </div>
          ) : null}
        </dl>
        <p className="mt-4 text-[13px] text-muted">
          Локальный запуск: <code className="font-mono text-ink-soft">pnpm dev</code> из корня
          репозитория.
        </p>
      </div>
    </main>
  );
}

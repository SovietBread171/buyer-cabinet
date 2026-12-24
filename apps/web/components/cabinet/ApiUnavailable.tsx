import { API_URL, ORDER_NUMBER } from '@/lib/config';

/** Экран на случай, если API недоступен: без белого листа и без стека ошибок. */
export function ApiUnavailable({ details }: { details?: string }) {
  return (
    <main className="wrap">
      <section
        className="panel"
        style={{ margin: '64px auto', maxWidth: 560, padding: '26px 24px' }}
      >
        <h1 style={{ fontSize: 24, marginBottom: 12 }}>Не удалось загрузить заявку</h1>
        <p style={{ margin: 0, color: '#52697b', fontSize: 14 }}>
          Страница берёт данные из API кабинета. Сейчас он не отвечает. Если вы только что запустили{' '}
          <code style={{ display: 'inline', fontSize: 13 }}>pnpm dev</code> — подождите пару секунд и
          обновите страницу.
        </p>
        <dl style={{ marginTop: 18 }}>
          <dt>Адрес API</dt>
          <dd style={{ fontFamily: 'monospace' }}>{API_URL}</dd>
          <dt>Заявка</dt>
          <dd style={{ fontFamily: 'monospace' }}>№ {ORDER_NUMBER}</dd>
          {details ? (
            <>
              <dt>Ответ</dt>
              <dd style={{ fontFamily: 'monospace' }}>{details}</dd>
            </>
          ) : null}
        </dl>
      </section>
    </main>
  );
}

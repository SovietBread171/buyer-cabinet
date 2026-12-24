import { buildApp } from './app';
import { config } from './config';
import { openDb } from './db';

/** Сколько раз и с каким интервалом пробовать занять порт, если он ещё занят. */
const LISTEN_ATTEMPTS = 10;
const LISTEN_RETRY_MS = 2000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code;
}

const db = openDb();
const { app } = await buildApp({ db });

/**
 * Порт может быть ещё занят предыдущим запуском: например, если `pnpm dev`
 * перезапустили, не дождавшись остановки старого процесса. В этом случае
 * несколько секунд ждём и пробуем снова, а не падаем с невнятной ошибкой.
 */
let started = false;
let lastError: unknown;

for (let attempt = 1; attempt <= LISTEN_ATTEMPTS; attempt += 1) {
  try {
    await app.listen({ port: config.port, host: config.host });
    started = true;
    break;
  } catch (error) {
    lastError = error;
    if (errorCode(error) !== 'EADDRINUSE' || attempt === LISTEN_ATTEMPTS) break;
    app.log.warn(
      `Порт ${config.port} занят — возможно, предыдущий запуск ещё останавливается. ` +
        `Повторю попытку через ${LISTEN_RETRY_MS / 1000} с (${attempt}/${LISTEN_ATTEMPTS}).`,
    );
    await sleep(LISTEN_RETRY_MS);
  }
}

if (!started) {
  const busy = errorCode(lastError) === 'EADDRINUSE';
  app.log.error(
    { err: lastError },
    busy
      ? `Порт ${config.port} занят другим процессом. Остановите его или запустите API на другом порту: PORT=4001 pnpm dev:api`
      : 'Не удалось запустить сервер',
  );
  db.close();
  process.exit(1);
}

app.log.info(
  { db: config.dbPath, materials: config.materialsDir, demoMode: config.demoMode },
  `API кабинета покупателя запущено: http://${config.host}:${config.port}`,
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => {
      db.close();
      process.exit(0);
    });
  });
}

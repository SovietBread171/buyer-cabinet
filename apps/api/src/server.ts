import { buildApp } from './app';
import { config } from './config';
import { openDb } from './db';

const db = openDb();
const { app } = await buildApp({ db });

try {
  await app.listen({ port: config.port, host: config.host });
  app.log.info(
    { db: config.dbPath, materials: config.materialsDir, demoMode: config.demoMode },
    'API кабинета покупателя запущено',
  );
} catch (error) {
  app.log.error({ err: error }, 'Не удалось запустить сервер');
  process.exit(1);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => {
      db.close();
      process.exit(0);
    });
  });
}

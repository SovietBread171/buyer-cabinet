import { PUBLIC_API_URL } from './config';

/** Абсолютная ссылка на файл счёта в API (доступна и на сервере, и в браузере). */
export function invoiceUrl(path: string): string {
  return `${PUBLIC_API_URL}${path}`;
}

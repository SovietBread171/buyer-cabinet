/**
 * Деньги в проекте хранятся и считаются ТОЛЬКО целыми копейками.
 * Дробные числа с плавающей точкой в денежных расчётах не используются:
 * 0.1 + 0.2 !== 0.3 — для счёта это недопустимо.
 */

const RUB_FORMATTER = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Копейки → строка вида «131 786,00 ₽». */
export function formatKopecks(kopecks: number): string {
  if (!Number.isInteger(kopecks)) {
    throw new TypeError(`Ожидались целые копейки, получено: ${kopecks}`);
  }
  return RUB_FORMATTER.format(kopecks / 100);
}

/** Копейки → строка без символа валюты: «131 786,00» (для таблиц и PDF). */
export function formatKopecksPlain(kopecks: number): string {
  if (!Number.isInteger(kopecks)) {
    throw new TypeError(`Ожидались целые копейки, получено: ${kopecks}`);
  }
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(kopecks / 100);
}

/**
 * Сумма по позиции. Единственный способ получить lineTotal:
 * количество × цена за единицу, обе величины целые (копейки).
 */
export function lineTotalKopecks(quantity: number, unitPriceKopecks: number): number {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new TypeError(`Некорректное количество: ${quantity}`);
  }
  if (!Number.isInteger(unitPriceKopecks) || unitPriceKopecks < 0) {
    throw new TypeError(`Некорректная цена в копейках: ${unitPriceKopecks}`);
  }
  return quantity * unitPriceKopecks;
}

/**
 * Сумма для интерфейса: «131 786 ₽». Разряды разделяются неразрывным пробелом
 * вручную, чтобы сервер и браузер выдавали одинаковую строку (Intl в разных
 * окружениях использует разные пробелы, и разметка «плывёт» при гидратации).
 */
export function formatMoney(kopecks: number): string {
  if (!Number.isInteger(kopecks)) {
    throw new TypeError(`Ожидались целые копейки, получено: ${kopecks}`);
  }
  const negative = kopecks < 0;
  const abs = Math.abs(kopecks);
  const rubles = Math.floor(abs / 100);
  const rest = abs % 100;
  const grouped = String(rubles).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const body = rest === 0 ? grouped : `${grouped},${String(rest).padStart(2, '0')}`;
  return `${negative ? '−' : ''}${body}\u00a0₽`;
}

/** То же без знака валюты: «131 786». */
export function formatAmount(kopecks: number): string {
  return formatMoney(kopecks).replace('\u00a0₽', '').replace(' ₽', '');
}

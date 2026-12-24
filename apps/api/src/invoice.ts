import path from 'node:path';
import PDFDocument from 'pdfkit';
import { formatKopecksPlain, type OrderView } from '@buyer-cabinet/shared';
import { config } from './config';

/**
 * Генерация учебного счёта.
 *
 * Вёрстка повторяет приложенный к заданию образец (materials/invoice-demo.pdf):
 * те же поля, шрифт (Liberation Sans метрически совпадает с Arial из образца),
 * кегли, цвета, линейки таблицы и отступы — до координат в пунктах. Отличается
 * только содержимое: позиции, суммы и статус берутся из текущего состояния
 * заявки, поэтому документ всегда совпадает со страницей.
 */

const PAGE = { width: 595.28, height: 841.89 };

/** Поля и якорные точки из образца, в пунктах от верхнего края страницы. */
const LAYOUT = {
  textLeft: 48,
  textRight: 547.276,
  footerLeft: 42,
  footerRight: 553.14,
  tableLeft: 42.1378,
  tableWidth: 511,
  titleBaseline: 62,
  subtitleBaseline: 82,
  warningBox: { top: 98, height: 33 },
  warningBaseline: 117,
  warningTextLeft: 52.1378,
  party: { firstBaseline: 155, leading: 13, gapAfter: 18 },
  tableHeader: { height: 29, baselineOffset: 17, rowsOffset: 45 },
  rows: { height: 27, lineLeading: 11, separatorOffset: 11 },
  totalGap: 32,
  noteGap: 14,
  pendingGap: 24,
  closingGap: 17,
  footerBaseline: 816.89,
} as const;

/** Колонки таблицы: x-позиции текста и ширина переноса для названия. */
const COLUMNS = {
  index: LAYOUT.tableLeft + 7,
  name: LAYOUT.tableLeft + 30,
  nameWidth: 234,
  quantity: LAYOUT.tableLeft + 276,
  price: LAYOUT.tableLeft + 323,
  total: LAYOUT.tableLeft + 411,
} as const;

const COLORS = {
  heading: '#172B46',
  body: '#27364A',
  footer: '#718096',
  warningFill: '#FFF3D7',
  warningBorder: '#E8C474',
  headerFill: '#E9EEF4',
  rule: '#DCE3EC',
} as const;

const FONTS = {
  regular: path.join(config.fontsDir, 'LiberationSans-Regular.ttf'),
  bold: path.join(config.fontsDir, 'LiberationSans-Bold.ttf'),
} as const;

type FontName = keyof typeof FONTS;

interface TextOptions {
  x: number;
  baseline: number;
  font: FontName;
  size: number;
  color: string;
  width?: number;
  align?: 'left' | 'right';
}

/** Отношение высоты над базовой линией к кеглю — берём из самого шрифта. */
const ascents = new Map<FontName, number>();

function ascentRatio(doc: PDFKit.PDFDocument, font: FontName): number {
  const cached = ascents.get(font);
  if (cached !== undefined) return cached;
  doc.font(font);
  const metrics = (doc as unknown as { _font: { ascender: number } })._font;
  const ratio = metrics.ascender / 1000;
  ascents.set(font, ratio);
  return ratio;
}

/**
 * PDFKit ставит текст по верхней границе строки, а в образце все позиции
 * заданы по базовой линии — пересчитываем.
 */
function drawText(doc: PDFKit.PDFDocument, text: string, options: TextOptions): void {
  const { x, baseline, font, size, color, width, align } = options;
  const top = baseline - ascentRatio(doc, font) * size;
  doc.font(font).fontSize(size).fillColor(color);
  doc.text(text, x, top, {
    lineBreak: false,
    ...(width === undefined ? {} : { width, align: align ?? 'left' }),
  });
}

/** Перенос по словам в тех же границах, что и в образце. */
function wrapText(
  doc: PDFKit.PDFDocument,
  text: string,
  font: FontName,
  size: number,
  maxWidth: number,
): string[] {
  doc.font(font).fontSize(size);
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (doc.widthOfString(candidate) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawParagraph(
  doc: PDFKit.PDFDocument,
  text: string,
  options: {
    x: number;
    baseline: number;
    font: FontName;
    size: number;
    color: string;
    width: number;
    leading: number;
  },
): number {
  const lines = wrapText(doc, text, options.font, options.size, options.width);
  lines.forEach((line, index) => {
    drawText(doc, line, {
      x: options.x,
      baseline: options.baseline + index * options.leading,
      font: options.font,
      size: options.size,
      color: options.color,
    });
  });
  return options.baseline + (lines.length - 1) * options.leading;
}

function drawRule(doc: PDFKit.PDFDocument, y: number): void {
  doc
    .moveTo(LAYOUT.tableLeft, y)
    .lineTo(LAYOUT.tableLeft + LAYOUT.tableWidth, y)
    .lineWidth(0.4)
    .strokeColor(COLORS.rule)
    .stroke();
}

/** Шапка таблицы: полоса-подложка и названия колонок. */
function drawTableHeader(doc: PDFKit.PDFDocument, headerTop: number): void {
  doc
    .rect(LAYOUT.tableLeft, headerTop, LAYOUT.tableWidth, LAYOUT.tableHeader.height)
    .fillColor(COLORS.headerFill)
    .fill();

  const baseline = headerTop + LAYOUT.tableHeader.baselineOffset;
  const headers: Array<[string, number]> = [
    ['№', COLUMNS.index],
    ['Товар поставщика', COLUMNS.name],
    ['Кол-во', COLUMNS.quantity],
    ['Цена, руб.', COLUMNS.price],
    ['Сумма, руб.', COLUMNS.total],
  ];
  for (const [label, x] of headers) {
    drawText(doc, label, { x, baseline, font: 'bold', size: 9, color: COLORS.body });
  }
}

function statusText(view: OrderView): string {
  switch (view.payment.state) {
    case 'paid':
      return 'оплачено';
    case 'refunded':
      return 'возврат';
    case 'not_issued':
      return 'счёт не выставлен';
    default:
      return 'не оплачено';
  }
}

export function renderInvoicePdf(view: OrderView): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      info: {
        Title: `Учебный счёт ${view.invoice.number}`,
        Author: 'Кабинет покупателя (прототип)',
        Subject: 'Учебный документ. Не для реальных платежей.',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('regular', FONTS.regular);
    doc.registerFont('bold', FONTS.bold);

    // --- Шапка ---
    drawText(doc, 'УЧЕБНЫЙ СЧЁТ', {
      x: LAYOUT.textLeft,
      baseline: LAYOUT.titleBaseline,
      font: 'bold',
      size: 21,
      color: COLORS.heading,
    });
    drawText(doc, `${view.invoice.number} / Заявка №${view.number}`, {
      x: LAYOUT.textLeft,
      baseline: LAYOUT.subtitleBaseline,
      font: 'bold',
      size: 9,
      color: COLORS.body,
    });

    // --- Плашка «вымышленные данные» ---
    doc
      .rect(LAYOUT.tableLeft, LAYOUT.warningBox.top, LAYOUT.tableWidth, LAYOUT.warningBox.height)
      .lineWidth(0.5)
      .fillAndStroke(COLORS.warningFill, COLORS.warningBorder);
    drawText(doc, 'ВЫМЫШЛЕННЫЕ ДАННЫЕ. НЕ ДЛЯ РЕАЛЬНЫХ ПЛАТЕЖЕЙ.', {
      x: LAYOUT.warningTextLeft,
      baseline: LAYOUT.warningBaseline,
      font: 'bold',
      size: 9,
      color: COLORS.body,
    });

    // --- Стороны и реквизиты ---
    const recipient = view.payment.recipient;
    const partyLines = [
      'Поставщик: ООО Учебный поставщик (вымышленная организация).',
      `Плательщик: ${view.payer.name}`,
      `Тестовые ИНН ${view.payer.inn} / КПП ${view.payer.kpp}`,
      `${view.payer.address} / ${view.payer.email}`,
      `Получатель платежа: ${recipient.name}, ИНН ${recipient.inn}, КПП ${recipient.kpp}`,
      `Р/с ${recipient.account} в ${recipient.bank}, БИК ${recipient.bik}`,
      `Назначение платежа: ${view.payment.purpose}. Реквизиты учебные.`,
    ];
    partyLines.forEach((line, index) => {
      drawText(doc, line, {
        x: LAYOUT.textLeft,
        baseline: LAYOUT.party.firstBaseline + index * LAYOUT.party.leading,
        font: 'regular',
        size: 9,
        color: COLORS.body,
      });
    });

    // --- Таблица позиций ---
    // Смещается вслед за блоком реквизитов: строк может быть больше или меньше.
    const headerTop =
      LAYOUT.party.firstBaseline + (partyLines.length - 1) * LAYOUT.party.leading + LAYOUT.party.gapAfter;
    const firstRowBaseline = headerTop + LAYOUT.tableHeader.rowsOffset;

    drawTableHeader(doc, headerTop);
    let separatorY: number = headerTop + LAYOUT.tableHeader.height;
    drawRule(doc, separatorY);

    let rowBaseline: number = firstRowBaseline;
    const matched = view.items.filter((item) => item.matched);
    const pending = view.items.filter((item) => !item.matched);

    matched.forEach((item, index) => {
      const name = item.name;
      const nameLines = wrapText(doc, name, 'regular', 8, COLUMNS.nameWidth);

      // Строка не помещается — переносим таблицу на следующую страницу.
      const lastBaseline = rowBaseline + (nameLines.length - 1) * LAYOUT.rows.lineLeading;
      if (lastBaseline + LAYOUT.rows.separatorOffset > PAGE.height - 200) {
        doc.addPage();
        drawTableHeader(doc, headerTop);
        separatorY = headerTop + LAYOUT.tableHeader.height;
        drawRule(doc, separatorY);
        rowBaseline = firstRowBaseline;
      }

      nameLines.forEach((line, lineIndex) => {
        drawText(doc, line, {
          x: COLUMNS.name,
          baseline: rowBaseline + lineIndex * LAYOUT.rows.lineLeading,
          font: 'regular',
          size: 8,
          color: COLORS.body,
        });
      });

      drawText(doc, String(index + 1), {
        x: COLUMNS.index,
        baseline: rowBaseline,
        font: 'regular',
        size: 8,
        color: COLORS.body,
      });
      drawText(doc, item.quantityLabel, {
        x: COLUMNS.quantity,
        baseline: rowBaseline,
        font: 'regular',
        size: 8,
        color: COLORS.body,
      });
      drawText(doc, formatKopecksPlain(item.unitPriceKopecks ?? 0), {
        x: COLUMNS.price,
        baseline: rowBaseline,
        font: 'regular',
        size: 8,
        color: COLORS.body,
      });
      drawText(doc, formatKopecksPlain(item.lineTotalKopecks ?? 0), {
        x: COLUMNS.total,
        baseline: rowBaseline,
        font: 'regular',
        size: 8,
        color: COLORS.body,
      });

      const lastLine = rowBaseline + (nameLines.length - 1) * LAYOUT.rows.lineLeading;
      separatorY = lastLine + LAYOUT.rows.separatorOffset;
      drawRule(doc, separatorY);
      rowBaseline = lastLine + LAYOUT.rows.height;
    });

    // --- Итог ---
    let cursor = separatorY + LAYOUT.totalGap;
    drawText(doc, `Итого к оплате: ${formatKopecksPlain(view.totalKopecks)} руб.`, {
      x: LAYOUT.textLeft,
      baseline: cursor,
      font: 'bold',
      size: 17,
      color: COLORS.heading,
      width: LAYOUT.textRight - LAYOUT.textLeft,
      align: 'right',
    });

    // --- Примечания ---
    const noteWidth = LAYOUT.textRight - LAYOUT.textLeft;
    cursor += LAYOUT.noteGap;
    drawText(doc, 'Учебная сумма; отдельное начисление НДС не предусмотрено.', {
      x: LAYOUT.textLeft,
      baseline: cursor,
      font: 'regular',
      size: 8,
      color: COLORS.body,
    });

    cursor += LAYOUT.pendingGap;
    if (pending.length > 0) {
      const pendingText = pending
        .map(
          (item) =>
            `Позиция ${item.id}: ${item.request}, ${item.quantityLabel} - ожидает подбора, в счёт и итог не включена.`,
        )
        .join(' ');
      cursor = drawParagraph(doc, pendingText, {
        x: LAYOUT.textLeft,
        baseline: cursor,
        font: 'regular',
        size: 8,
        color: COLORS.body,
        width: noteWidth,
        leading: LAYOUT.rows.lineLeading,
      });
      cursor += LAYOUT.closingGap;
    }

    const closingText =
      `В счёт включены только ${matched.length} подобранных позиций. ` +
      'Сроки отгрузки по каждой позиции приведены на странице заявки. ' +
      `Статус оплаты: ${statusText(view)}.`;
    drawParagraph(doc, closingText, {
      x: LAYOUT.textLeft,
      baseline: cursor,
      font: 'regular',
      size: 8,
      color: COLORS.body,
      width: noteWidth,
      leading: LAYOUT.rows.lineLeading,
    });

    // --- Колонтитул ---
    drawText(doc, 'Учебный документ / Вымышленные реквизиты / Не для реальных платежей', {
      x: LAYOUT.footerLeft,
      baseline: LAYOUT.footerBaseline,
      font: 'regular',
      size: 8,
      color: COLORS.footer,
    });
    drawText(doc, '1', {
      x: LAYOUT.footerLeft,
      baseline: LAYOUT.footerBaseline,
      font: 'regular',
      size: 8,
      color: COLORS.footer,
      width: LAYOUT.footerRight - LAYOUT.footerLeft,
      align: 'right',
    });

    doc.end();
  });
}

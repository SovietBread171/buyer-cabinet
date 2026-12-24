import path from 'node:path';
import PDFDocument from 'pdfkit';
import { formatKopecksPlain, type OrderView } from '@buyer-cabinet/shared';
import { config } from './config';

/**
 * Счёт формируется бэкендом из ТЕКУЩИХ данных заявки, а не отдаётся
 * статическим файлом. Это принципиально: сумма в документе всегда совпадает
 * с тем, что покупатель видит на странице, — в том числе в демо-состояниях,
 * где подобраны все 10 позиций.
 *
 * Приложенный к заданию materials/invoice-demo.pdf использован как образец
 * состава и формулировок.
 */

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 40;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;
const FOOTER_Y = PAGE.height - 52;

const COLORS = {
  ink: '#101828',
  muted: '#667085',
  faint: '#98A2B3',
  border: '#D0D5DD',
  rule: '#EAECF0',
  band: '#F5F6F8',
  warning: '#B42318',
  accent: '#0B4F6C',
};

const FONT_REGULAR = path.join(config.fontsDir, 'DejaVuSans.ttf');
const FONT_BOLD = path.join(config.fontsDir, 'DejaVuSans-Bold.ttf');

function formatDateTimeMsk(date: Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(date);
}

export function renderInvoicePdf(view: OrderView, now: Date = new Date()): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      font: FONT_REGULAR,
      info: {
        Title: `Учебный счёт ${view.invoice.number} по заявке №${view.number}`,
        Author: 'Кабинет покупателя (прототип)',
        Subject: 'Учебный документ. Не для реальных платежей.',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('regular', FONT_REGULAR);
    doc.registerFont('bold', FONT_BOLD);

    let y = MARGIN;

    // --- Шапка ---
    doc.font('bold').fontSize(18).fillColor(COLORS.ink).text('УЧЕБНЫЙ СЧЁТ', MARGIN, y, {
      width: CONTENT_WIDTH * 0.6,
    });
    doc
      .font('regular')
      .fontSize(10)
      .fillColor(COLORS.muted)
      .text(`№ ${view.invoice.number} · заявка №${view.number}`, MARGIN, y + 23, {
        width: CONTENT_WIDTH * 0.6,
      });
    doc
      .font('bold')
      .fontSize(10)
      .fillColor(COLORS.ink)
      .text(view.payment.title, MARGIN, y + 2, { width: CONTENT_WIDTH, align: 'right' });
    doc
      .font('regular')
      .fontSize(9)
      .fillColor(COLORS.muted)
      .text(`Заявка от ${view.createdAtLabel}`, MARGIN, y + 23, {
        width: CONTENT_WIDTH,
        align: 'right',
      });

    y += 50;
    doc
      .font('bold')
      .fontSize(8.5)
      .fillColor(COLORS.warning)
      .text('ВЫМЫШЛЕННЫЕ ДАННЫЕ. НЕ ДЛЯ РЕАЛЬНЫХ ПЛАТЕЖЕЙ.', MARGIN, y, {
        width: CONTENT_WIDTH,
      });

    y += 18;
    doc.moveTo(MARGIN, y).lineTo(MARGIN + CONTENT_WIDTH, y).lineWidth(0.8).strokeColor(COLORS.border).stroke();

    // --- Стороны ---
    y += 14;
    const colWidth = CONTENT_WIDTH / 2 - 12;

    doc.font('bold').fontSize(8).fillColor(COLORS.faint).text('ПОСТАВЩИК', MARGIN, y);
    doc.font('bold').fontSize(8).fillColor(COLORS.faint).text('ПЛАТЕЛЬЩИК', MARGIN + colWidth + 24, y);

    y += 12;
    doc
      .font('bold')
      .fontSize(9.5)
      .fillColor(COLORS.ink)
      .text('ООО «Учебный поставщик»', MARGIN, y, { width: colWidth });
    doc
      .font('regular')
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text('Вымышленная организация', MARGIN, y + 14, { width: colWidth });
    doc
      .font('regular')
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text('Банковские реквизиты не указаны: документ учебный.', MARGIN, y + 27, {
        width: colWidth,
      });

    doc
      .font('bold')
      .fontSize(9.5)
      .fillColor(COLORS.ink)
      .text(view.payer.name, MARGIN + colWidth + 24, y, { width: colWidth });
    const payerLines = [
      `ИНН ${view.payer.inn} / КПП ${view.payer.kpp}`,
      view.payer.address,
      view.payer.email,
    ];
    doc
      .font('regular')
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text(payerLines.join('\n'), MARGIN + colWidth + 24, y + 14, { width: colWidth });

    y += 62;

    // --- Таблица ---
    const columns = {
      index: { x: MARGIN, width: 22, align: 'left' as const },
      name: { x: MARGIN + 22, width: 244, align: 'left' as const },
      quantity: { x: MARGIN + 266, width: 58, align: 'right' as const },
      price: { x: MARGIN + 324, width: 88, align: 'right' as const },
      total: { x: MARGIN + 412, width: CONTENT_WIDTH - 412, align: 'right' as const },
    };

    const drawTableHeader = (atY: number): number => {
      doc.rect(MARGIN, atY, CONTENT_WIDTH, 18).fillColor(COLORS.band).fill();
      const headerY = atY + 5.5;
      doc.font('bold').fontSize(7.5).fillColor(COLORS.muted);
      doc.text('№', columns.index.x, headerY, { width: columns.index.width, align: 'left' });
      doc.text('ТОВАР ПОСТАВЩИКА', columns.name.x, headerY, {
        width: columns.name.width,
        align: 'left',
      });
      doc.text('КОЛ-ВО', columns.quantity.x, headerY, {
        width: columns.quantity.width,
        align: 'right',
      });
      doc.text('ЦЕНА, РУБ.', columns.price.x, headerY, {
        width: columns.price.width,
        align: 'right',
      });
      doc.text('СУММА, РУБ.', columns.total.x, headerY, {
        width: columns.total.width,
        align: 'right',
      });
      return atY + 18;
    };

    y = drawTableHeader(y) + 6;

    const matched = view.items.filter((item) => item.status === 'matched');
    const pendingItems = view.items.filter((item) => item.status === 'pending');

    matched.forEach((item, index) => {
      const name = item.supplier?.name ?? item.clientName;
      const sku = item.supplier?.sku ?? null;

      doc.font('regular').fontSize(8.5);
      const nameHeight = doc.heightOfString(name, { width: columns.name.width });
      const skuHeight = sku ? 9.5 : 0;
      const rowHeight = 5 + nameHeight + skuHeight + 5;

      if (y + rowHeight > FOOTER_Y - 40) {
        doc.addPage();
        y = drawTableHeader(MARGIN) + 6;
      }

      const textY = y + 5;
      doc.fillColor(COLORS.ink).font('regular').fontSize(8.5);
      doc.text(String(index + 1), columns.index.x, textY, {
        width: columns.index.width,
        align: 'left',
      });
      doc.text(name, columns.name.x, textY, { width: columns.name.width, align: 'left' });
      doc.text(`${item.quantity} ${item.unit}`, columns.quantity.x, textY, {
        width: columns.quantity.width,
        align: 'right',
      });
      doc.text(formatKopecksPlain(item.unitPriceKopecks ?? 0), columns.price.x, textY, {
        width: columns.price.width,
        align: 'right',
      });
      doc.text(formatKopecksPlain(item.lineTotalKopecks ?? 0), columns.total.x, textY, {
        width: columns.total.width,
        align: 'right',
      });
      if (sku) {
        doc
          .font('regular')
          .fontSize(7)
          .fillColor(COLORS.faint)
          .text(sku, columns.name.x, textY + nameHeight + 1.5, {
            width: columns.name.width,
            align: 'left',
          });
      }

      y += rowHeight;
      doc
        .moveTo(MARGIN, y)
        .lineTo(MARGIN + CONTENT_WIDTH, y)
        .lineWidth(0.5)
        .strokeColor(COLORS.rule)
        .stroke();
    });

    // --- Итог ---
    y += 14;
    if (y > FOOTER_Y - 110) {
      doc.addPage();
      y = MARGIN;
    }

    const bandX = columns.quantity.x - 12;
    const bandWidth = CONTENT_WIDTH - (bandX - MARGIN);
    doc.rect(bandX, y, bandWidth, 28).fillColor(COLORS.band).fill();
    doc
      .font('bold')
      .fontSize(11)
      .fillColor(COLORS.ink)
      .text('Итого к оплате:', columns.price.x - 40, y + 8, {
        width: columns.price.width + 40,
        align: 'right',
      });
    doc.text(`${formatKopecksPlain(view.totals.totalKopecks)} руб.`, columns.total.x - 10, y + 8, {
      width: columns.total.width - 10,
      align: 'right',
    });

    y += 34;
    doc.font('regular').fontSize(8).fillColor(COLORS.muted);
    const vatText = 'Учебная сумма; отдельное начисление НДС не предусмотрено.';
    doc.text(vatText, MARGIN, y, { width: CONTENT_WIDTH });
    y += 13;

    if (pendingItems.length > 0) {
      const pendingText = `В счёт включены только ${matched.length} подобранных позиций. Ожидают подбора и в итог не включены: ${pendingItems
        .map((item) => `${item.clientName} — ${item.quantity} ${item.unit}`)
        .join('; ')}.`;
      doc.font('bold').fontSize(8);
      const pendingHeight = doc.heightOfString(pendingText, { width: CONTENT_WIDTH });
      doc.fillColor(COLORS.warning).text(pendingText, MARGIN, y, { width: CONTENT_WIDTH });
      y += pendingHeight + 5;
    }

    const paymentText =
      view.payment.state === 'provisional'
        ? 'Документ предварительный: оплачивать его пока не нужно, окончательная сумма появится после подбора всех позиций.'
        : `Статус оплаты: ${view.payment.title.toLowerCase()}.`;

    const shippingText = `Сроки отгрузки${view.totals.shippingEta ? `: до ${view.totals.shippingEta}` : ''}. ${paymentText}`;
    doc.font('regular').fontSize(8);
    const shippingHeight = doc.heightOfString(shippingText, { width: CONTENT_WIDTH });
    doc.fillColor(COLORS.muted).text(shippingText, MARGIN, y, { width: CONTENT_WIDTH });
    y += shippingHeight + 6;

    doc
      .font('regular')
      .fontSize(8)
      .fillColor(COLORS.faint)
      .text(view.invoice.note ?? 'Учебный счёт. Не для реальных платежей.', MARGIN, y, {
        width: CONTENT_WIDTH,
      });

    // --- Колонтитул ---
    doc
      .moveTo(MARGIN, FOOTER_Y - 12)
      .lineTo(MARGIN + CONTENT_WIDTH, FOOTER_Y - 12)
      .lineWidth(0.5)
      .strokeColor(COLORS.rule)
      .stroke();
    doc
      .font('regular')
      .fontSize(7)
      .fillColor(COLORS.faint)
      .text(
        `Документ сформирован ${formatDateTimeMsk(now)} (МСК) · ${view.invoice.number} · Учебный документ, не для реальных платежей`,
        MARGIN,
        FOOTER_Y,
        { width: CONTENT_WIDTH, align: 'left' },
      );

    doc.end();
  });
}

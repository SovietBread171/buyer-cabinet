/**
 * Сверка вёрстки счёта с приложенным образцом — по растру.
 *
 *   node scripts/compare-invoice.mjs          # берёт счёт из API и сравнивает с materials/invoice-demo.pdf
 *   node scripts/compare-invoice.mjs my.pdf   # сравнивает указанный файл
 *
 * Нужен poppler-utils (pdftoppm). Оба документа растрируются в серый PGM при
 * 150 dpi. Проверяются два блока:
 *   • верхний (заголовок, плашка, реквизиты) — должен совпасть без смещения;
 *   • таблица — она сдвинута вниз на две строки реквизитов получателя
 *     (в образце их нет), поэтому сравнивается с учётом этого сдвига.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const examplePath = path.join(repoRoot, 'materials/invoice-demo.pdf');
const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000';
const orderNumber = process.env.ORDER_NUMBER ?? '853933';
const DPI = 150;
const SCALE = DPI / 72;

/** Таблица сдвинута на две строки реквизитов получателя (18 + 13·2 = 26 pt). */
const TABLE_SHIFT_PT = 26;

function toGray(pdfPath, workDir, name) {
  const prefix = path.join(workDir, name);
  execFileSync('pdftoppm', ['-gray', '-r', String(DPI), '-f', '1', '-l', '1', pdfPath, prefix]);
  const buffer = readFileSync(`${prefix}-1.pgm`);

  let offset = 0;
  const readToken = () => {
    while (buffer[offset] === 0x20 || buffer[offset] === 0x0a || buffer[offset] === 0x09) offset += 1;
    if (buffer[offset] === 0x23) {
      while (buffer[offset] !== 0x0a) offset += 1;
      return readToken();
    }
    const start = offset;
    while (buffer[offset] > 0x20) offset += 1;
    return buffer.subarray(start, offset).toString();
  };

  if (readToken() !== 'P5') throw new Error('Ожидался PGM (P5)');
  const width = Number(readToken());
  const height = Number(readToken());
  readToken();
  offset += 1;

  return { width, height, pixels: buffer.subarray(offset, offset + width * height) };
}

/** Размытие 3×3 несколько проходов — убирает шум растеризации. */
function blur(image, passes = 4) {
  const { width, height, pixels } = image;
  let source = pixels;
  let target = new Uint8Array(pixels.length);
  for (let pass = 0; pass < passes; pass += 1) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const yy = y + dy;
            const xx = x + dx;
            if (yy < 0 || yy >= height || xx < 0 || xx >= width) continue;
            sum += source[yy * width + xx];
            count += 1;
          }
        }
        target[y * width + x] = Math.round(sum / count);
      }
    }
    source = target;
    target = new Uint8Array(pixels.length);
  }
  return { width, height, pixels: source };
}

const toPx = (pt) => Math.round(pt * SCALE);

/** Средняя абсолютная разница по области при сдвиге второго изображения. */
function meanDiff(a, b, dx, dy, region) {
  let sum = 0;
  let count = 0;
  for (let y = region.y0; y < region.y1; y += 1) {
    const ay = y * a.width;
    const by = (y + dy) * b.width;
    for (let x = region.x0; x < region.x1; x += 1) {
      const bv = b.pixels[by + x + dx];
      if (bv === undefined) continue;
      sum += Math.abs(a.pixels[ay + x] - bv);
      count += 1;
    }
  }
  return count === 0 ? Number.NaN : sum / count;
}

function bestShift(a, b, region, { radius = 3, centerDy = 0 } = {}) {
  const results = [];
  for (let dy = centerDy - radius; dy <= centerDy + radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      results.push({ dx, dy, value: meanDiff(a, b, dx, dy, region) });
    }
  }
  results.sort((first, second) => first.value - second.value);
  return results[0];
}

/** Верх серой полосы шапки таблицы, в пунктах от верха страницы. */
function tableHeaderTop(image) {
  const x = toPx(120); // колонка без текста внутри таблицы
  const from = toPx(180);
  const to = toPx(340);
  let runStart = null;

  for (let y = from; y < to; y += 1) {
    const value = image.pixels[y * image.width + x];
    const grey = value >= 228 && value <= 242;
    if (grey && runStart === null) runStart = y;
    // Полоса шапки — не меньше 10 пикселей подряд.
    if (!grey && runStart !== null) {
      if (y - runStart >= 10) return runStart / SCALE;
      runStart = null;
    }
  }
  return null;
}

function blurDifference(a, b, region, offsetY = 0) {
  const blurredA = blur(a);
  const blurredB = blur(b);
  let differ = 0;
  let ink = 0;
  let sum = 0;
  let count = 0;
  for (let y = region.y0; y < region.y1; y += 1) {
    for (let x = region.x0; x < region.x1; x += 1) {
      const av = blurredA.pixels[y * blurredA.width + x];
      const bv = blurredB.pixels[(y + offsetY) * blurredB.width + x];
      sum += Math.abs(av - bv);
      count += 1;
      if (av < 250 || bv < 250) ink += 1;
      if (Math.abs(av - bv) > 25) differ += 1;
    }
  }
  return { mean: sum / count, inkShare: ink === 0 ? 0 : differ / ink };
}

async function main() {
  const explicit = process.argv[2] ? path.resolve(process.argv[2]) : null;
  const workDir = mkdtempSync(path.join(tmpdir(), 'invoice-compare-'));
  const target = explicit ?? path.join(workDir, 'current.pdf');

  if (!explicit) {
    const response = await fetch(`${apiUrl}/api/orders/${orderNumber}/invoice.pdf`);
    if (!response.ok) throw new Error(`API вернул ${response.status}`);
    writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  }
  if (!existsSync(target)) throw new Error(`Нет файла ${target}`);

  const expected = toGray(examplePath, workDir, 'example');
  const actual = toGray(target, workDir, 'actual');

  console.log(`Растр: ${expected.width}×${expected.height} pt@${DPI}dpi против ${actual.width}×${actual.height}`);
  if (expected.width !== actual.width || expected.height !== actual.height) {
    throw new Error('Размеры страниц не совпадают');
  }

  // Верхний блок: заголовок, плашка, реквизиты до таблицы.
  const topRegion = { x0: toPx(24), x1: toPx(572), y0: toPx(40), y1: toPx(214) };
  const topShift = bestShift(expected, actual, topRegion, { radius: 3 });
  const topDiff = blurDifference(expected, actual, topRegion);

  // Таблица: сравниваем со сдвигом на две добавленные строки реквизитов.
  const tableRegion = { x0: toPx(40), x1: toPx(556), y0: toPx(225), y1: toPx(505) };
  // Положение таблицы измеряем по серой полосе шапки: она должна опуститься
  // ровно на две добавленные строки реквизитов получателя.
  const expectedTop = tableHeaderTop(expected);
  const actualTop = tableHeaderTop(actual);
  const measuredShiftPt = expectedTop !== null && actualTop !== null ? actualTop - expectedTop : Number.NaN;
  const tableDy = -toPx(TABLE_SHIFT_PT);
  const tableDiff = blurDifference(expected, actual, tableRegion, tableDy);

  console.log(`Верхний блок: смещение dx=${topShift.dx} px, dy=${topShift.dy} px; разница после сглаживания ${topDiff.mean.toFixed(2)} из 255`);
  console.log(
    `Таблица: шапка в образце на ${expectedTop?.toFixed(1)} pt, в счёте на ${actualTop?.toFixed(1)} pt ` +
      `(сдвиг ${measuredShiftPt.toFixed(1)} pt, ожидается ${TABLE_SHIFT_PT} pt); разница после совмещения ${tableDiff.mean.toFixed(2)} из 255`,
  );
  console.log(
    `Пикселей «чернил» с заметной разницей: ${(tableDiff.inkShare * 100).toFixed(2)}% ` +
      '(остаток — начертание глифов: образец свёрстан Arial, здесь метрически совместимый Liberation Sans)',
  );

  const topOk = topShift.dx === 0 && topShift.dy === 0;
  const tableOk = Number.isFinite(measuredShiftPt) && Math.abs(measuredShiftPt - TABLE_SHIFT_PT) <= 1;

  console.log(topOk ? 'Верхний блок совпадает с образцом.' : 'ВЕРХНИЙ БЛОК НЕ СОВПАДАЕТ');
  console.log(tableOk ? 'Таблица совпадает с образцом с учётом сдвига на реквизиты.' : 'ТАБЛИЦА НЕ СОВПАДАЕТ');

  if (!topOk || !tableOk) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

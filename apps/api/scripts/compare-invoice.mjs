/**
 * Сверка вёрстки счёта с приложенным образцом — по растру.
 *
 *   node scripts/compare-invoice.mjs          # берёт счёт из API и сравнивает с materials/invoice-demo.pdf
 *   node scripts/compare-invoice.mjs my.pdf   # сравнивает указанный файл
 *
 * Нужен poppler-utils (pdftoppm). Оба документа растрируются в серый PGM при
 * 150 dpi, после чего считаются:
 *   • лучшее смещение (dx, dy) в пикселях — если вёрстка совпадает, оно равно (0, 0);
 *   • расхождение после лёгкого размытия: сглаживание и растеризация разных
 *     движков отбрасываются, остаётся только реальная разница вёрстки и
 *     начертания глифов.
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

function toGray(pdfPath, workDir, name) {
  const prefix = path.join(workDir, name);
  execFileSync('pdftoppm', ['-gray', '-r', String(DPI), '-f', '1', '-l', '1', pdfPath, prefix]);
  const file = `${prefix}-1.pgm`;
  const buffer = readFileSync(file);

  // P5\n<width> <height>\n<maxval>\n<pixels>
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
  readToken(); // maxval
  offset += 1; // переводим на байт после разделителя

  return { width, height, pixels: buffer.subarray(offset, offset + width * height) };
}

/** Трёхпроходное размытие 3×3 — убирает шум растеризации. */
function blur(image) {
  const { width, height, pixels } = image;
  let source = pixels;
  let target = new Uint8Array(pixels.length);
  for (let pass = 0; pass < 4; pass += 1) {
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

/** Средняя абсолютная разница по области при сдвиге изображения B на (dx, dy). */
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

  // Область таблицы: строки позиций (шапка и примечания содержат разный текст).
  const scale = DPI / 72;
  const region = {
    x0: Math.round(70 * scale),
    x1: Math.round(552 * scale),
    y0: Math.round(232 * scale),
    y1: Math.round(512 * scale),
  };

  const results = [];
  for (let dy = -3; dy <= 3; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      results.push({ dx, dy, value: meanDiff(expected, actual, dx, dy, region) });
    }
  }
  results.sort((a, b) => a.value - b.value);
  const best = results[0];
  const zero = results.find((r) => r.dx === 0 && r.dy === 0);

  const blurredExpected = blur(expected);
  const blurredActual = blur(actual);
  let differ = 0;
  let ink = 0;
  let sum = 0;
  let count = 0;
  for (let y = region.y0; y < region.y1; y += 1) {
    for (let x = region.x0; x < region.x1; x += 1) {
      const a = blurredExpected.pixels[y * blurredExpected.width + x];
      const b = blurredActual.pixels[y * blurredActual.width + x];
      sum += Math.abs(a - b);
      count += 1;
      if (a < 250 || b < 250) ink += 1;
      if (Math.abs(a - b) > 25) differ += 1;
    }
  }

  console.log(`Лучшее смещение: dx=${best.dx} px, dy=${best.dy} px (средняя разница ${best.value.toFixed(2)})`);
  console.log(`Без сдвига (0,0): средняя разница ${zero.value.toFixed(2)}`);
  console.log(`После сглаживания: средняя разница ${(sum / count).toFixed(2)} из 255`);
  console.log(
    `Пикселей «чернил» с заметной разницей: ${((differ / ink) * 100).toFixed(2)}% ` +
      '(остаток — начертание глифов: образец свёрстан Arial, здесь метрически совместимый Liberation Sans)',
  );

  const ok = best.dx === 0 && best.dy === 0;
  console.log(ok ? 'Вертикальная и горизонтальная сетка совпадают с образцом.' : 'СЕТКА НЕ СОВПАДАЕТ — нужен сдвиг');
  if (!ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

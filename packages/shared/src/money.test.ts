import { describe, expect, it } from 'vitest';
import { formatKopecks, formatKopecksPlain, lineTotalKopecks } from './money';

describe('деньги в копейках', () => {
  it('форматирует итог учебной заявки', () => {
    // 131 786,00 ₽ — итог из ТЗ. Пробелы неразрывные, поэтому сравниваем по цифрам.
    const formatted = formatKopecks(13178600);
    expect(formatted.replace(/\u00a0|\u202f/g, ' ')).toBe('131 786,00 ₽');
  });

  it('форматирует без символа валюты', () => {
    expect(formatKopecksPlain(13178600).replace(/\u00a0|\u202f/g, ' ')).toBe('131 786,00');
  });

  it('не принимает дробные копейки', () => {
    expect(() => formatKopecks(100.5)).toThrow(TypeError);
    expect(() => formatKopecks(Number.NaN)).toThrow(TypeError);
  });

  it('считает сумму по позиции в целых копейках', () => {
    expect(lineTotalKopecks(8, 203800)).toBe(1630400);
    expect(lineTotalKopecks(2, 862100)).toBe(1724200);
  });

  it('отклоняет некорректное количество и цену', () => {
    expect(() => lineTotalKopecks(0, 100)).toThrow(TypeError);
    expect(() => lineTotalKopecks(1.5, 100)).toThrow(TypeError);
    expect(() => lineTotalKopecks(2, -1)).toThrow(TypeError);
  });

  it('не накапливает ошибку округления', () => {
    // Классический пример: 0.1 + 0.2 в копейках — точное целое.
    const total = lineTotalKopecks(3, 10) + lineTotalKopecks(3, 20);
    expect(total).toBe(90);
    expect(Number.isInteger(total)).toBe(true);
  });
});

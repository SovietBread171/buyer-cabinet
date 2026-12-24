import { expect, test, type Page } from '@playwright/test';

/**
 * Проверяем ровно то, что просит задание: данные и суммы, состояние
 * неподобранной позиции, скачивание счёта, переключение статусов
 * и читаемость на телефоне.
 */

/** Неразрывные пробелы в числах: сравниваем текст после нормализации. */
function normalize(text: string): string {
  return text.replace(/\u00a0|\u202f/g, ' ').replace(/\s+/g, ' ').trim();
}

async function setDemoState(page: Page, preset: string): Promise<void> {
  const response = await page.request.get(`/state/${preset}`, { maxRedirects: 0 });
  expect(response.status(), `переход в состояние ${preset}`).toBe(307);
  await page.goto('/');
}

test.beforeEach(async ({ page }) => {
  await setDemoState(page, 'matching');
});

test.afterAll(async ({ request }) => {
  // Возвращаем демо в исходное состояние учебных данных.
  await request.get('/state/matching', { maxRedirects: 0 });
});

test.describe('карточка заявки', () => {
  test('показывает номер заявки, реквизиты и итог 131 786 ₽', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /№ 853933/ })).toBeVisible();
    await expect(page.getByText('ООО Учебный покупатель').first()).toBeVisible();
    await expect(page.getByText('0000000000').first()).toBeVisible();

    const body = normalize(await page.locator('body').innerText());
    expect(body).toContain('131 786,00 ₽');
    expect(body).toContain('Итог по 9 позициям из 10');
  });

  test('неподобранная позиция не выглядит бесплатной или ошибочной', async ({ page }) => {
    await page.goto('/');

    const pendingItem = page.getByText('Тройник DN160/110 45°').first();
    await expect(pendingItem).toBeVisible();
    await expect(page.getByText('Ожидает подбора').first()).toBeVisible();

    // В итог она не входит — итог остаётся суммой девяти позиций.
    const body = normalize(await page.locator('body').innerText());
    expect(body).toContain('131 786,00 ₽');
    expect(body).toContain('в итог не включена');
    expect(body).toContain('Итог ещё изменится');
  });

  test('кнопка скачивания отдаёт настоящий PDF-счёт', async ({ page }) => {
    await page.goto('/');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Скачать счёт PDF' }).first().click(),
    ]);

    expect(download.suggestedFilename()).toBe('invoice-DEMO-853933.pdf');

    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const pdf = Buffer.concat(chunks);

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(10_000);
  });

  test('переключение демо-состояний меняет интерфейс', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: /Демо-состояния/ }).click();
    await page.getByRole('button', { name: /Предложение готово/ }).click();

    await expect(page.getByText('Подтвердите предложение').first()).toBeVisible();
    const body = normalize(await page.locator('body').innerText());
    expect(body).toContain('Итог по 10 позициям');
    expect(body).toContain('136 746,00 ₽');
    expect(body).toContain('Все позиции подобраны — итог окончательный');
  });

  test('в состоянии «заявка получена» счёта ещё нет', async ({ page }) => {
    await setDemoState(page, 'received');

    await expect(page.getByText('Счёт ещё не сформирован')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Скачать счёт PDF' })).toHaveCount(0);
  });

  test('прямая ссылка на состояние открывает нужный статус', async ({ page }) => {
    await page.goto('/state/paid');

    await expect(page.getByText('От вас ничего не требуется').first()).toBeVisible();
    await expect(page.getByText('Оплачено').first()).toBeVisible();
  });
});

test.describe('мобильная вёрстка', () => {
  test.skip(({ isMobile }) => !isMobile, 'только для мобильного проекта');

  test('позиции показываются карточками, суммы читаются', async ({ page }) => {
    await page.goto('/');

    const cards = page.getByTestId('positions-cards');
    await expect(cards).toBeVisible();
    // На телефоне используется список карточек, а не таблица.
    await expect(page.getByTestId('positions-table')).toBeHidden();
    await expect(cards.getByText('Труба НПВХ для наружной канализации SN4 Ду110, 3 м')).toBeVisible();
    await expect(cards.getByText('Ожидает подбора').first()).toBeVisible();

    const body = normalize(await page.locator('body').innerText());
    expect(body).toContain('16 304,00 ₽');

    // Горизонтальной прокрутки быть не должно.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

import { expect, test, type Page } from '@playwright/test';

/**
 * Сквозные проверки кабинета: данные и суммы, состояния маршрута, счёт,
 * поиск, страница позиции, адаптив.
 *
 * Тесты идут по живому приложению и меняют этап заявки, поэтому запускать их
 * нужно на локальной сборке, а не на публичном демо.
 */

/** Неразрывные пробелы в суммах: сравниваем текст после нормализации. */
function normalize(text: string): string {
  return text.replace(/\u00a0|\u202f/g, ' ').replace(/\s+/g, ' ').trim();
}

async function setStage(page: Page, stage: string): Promise<void> {
  const response = await page.request.get(`/state/${stage}`, { maxRedirects: 0 });
  expect(response.status(), `переход на этап ${stage}`).toBe(307);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
}

async function bodyText(page: Page): Promise<string> {
  return normalize(await page.locator('body').innerText());
}

test.beforeEach(async ({ page }) => {
  await setStage(page, 'matching');
});

test.afterAll(async ({ request }) => {
  // Возвращаем демо в исходное состояние учебных данных.
  await request.get('/state/matching', { maxRedirects: 0 });
});

test.describe('карточка заявки', () => {
  test('показывает номер, этап и итог 131 786 ₽', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Заявка\s*№\s*853933/ })).toBeVisible();
    await expect(page.locator('#badge')).toHaveText('Подбираем товары');

    const text = await bodyText(page);
    expect(text).toContain('131 786 ₽');
    expect(text).toContain('За 9 позиций');
    expect(text).toContain('Подобрано 9 из 10');

    // Реквизиты до оплаты не показываются: они нужны только к оплате.
    await expect(page.locator('#payer')).toHaveCount(0);
    await expect(page.locator('#org')).toHaveCount(0);
  });

  test('счётчик уведомлений мигает и обнуляется после прочтения', async ({ page }) => {
    // На этапе подбора входящих уведомлений два: заявка получена и подбор начат.
    await expect(page.locator('#bellCount')).toHaveText('(2)');

    await page.click('#bell');
    await expect(page.locator('#dialogTitle')).toHaveText('Уведомления');
    const dialog = await normalize(await page.locator('dialog').innerText());
    expect(dialog).toContain('Заявка получена');
    expect(dialog).toContain('Подбираем товары');
    expect(dialog).toContain('Поставщик');

    await page.click('#close');
    await expect(page.locator('#bellCount')).toHaveCount(0);

    // Новый этап — новые уведомления.
    await setStage(page, 'clarification');
    await expect(page.locator('#bellCount')).toHaveText('(3)');
  });

  test('неподобранная позиция не выглядит бесплатной или ошибочной', async ({ page }) => {
    const pending = page.locator('.item', { hasText: 'Тройник DN160/110 45°' });
    await expect(pending).toBeVisible();
    await expect(pending.locator('small')).toHaveText('В подборе');
    await expect(pending.locator('code')).toHaveText('Позиция 10');

    const metrics = normalize(await pending.locator('.metrics').innerText());
    expect(metrics).toContain('Уточняется');
    expect(metrics).toContain('—');

    // Позиция лежит в отдельной группе «Дата уточняется» и не входит в итог.
    const group = page.locator('.shipment', { hasText: 'Дата уточняется' });
    await expect(group).toBeVisible();
    expect(normalize(await bodyText(page))).toContain('За 9 позиций');
  });

  test('маршрут показывает пройденные этапы и прогноз поставок', async ({ page }) => {
    const steps = page.locator('#steps li');
    await expect(steps).toHaveCount(8);
    await expect(steps.nth(0)).toHaveClass(/passed/);
    await expect(steps.nth(1)).toHaveClass(/present/);
    await expect(steps.nth(1)).toContainText('Сейчас');
    await expect(steps.nth(5)).toContainText('План · 30 дек');
    await expect(steps.nth(6)).toContainText('План · 12 янв');
  });

  test('история раскрывается и содержит события с ролями', async ({ page }) => {
    await page.click('#toggleLog');
    const history = page.locator('#history');
    await expect(history).toBeVisible();
    const text = normalize(await history.innerText());
    expect(text).toContain('Заявка получена');
    expect(text).toContain('Система');
    expect(text).toContain('Подбираем товары');
  });

  test('поиск фильтрует позиции и пересчитывает сумму', async ({ page }) => {
    await page.fill('#search', 'муфта');
    await expect(page.locator('#matches')).toHaveText('Показано 1 из 10');
    await expect(page.locator('#subtotal')).toContainText('По запросу');
    await expect(page.locator('#subtotal')).toContainText('3 710 ₽');

    await page.fill('#search', 'DEMO-009');
    await expect(page.locator('#matches')).toHaveText('Показано 1 из 10');

    await page.fill('#search', 'нет такого товара');
    await expect(page.locator('#empty')).toBeVisible();
    await page.click('#clear');
    await expect(page.locator('#matches')).toHaveText('Показано 10 из 10');
  });

  test('кнопка скачивания отдаёт настоящий PDF-счёт', async ({ page }) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#download'),
    ]);

    expect(download.suggestedFilename()).toBe('DEMO-853933-v1.pdf');

    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const pdf = Buffer.concat(chunks);

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(10_000);
  });
});

test.describe('состояния маршрута', () => {
  test('уточнение: просит решение и показывает предложение по позиции 10', async ({ page }) => {
    await setStage(page, 'clarification');

    await expect(page.locator('#badge')).toHaveText('Нужно уточнение');
    await expect(page.locator('#badge')).toHaveClass(/attention/);
    await expect(page.locator('#notice')).toContainText('Подойдёт тройник DN160/110, 45°?');

    await page.click('#clarify');
    await expect(page).toHaveURL(/#item-10$/);
    const page10 = normalize(await page.locator('#product').innerText());
    expect(page10).toContain('Позиция 10 из 10');
    expect(page10).toContain('1 240 ₽');
    expect(page10).toContain('4 960 ₽');
    await expect(page.locator('#agree')).toHaveText('Согласовать тройник');
  });

  test('предложение готово: кнопка подтверждения и полный итог', async ({ page }) => {
    await setStage(page, 'offer_ready');

    await expect(page.locator('#action')).toBeVisible();
    await expect(page.locator('#action')).toHaveText('Подтвердить предложение');
    const text = await bodyText(page);
    expect(text).toContain('136 746 ₽');
    expect(text).toContain('Итого');

    // Подтверждение переводит заявку на этап оплаты.
    await page.click('#action');
    await expect(page.locator('#dialogTitle')).toHaveText('Подтвердить предложение?');
    await page.click('#yes');
    await expect(page.locator('#badge')).toHaveText('Ожидает оплаты');
    expect(await bodyText(page)).toContain('Сборка начнётся после оплаты');
  });

  test('заявка получена: счёта ещё нет, итог в расчёте', async ({ page }) => {
    await setStage(page, 'received');

    await expect(page.locator('#badge')).toHaveText('Заявка получена');
    await expect(page.locator('#amount')).toHaveText('В расчёте');
    await expect(page.locator('#doc')).toBeHidden();
    await expect(page.locator('#count')).toHaveText('10 позиций');
    await expect(page.locator('#steps li')).toHaveCount(8);
  });

  test('ожидает оплаты: появляются реквизиты плательщика', async ({ page }) => {
    await setStage(page, 'awaiting_payment');

    await expect(page.locator('#badge')).toHaveText('Ожидает оплаты');
    await expect(page.locator('#payer')).toBeVisible();
    const payer = normalize(await page.locator('#payer').innerText());
    expect(payer).toContain('ООО Учебный покупатель');
    expect(payer).toContain('0000000000');
    expect(payer).toContain('buyer@example.com');

    await page.click('#org');
    await expect(page.locator('#dialogTitle')).toHaveText('Реквизиты плательщика');
    await page.click('#close');
  });

  test('оплачено: первая поставка на сборке, счёт окончательный', async ({ page }) => {
    await setStage(page, 'assembly');

    await expect(page.locator('#label')).toHaveText('Оплачено');
    await expect(page.locator('#kind')).toHaveText('Оплачен · PDF');
    const text = await bodyText(page);
    expect(text).toContain('10 позиций · 106 шт.');
    expect(text).toContain('На сборке');
    // Реквизиты остаются доступны и после оплаты.
    await expect(page.locator('#payer')).toBeVisible();
  });

  test('доставлено: все этапы пройдены, появляется вторая сборка', async ({ page }) => {
    await setStage(page, 'delivered');

    await expect(page.locator('#progressTitle')).toHaveText('Заказ доставлен');
    await expect(page.locator('#steps li')).toHaveCount(10);
    await expect(page.locator('#steps li.passed')).toHaveCount(10);
  });

  test('прямая ссылка на этап открывает нужное состояние', async ({ page }) => {
    await page.goto('/state/transit_1');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('#badge')).toHaveText('Первая поставка в пути');
    expect(await bodyText(page)).toContain('В пути');
  });

  test('демо-блок свёрнут в углу и переключает этап', async ({ page }) => {
    // По умолчанию панель демо скрыта — виден только переключатель.
    await expect(page.locator('#demoPanel')).toHaveCount(0);
    await expect(page.locator('#demoToggle')).toBeVisible();

    const box = await page.locator('#demo').boundingBox();
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    // Блок прижат к правому нижнему углу: на телефоне он поднят над кнопкой «Итог и счёт».
    expect(viewport.width - (box!.x + box!.width)).toBeLessThan(40);
    expect(viewport.height - (box!.y + box!.height)).toBeLessThan(100);

    await page.click('#demoToggle');
    await expect(page.locator('#demoPanel')).toBeVisible();
    await page.locator('.choice[data-state="3"]').click();

    await expect(page.locator('#badge')).toHaveText('Предложение готово');
    expect(await bodyText(page)).toContain('136 746 ₽');
  });
});

test.describe('страница позиции', () => {
  test('открывается по клику и возвращает к заявке', async ({ page }) => {
    await page.locator('.item', { hasText: 'Труба ПВХ Sinikon' }).locator('a').click();
    await expect(page).toHaveURL(/#item-1$/);

    const product = normalize(await page.locator('#product').innerText());
    expect(product).toContain('Позиция 1 из 10');
    expect(product).toContain('Исходный запрос');
    expect(product).toContain('2 038 ₽');
    expect(product).toContain('16 304 ₽');
    expect(product).toContain('План доставки');
    expect(product).toContain('30 декабря 2026');

    await page.click('#product nav a');
    await expect(page.locator('#order')).toBeVisible();
  });

  test('главная «Мои заявки» доступна из шапки', async ({ page }) => {
    await page.click('.brand');
    await expect(page).toHaveURL(/#home$/);
    const home = normalize(await page.locator('#home').innerText());
    expect(home).toContain('Заявка № 853933');
    expect(home).toContain('24 декабря 2026');
  });
});

test.describe('мобильная вёрстка', () => {
  test.skip(({ isMobile }) => !isMobile, 'только для мобильного проекта');

  test('позиции и суммы читаются, горизонтальной прокрутки нет', async ({ page }) => {
    const first = page.locator('.item').first();
    await expect(first).toBeVisible();
    expect(normalize(await first.innerText())).toContain('16 304 ₽');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Плавающая кнопка ведёт к итогу и счёту.
    await expect(page.locator('#jump')).toBeVisible();
    await page.click('#jump');
    await expect(page.locator('#amount')).toBeInViewport();
  });
});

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

/**
 * Ждём гидратацию: в dev-режиме страница компилируется на лету, и клик,
 * сделанный до неё, просто теряется. Признак готовности — обработчик
 * переключателя демо, который появляется только после гидратации.
 */
async function waitHydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const toggle = document.getElementById('demoToggle');
    if (!toggle) return false;
    // У серверной разметки нет обработчиков, у гидратированной появляется
    // служебное поле React.
    const keys = Object.keys(toggle as unknown as Record<string, unknown>);
    return keys.some((key) => key.startsWith('__react'));
  });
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

    // Инструкция по оплате и банковские реквизиты получателя — только к оплате.
    await expect(page.locator('#payInfo')).toHaveCount(0);
  });

  test('реквизиты покупателя доступны сразу — по ссылке под номером заявки', async ({ page }) => {
    await expect(page.locator('.payerLine')).toContainText('ООО Учебный покупатель');
    await waitHydrated(page);

    await page.click('.payerLink');
    await expect(page.locator('#dialogTitle')).toHaveText('Реквизиты покупателя');
    const requisites = normalize(await page.locator('dialog').innerText());
    expect(requisites).toContain('ООО Учебный покупатель');
    expect(requisites).toContain('0000000000');
    expect(requisites).toContain('000000000');
    expect(requisites).toContain('Учебный адрес, дом 0');
    expect(requisites).toContain('buyer@example.com');
    expect(await page.locator('#copyAll').count()).toBe(1);
    await page.click('#close');
  });

  test('срок отгрузки из учебных данных виден в строке позиции', async ({ page }) => {
    const first = page.locator('.item').first();
    await expect(first).toContainText('Отгрузка');
    await expect(first).toContainText('2-3 рабочих дня после оплаты');
    // Плановая доставка — отдельно, в шапке поставки.
    await expect(page.locator('.shipment').first().locator('.groupHead')).toContainText(
      '30 декабря 2026',
    );
  });

  test('два посетителя видят свои состояния, и счёт совпадает с экраном', async ({ browser }) => {
    const first = await browser.newContext();
    const second = await browser.newContext();
    const pageOne = await first.newPage();
    const pageTwo = await second.newPage();

    await pageOne.goto('/');
    await pageTwo.goto('/');
    await pageOne.waitForLoadState('networkidle');
    await pageTwo.waitForLoadState('networkidle');
    await waitHydrated(pageOne);
    await waitHydrated(pageTwo);

    // Второй посетитель уводит свою заявку на последний этап.
    await pageTwo.click('#demoToggle');
    await pageTwo.locator('.choice[data-state="9"]').click();
    await expect(pageTwo.locator('#badge')).toHaveText('Доставлено');

    // Первый обновляет страницу — остаётся на исходных данных.
    await pageOne.reload();
    await pageOne.waitForLoadState('networkidle');
    await expect(pageOne.locator('#badge')).toHaveText('Подбираем товары');
    expect(normalize(await pageOne.locator('#amount').innerText())).toContain('131 786');

    // И его счёт — первой версии, с той же суммой.
    const [download] = await Promise.all([
      pageOne.waitForEvent('download'),
      pageOne.click('#download'),
    ]);
    expect(download.suggestedFilename()).toBe('DEMO-853933-v1.pdf');

    // У второго состояние своё.
    expect(normalize(await pageTwo.locator('#amount').innerText())).toContain('136 746');

    await first.close();
    await second.close();
  });

  test('кнопка сброса возвращает исходные данные', async ({ page }) => {
    await setStage(page, 'delivered');
    await expect(page.locator('#badge')).toHaveText('Доставлено');

    await waitHydrated(page);
    await page.click('#demoToggle');
    await page.click('#demoReset');

    await expect(page.locator('#badge')).toHaveText('Подбираем товары');
    expect(normalize(await page.locator('#amount').innerText())).toContain('131 786');
  });

  test('счётчик уведомлений на иконке и в заголовке вкладки, обнуляется после прочтения', async ({ page }) => {
    // На этапе подбора входящих уведомлений два: заявка получена и подбор начат.
    await expect(page.locator('#bellCount')).toHaveText('2');
    await expect(page).toHaveTitle(/^\(2\) Заявка № 853933/);
    // На самой странице счётчик не дублируется.
    await expect(page.locator('.notifyCount')).toHaveCount(0);

    await page.click('#bell');
    await expect(page.locator('#dialogTitle')).toHaveText('Уведомления');
    const dialog = await normalize(await page.locator('dialog').innerText());
    expect(dialog).toContain('Заявка получена');
    expect(dialog).toContain('Подбираем товары');
    expect(dialog).toContain('Поставщик');

    await page.click('#close');
    await expect(page.locator('#bellCount')).toHaveCount(0);
    await expect(page).toHaveTitle(/^Заявка № 853933/);

    // Новый этап — новые уведомления.
    await setStage(page, 'clarification');
    await expect(page.locator('#bellCount')).toHaveText('3');
    await expect(page).toHaveTitle(/^\(3\) Заявка № 853933/);
  });

  test('шапка не сдвигается при прокрутке', async ({ page }) => {
    await expect(page.locator('#steps')).toBeVisible();
    // Ждём гидратацию: обработчик прокрутки вешается уже на клиенте.
    await page.waitForTimeout(500);
    const bellBefore = await page.locator('#bell').boundingBox();

    await page.evaluate(() => window.scrollTo(0, 400));
    // В компактном режиме появляется контекст заявки.
    await expect(page.locator('#mini')).toBeVisible();

    const bellAfter = await page.locator('#bell').boundingBox();
    expect(Math.abs(bellAfter!.x - bellBefore!.x)).toBeLessThan(1);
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

  test('ожидает оплаты: инструкция по оплате и подтверждение', async ({ page }) => {
    await setStage(page, 'awaiting_payment');

    await expect(page.locator('#badge')).toHaveText('Ожидает оплаты');
    // Сводка читается как требование оплаты, а не как «Итого».
    await expect(page.locator('#label')).toHaveText('К оплате');
    // Кнопки «оплатить» в один клик нет: оплата идёт в банке по реквизитам.
    await expect(page.locator('#action')).toBeHidden();
    await expect(page.locator('#org')).toHaveCount(0);

    const pay = normalize(await page.locator('#payInfo').innerText()).toLowerCase();
    expect(pay).toContain('как оплатить');
    expect(pay).toContain('оплатите до 25 декабря 2026');
    // Реквизиты получателя платежа, а не только данные покупателя.
    expect(pay).toContain('ооо «учебный поставщик»');
    expect(pay).toContain('0000000001');
    expect(pay).toContain('40702810000000000001');
    expect(pay).toContain('бик');
    expect(pay).toContain('назначение');
    expect(pay).toContain('оплата счёта № demo-853933');
    expect(pay).toContain('плательщик: ооо учебный покупатель');

    // Скачать счёт можно, но это не обязательный шаг.
    await expect(page.locator('#download')).toBeVisible();

    // Реквизиты для оплаты копируются — у каждого значения и все сразу.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    // По кнопке на каждое из семи значений плюс общая кнопка под блоком.
    expect(await page.locator('#payInfo .requisites .copyBtn').count()).toBe(7);

    const innButton = page.locator('#payInfo .copyBtn[aria-label="Копировать ИНН и КПП"]');
    await innButton.click();
    await expect(innButton).toHaveAttribute('title', 'Скопировано');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('0000000001');

    await page.locator('#payInfo > .copyBtn').click();
    await expect(page.locator('#payInfo > .copyBtn')).toContainText('Скопировано');
    const all = await page.evaluate(() => navigator.clipboard.readText());
    expect(all).toContain('40702810000000000001');
    expect(all).toContain('Оплата счёта № DEMO-853933');

    // Подтверждение оплаты меняет кнопку на статус, этап остаётся прежним.
    await page.click('#paid');
    await expect(page.locator('.paidConfirmed')).toContainText('Вы подтвердили оплату');
    await expect(page.locator('#paid')).toHaveCount(0);
    await expect(page.locator('#badge')).toHaveText('Ожидает оплаты');
  });

  test('оплачено: первая поставка на сборке, счёт окончательный', async ({ page }) => {
    await setStage(page, 'assembly');

    await expect(page.locator('#label')).toHaveText('Оплачено');
    await expect(page.locator('#kind')).toHaveText('Оплачен · PDF');
    const text = await bodyText(page);
    expect(text).toContain('10 позиций · 106 шт.');
    expect(text).toContain('На сборке');
    // Инструкция по оплате и реквизиты показываются только на этапе оплаты.
    await expect(page.locator('#payInfo')).toHaveCount(0);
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
    // Блок прижат к правому нижнему углу и виден на экране: на телефоне он
    // поднят над кнопкой «Итог и счёт». Отрицательный зазор означал бы, что
    // блок уехал за пределы экрана.
    const rightGap = viewport.width - (box!.x + box!.width);
    const bottomGap = viewport.height - (box!.y + box!.height);
    expect(rightGap).toBeGreaterThanOrEqual(0);
    expect(rightGap).toBeLessThan(40);
    expect(bottomGap).toBeGreaterThanOrEqual(0);
    expect(bottomGap).toBeLessThan(100);

    await page.click('#demoToggle');
    await expect(page.locator('#demoPanel')).toBeVisible();

    // Наведение не должно сбрасывать градиент кнопки: иначе она мигает.
    const playBackground = async () =>
      page.locator('#play').evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(await playBackground()).not.toBe('none');
    await page.hover('#play');
    await page.waitForTimeout(300);
    expect(await playBackground()).not.toBe('none');

    await page.locator('.choice[data-state="3"]').click();

    await expect(page.locator('#badge')).toHaveText('Предложение готово');
    expect(await bodyText(page)).toContain('136 746 ₽');
  });
});

test.describe('страница позиции', () => {
  test('открывается по клику и возвращает к заявке', async ({ page }) => {
    await page.locator('.item', { hasText: 'Труба ПВХ Sinikon' }).locator('a').click();
    await expect(page).toHaveURL(/#item-1$/);

    const detail = page.locator('#product');
    await expect(detail).toContainText('Позиция 1 из 10');
    const product = normalize(await detail.innerText());
    expect(product).toContain('Исходный запрос');
    expect(product).toContain('2 038 ₽');
    expect(product).toContain('16 304 ₽');
    expect(product).toContain('Плановая доставка');
    expect(product).toContain('2-3 рабочих дня после оплаты');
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

  test('мобильная вёрстка: контент во всю ширину, текущий этап маршрута в кадре', async ({ page }) => {
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));

    // Боковых полей у карточек нет.
    const goods = await page.locator('.goods').boundingBox();
    expect(goods!.x).toBeLessThan(2);
    expect(viewport.width - (goods!.x + goods!.width)).toBeLessThan(2);

    // Маршрут: история на месте, текущий этап виден, будущие этапы скрыты.
    const list = page.locator('#steps');
    const box = (await list.boundingBox())!;
    const present = (await page.locator('#steps li.present').boundingBox())!;
    expect(present.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(present.x + present.width).toBeLessThanOrEqual(box.x + box.width + 1);
    await expect(page.locator('#steps li.future:visible')).toHaveCount(0);
    expect(await page.locator('#steps li.passed').count()).toBeGreaterThan(0);
  });
});

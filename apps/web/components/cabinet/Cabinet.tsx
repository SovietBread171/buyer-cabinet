'use client';

import {
  STAGES,
  formatMoney,
  type BatchView,
  type ItemView,
  type OrderView,
  type RouteStepView,
  type Stage,
} from '@buyer-cabinet/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyStage,
  confirmPayment,
  invoiceUrl,
  markNotificationsRead,
  resetStage,
  stageByIndex,
} from '@/lib/client-api';
import { Icon, Logo, type IconName } from './Icon';

type ViewName = 'home' | 'order' | 'product';
type DialogName = null | 'payer' | 'confirm' | 'invoice' | 'scenarios' | 'notifications';

const SCENARIO_LENGTH = 10;
const LAST_STAGE = SCENARIO_LENGTH - 1;
const PLAY_INTERVAL = 3600;

/** Нормализация запроса — та же, что и при подготовке данных на сервере. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[×хx]/g, 'x')
    .replace(/[–— -]/g, '');
}

function groupIcon(name: IconName) {
  return <Icon name={name} />;
}

export function Cabinet({ initialView }: { initialView: OrderView }) {
  const [view, setView] = useState(initialView);
  const [term, setTerm] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const [unreadSnapshot, setUnreadSnapshot] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [compact, setCompact] = useState(false);
  const [jumpAway, setJumpAway] = useState(false);
  const [route, setRoute] = useState<{ name: ViewName; item: number | null }>({
    name: 'order',
    item: null,
  });
  const [error, setError] = useState<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepsRef = useRef<HTMLOListElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const savedScroll = useRef(0);
  const focusedItem = useRef<Element | null>(null);
  const previousView = useRef<'initial' | ViewName>('initial');
  const stageRef = useRef(view.stageIndex);
  stageRef.current = view.stageIndex;

  const qty = view.matchedCount;
  const itemCount = view.items.length;
  const unread = view.notifications.unreadCount;

  // --- Переключение этапов -------------------------------------------------

  const goToStage = useCallback(async (index: number) => {
    setError(null);
    try {
      const next = await applyStage(stageByIndex(index));
      setView(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сменить этап');
    }
  }, []);

  const resetDemo = useCallback(async () => {
    setError(null);
    setPlaying(false);
    try {
      setView(await resetStage());
      setDemoOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось вернуть исходные данные');
    }
  }, []);

  const confirmPaid = useCallback(async () => {
    setError(null);
    try {
      setView(await confirmPayment());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось подтвердить оплату');
    }
  }, []);

  const advanceTo = useCallback(
    async (stage: Stage) => {
      await advance(STAGES.indexOf(stage));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goToStage],
  );

  const advance = useCallback(
    async (index: number) => {
      setDialog(null);
      setPaused(false);
      setPlaying(false);
      await goToStage(index);
      window.scrollTo(0, 0);
      headingRef.current?.focus({ preventScroll: true });
    },
    [goToStage],
  );

  // --- Демо-воспроизведение ------------------------------------------------

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const next = stageRef.current + 1;
      if (next > LAST_STAGE) {
        setPlaying(false);
        return;
      }
      void (async () => {
        const updated = await applyStage(stageByIndex(next));
        setView(updated);
        if (next === LAST_STAGE) setPlaying(false);
      })();
    }, PLAY_INTERVAL);
    return () => window.clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && playing) {
        setPlaying(false);
        setPaused(stageRef.current !== LAST_STAGE);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [playing]);

  const togglePlay = useCallback(async () => {
    if (playing) {
      setPlaying(false);
      setPaused(stageRef.current !== LAST_STAGE);
      return;
    }
    setPlaying(true);
    if (!paused) {
      window.scrollTo(0, 0);
      const first = await applyStage(stageByIndex(0));
      setView(first);
    }
    setPaused(false);
  }, [playing, paused]);

  const playLabel = playing ? 'Пауза' : paused ? 'Продолжить' : 'Демо';

  // --- Маршрутизация по хэшу -------------------------------------------------

  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash;
      const match = /^#item-([1-9]|10)$/.exec(hash);
      if (route.name === 'order' && match) {
        savedScroll.current = window.scrollY;
        const active = document.activeElement?.closest('[data-item]') ?? null;
        focusedItem.current = active;
      }
      setDialog(null);
      setRoute(
        match
          ? { name: 'product', item: Number(match[1]) - 1 }
          : hash === '#home'
            ? { name: 'home', item: null }
            : { name: 'order', item: null },
      );
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [route.name]);

  useEffect(() => {
    const previous = previousView.current;
    const returning = previous === 'product' && route.name === 'order';
    window.scrollTo(0, returning ? savedScroll.current : 0);

    if (previous !== 'initial') {
      const target =
        returning && focusedItem.current?.isConnected
          ? (focusedItem.current as HTMLElement)
          : headingRef.current;
      target?.focus({ preventScroll: true });
    }
    previousView.current = route.name;
  }, [route]);

  // Счётчик непрочитанных — в заголовке вкладки, как на почтовых сервисах.
  useEffect(() => {
    const prefix = view.notifications.unreadCount > 0 ? `(${view.notifications.unreadCount}) ` : '';
    if (route.name === 'home') document.title = `${prefix}Мои заявки`;
    else if (route.name === 'product' && route.item !== null) {
      document.title = `${prefix}${view.items[route.item]?.page.heading ?? ''} · Заявка 853933`;
    } else document.title = `${prefix}Заявка № ${view.number} · Кабинет покупателя`;
  }, [route, view]);

  const measure = useCallback(() => {
    const on = route.name === 'order' && window.scrollY > 110;
    setCompact(on);

    const aside = summaryRef.current?.parentElement;
    if (aside) aside.style.setProperty('--side-height', `${aside.offsetHeight}px`);

    // Плавающая кнопка «К итогу и счёту» прячется, когда сводка и так на экране.
    const summary = summaryRef.current;
    setJumpAway(
      route.name !== 'order' ||
        (summary !== null && summary.getBoundingClientRect().top < window.innerHeight - 45),
    );
  }, [route.name]);

  useEffect(() => {
    const onScroll = () => measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [measure]);

  // На телефоне маршрут — горизонтальная лента: держим текущий этап в кадре.
  useEffect(() => {
    const list = stepsRef.current;
    if (!list) return;
    const current = list.querySelector<HTMLElement>('li.present');
    if (!current || list.scrollWidth <= list.clientWidth) return;
    const box = current.getBoundingClientRect();
    const listBox = list.getBoundingClientRect();
    list.scrollLeft += box.left - listBox.left - (list.clientWidth - box.width) / 2;
  }, [view.stage, view.stageIndex, route.name]);

  // --- Поиск по позициям -----------------------------------------------------

  const normalizedTerm = normalize(term.trim());

  const filtered = useMemo(
    () =>
      normalizedTerm
        ? view.items.filter((item) => item.searchText.includes(normalizedTerm))
        : view.items,
    [view.items, normalizedTerm],
  );

  const sumOf = (items: ItemView[]) =>
    items.reduce((total, item) => total + (item.matched ? (item.lineTotalKopecks ?? 0) : 0), 0);

  const groups = useMemo(() => {
    const result: Array<{ batch: BatchView | null; items: ItemView[] }> = [];
    for (const batch of view.batches) {
      const rows = filtered.filter((item) => item.matched && item.batchIndex === batch.index);
      if (rows.length > 0) result.push({ batch, items: rows });
    }
    const pending = filtered.filter((item) => !item.matched);
    if (pending.length > 0) result.push({ batch: null, items: pending });
    return result;
  }, [filtered, view.batches]);

  const filteredSum = sumOf(filtered);
  const matchesLabel = `Показано ${filtered.length} из ${itemCount}`;
  const subtotalLabel = filteredSum
    ? `${normalizedTerm ? 'По запросу ' : qty === 9 ? 'За 9 позиций ' : 'Итого '}${formatMoney(filteredSum)}`
    : '';

  // --- Диалоги -----------------------------------------------------------------

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (dialog && !node.open) {
      setPlaying(false);
      node.showModal();
      node.scrollTop = 0;
    }
    if (!dialog && node.open) node.close();
  }, [dialog]);

  // Открыли уведомления — помечаем их прочитанными, но ещё показываем,
  // какие именно были новыми.
  useEffect(() => {
    if (dialog !== 'notifications') return;
    if (view.notifications.unreadCount === 0) return;
    setUnreadSnapshot(view.notifications.items.filter((item) => item.unread).map((item) => item.id));
    void (async () => {
      try {
        setView(await markNotificationsRead());
      } catch {
        // счётчик просто останется — ручка не критичная для просмотра
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog]);

  const dialogTitle =
    dialog === 'payer'
      ? 'Реквизиты покупателя'
      : dialog === 'notifications'
      ? 'Уведомления'
      : dialog === 'confirm'
        ? view.stageIndex === 4
          ? 'Оплатить счёт?'
          : 'Подтвердить предложение?'
        : dialog === 'invoice'
          ? `Счёт № ${view.invoice.number}`
          : '';

  const subscription = view.items.filter((item) => item.matched);

  return (
    <>
      <header className={compact && route.name === 'order' ? 'compact' : undefined}>
        <div className="wrap line">
          <a className="brand" href="#home" aria-label="Мои заявки — на главную">
            <Logo />
            Мои заявки
          </a>

          <div id="mini" hidden={!(compact && route.name === 'order')}>
            № {view.number} · {view.badge}
          </div>

          <div className="headActions">
            <button
              id="bell"
              aria-label={`Уведомления${unread ? `, непрочитанных: ${unread}` : ''}`}
              onClick={() => setDialog('notifications')}
            >
              <Icon name="bell" />
              {unread > 0 ? <span id="bellCount">{unread}</span> : null}
            </button>
          </div>
        </div>
      </header>

      <main className="wrap">
        <section id="home" hidden={route.name !== 'home'}>
          <h1 tabIndex={-1}>Мои заявки</h1>
          <a className="panel line" href="#request">
            <b>Заявка № {view.number}</b>
            <time dateTime={view.createdAtIso.slice(0, 10)}>{view.createdAtLabel}</time>
            <span id="homeState">{view.badge}</span>
            <Icon name="right" />
          </a>
        </section>

        <ProductPage view={view} index={route.item} onAgree={advance} />

        <div id="order" hidden={route.name !== 'order'}>
          <div className="intro">
            <div className="heading">
              <h1 tabIndex={-1} ref={headingRef}>
                Заявка <span className="copy">№ {view.number}</span>
              </h1>
              <span
                id="badge"
                role="status"
                className={view.badgeAttention ? 'attention' : undefined}
              >
                {view.badge}
              </span>
            </div>
            <div className="payerLine">
              <span className="copy">{view.payer.name}</span>
              <button className="payerLink" onClick={() => setDialog('payer')}>
                Реквизиты <span aria-hidden="true">↗</span>
              </button>
            </div>

            <div className="sub">
              {view.createdAtLabel} <span>Демо</span>
            </div>
          </div>

          <section className="panel delivery" aria-label="Ход заявки">
            <div className="line routeHead">
              <h2 id="progressTitle">{view.progressTitle}</h2>
              <button
                id="toggleLog"
                aria-controls="history"
                aria-expanded={logOpen}
                onClick={() => {
                  setPlaying(false);
                  setLogOpen((open) => !open);
                }}
              >
                История <Icon name="right" />
              </button>
            </div>
            <ol id="steps" ref={stepsRef}>
              {view.route.map((step) => (
                <Step key={step.id} step={step} />
              ))}
            </ol>
            <div id="mobileStage">
              <b>{view.mobileStage.title}</b>
              <time dateTime={view.mobileStage.iso}>{view.mobileStage.stamp}</time>
            </div>
            <ol id="history" hidden={!logOpen}>
              {view.history.map((entry) => (
                <li key={entry.id}>
                  <span>
                    <Icon name={entry.icon} />
                  </span>
                  <div>
                    <small>
                      {entry.when} · {entry.who}
                    </small>
                    <b>{entry.title}</b>
                    <p>{entry.message}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <div className="grid">
            <section className="panel goods" aria-labelledby="title">
              <div className="toolbar">
                <div className="line">
                  <h2 id="title">Товары</h2>
                  <b id="count">{view.countLabel}</b>
                </div>
                <label className="search">
                  <Icon name="search" />
                  <input
                    type="search"
                    id="search"
                    ref={searchRef}
                    value={term}
                    onChange={(event) => setTerm(event.target.value)}
                    onFocus={() => setPlaying(false)}
                    placeholder="Название или артикул"
                    aria-label="Поиск по названию или артикулу"
                  />
                </label>
              </div>

              {view.notice ? (
                <div id="notice" hidden={!view.notice.visible}>
                  <b>{view.notice.title}</b> {view.notice.text}{' '}
                  <button id="clarify" onClick={() => (window.location.hash = `item-${view.notice!.itemId}`)}>
                    Ответить
                  </button>
                </div>
              ) : (
                <div id="notice" hidden />
              )}

              <div id="rows">
                {groups.map((group) => (
                  <Shipment
                    key={group.batch ? `b${group.batch.index}` : 'pending'}
                    batch={group.batch}
                    items={group.items}
                    sum={sumOf(group.items)}
                  />
                ))}
              </div>

              <div id="empty" hidden={filtered.length > 0}>
                Ничего не найдено.{' '}
                <button
                  id="clear"
                  onClick={() => {
                    setTerm('');
                    searchRef.current?.focus();
                  }}
                >
                  Очистить поиск
                </button>
              </div>

              <div className="line bottom" aria-live="polite">
                <span id="matches">{matchesLabel}</span>
                <b id="subtotal">{subtotalLabel}</b>
              </div>
            </section>

            <button
              id="jump"
              className={jumpAway ? 'away' : undefined}
              onClick={() => {
                setPlaying(false);
                summaryRef.current?.focus({ preventScroll: true });
                summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              <span id="mobileTotal">{view.amountLabel}</span>
              <span>
                <Icon name="right" />
                {view.stageIndex ? 'Итог и счёт' : 'К итогу'}
              </span>
            </button>

            <aside>
              <section className="panel summary" tabIndex={-1} ref={summaryRef}>
                <div className="line">
                  <h2 id="label">{view.summaryLabel}</h2>
                  <b id="amount" className="copy">
                    {view.amountLabel}
                  </b>
                </div>

                <div id="schedule" hidden={qty === 0}>
                  {view.batches.map((batch) => (
                    <div key={batch.index}>
                      <span>
                        {batch.title}
                        <small>{batch.state}</small>
                      </span>
                      <b>
                        <time dateTime={batch.iso}>{batch.day}</time>
                      </b>
                    </div>
                  ))}
                </div>

                <p id="info">{view.info}</p>

                <button
                  id="action"
                  className="primary"
                  hidden={!view.action.visible}
                  onClick={() => setDialog('confirm')}
                >
                  {view.action.label}
                </button>

                <div id="doc" hidden={!view.invoice.available}>
                  <div className="line">
                    <span className="filetype">
                      <Icon name="document" />
                    </span>
                    <div>
                      <b>
                        Счёт <span className="copy">№ {view.invoice.number}</span>
                      </b>
                      <small id="kind">{view.invoice.fileLabel}</small>
                    </div>
                  </div>
                  <div className="actions">
                    <button id="open" onClick={() => setDialog('invoice')}>
                      <Icon name="eye" />
                      Открыть
                    </button>
                    <a
                      id="download"
                      href={view.invoice.path ? invoiceUrl(view.invoice.path, view.stage) : '#'}
                      download={view.invoice.downloadName}
                    >
                      <Icon name="download" />
                      Скачать PDF
                    </a>
                  </div>
                </div>

                {view.paymentBlockVisible ? (
                  <div id="payInfo">
                    <small>Как оплатить</small>
                    <p className="due">Оплатите до {view.payment.dueLabel}</p>
                    <div className="paySteps">
                      {view.payment.steps.map((step, index) => (
                        <p key={step}>
                          <b>{index + 1}</b>
                          <span>{step}</span>
                        </p>
                      ))}
                    </div>

                    <dl className="requisites">
                      <div>
                        <dt>Получатель</dt>
                        <dd>
                          <span>{view.payment.recipient.name}</span>
                          <CopyButton
                            compact
                            label="Копировать получателя"
                            text={view.payment.recipient.name}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>ИНН / КПП</dt>
                        <dd>
                          <span>
                            {view.payment.recipient.inn} / {view.payment.recipient.kpp}
                          </span>
                          <CopyButton
                            compact
                            label="Копировать ИНН и КПП"
                            text={`${view.payment.recipient.inn} / ${view.payment.recipient.kpp}`}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>Банк</dt>
                        <dd>
                          <span>{view.payment.recipient.bank}</span>
                          <CopyButton
                            compact
                            label="Копировать название банка"
                            text={view.payment.recipient.bank}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>БИК</dt>
                        <dd>
                          <span>{view.payment.recipient.bik}</span>
                          <CopyButton compact label="Копировать БИК" text={view.payment.recipient.bik} />
                        </dd>
                      </div>
                      <div>
                        <dt>Р/с</dt>
                        <dd>
                          <span>{view.payment.recipient.account}</span>
                          <CopyButton
                            compact
                            label="Копировать расчётный счёт"
                            text={view.payment.recipient.account}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>Сумма</dt>
                        <dd>
                          <span>{formatMoney(view.totalKopecks)}</span>
                          <CopyButton
                            compact
                            label="Копировать сумму"
                            text={String(view.totalKopecks / 100)}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>Назначение</dt>
                        <dd>
                          <span>{view.payment.purpose}</span>
                          <CopyButton
                            compact
                            label="Копировать назначение платежа"
                            text={view.payment.purpose}
                          />
                        </dd>
                      </div>
                    </dl>

                    <CopyButton
                      label="Скопировать реквизиты для оплаты"
                      text={[
                        `Получатель: ${view.payment.recipient.name}`,
                        `ИНН/КПП: ${view.payment.recipient.inn} / ${view.payment.recipient.kpp}`,
                        `Банк: ${view.payment.recipient.bank}`,
                        `БИК: ${view.payment.recipient.bik}`,
                        `Р/с: ${view.payment.recipient.account}`,
                        `Сумма: ${formatMoney(view.totalKopecks)}`,
                        `Назначение платежа: ${view.payment.purpose}`,
                      ].join('\n')}
                    />

                    <p className="payerLine">
                      Плательщик: {view.payer.name}, ИНН {view.payer.inn}
                    </p>

                    {view.payment.confirmed ? (
                      <p className="paidConfirmed" role="status">
                        Вы подтвердили оплату {view.payment.confirmedLabel} — ждём поступления,
                        сверяем платёж.
                      </p>
                    ) : (
                      <button id="paid" onClick={() => void confirmPaid()}>
                        Я оплатил счёт
                      </button>
                    )}

                    <p className="payNote">
                      Реквизиты учебные: документ не предназначен для реальных платежей.
                    </p>
                  </div>
                ) : null}
              </section>
            </aside>
          </div>
        </div>
      </main>

      <footer className="wrap">
        <strong>ООО «Учебный поставщик»</strong>
        <span>Учебные данные. Документы не предназначены для оплаты.</span>
      </footer>

      {route.name === 'order' ? (
        <div id="demo">
          {demoOpen ? (
            <div id="demoPanel">
              <h2>Демо-режим</h2>
              <p className="hint">
                Переключение этапов заявки — часть прототипа, покупателю этот блок не показывается.
              </p>
              <button
                id="play"
                aria-label={playLabel}
                aria-pressed={playing}
                onClick={() => void togglePlay()}
              >
                <span hidden={playing}>
                  <Icon name="play" />
                </span>
                <span hidden={!playing}>
                  <Icon name="pause" />
                </span>
                <span id="playLabel">{playLabel}</span>
              </button>
              {view.demo.scenarios.map((scenario) => (
                <button
                  key={scenario.index}
                  className="choice"
                  data-state={scenario.index}
                  onClick={() => void advance(scenario.index)}
                >
                  {scenario.title}
                  {scenario.index === view.stageIndex ? <Icon name="check" /> : null}
                </button>
              ))}
              <button id="demoReset" onClick={() => void resetDemo()}>
                Вернуть исходные данные
              </button>
            </div>
          ) : null}
          <button
            id="demoToggle"
            aria-expanded={demoOpen}
            aria-label="Демо-режим"
            title="Демо-режим"
            onClick={() => setDemoOpen((open) => !open)}
          >
            <Icon name={demoOpen ? 'close' : 'settings'} />
          </button>
        </div>
      ) : null}

      <dialog ref={dialogRef} aria-labelledby="dialogTitle" onClose={() => setDialog(null)}>
        <div className="line head">
          <h2 id="dialogTitle">{dialogTitle}</h2>
          <button id="close" aria-label="Закрыть" onClick={() => setDialog(null)}>
            <Icon name="close" />
          </button>
        </div>
        <div id="body">
          {dialog === 'confirm' && view.action.targetStage ? (
            <ConfirmDialog
              view={view}
              onCancel={() => setDialog(null)}
              onConfirm={() => void advanceTo(view.action.targetStage as Stage)}
            />
          ) : null}
          {dialog === 'invoice' ? (
            <InvoiceDialog
              view={view}
              items={subscription}
              onPrint={() => window.print()}
              downloadName={view.invoice.downloadName}
            />
          ) : null}
          {dialog === 'notifications' ? (
            <NotificationsDialog view={view} unreadIds={unreadSnapshot} />
          ) : null}
          {dialog === 'payer' ? <PayerDialog view={view} /> : null}
        </div>
      </dialog>

      {error ? (
        <p role="alert" style={{ padding: '0 0 16px', color: '#b42318' }}>
          {error}
        </p>
      ) : null}
    </>
  );
}

function Step({ step }: { step: RouteStepView }) {
  return (
    <li
      className={step.state}
      aria-current={step.state === 'present' ? 'step' : undefined}
      aria-label={step.ariaLabel}
    >
      <span>
        <Icon name={step.icon} />
        <Icon name="check" />
      </span>
      <b>{step.label}</b>
      <small>{step.stamp}</small>
    </li>
  );
}

function Shipment({
  batch,
  items,
  sum,
}: {
  batch: BatchView | null;
  items: ItemView[];
  sum: number;
}) {
  return (
    <section className="shipment">
      <div className="groupHead">
        {groupIcon(batch === null ? 'clock' : batch.state === 'Получено' ? 'check' : 'truck')}
        <h3>{batch ? <time dateTime={batch.iso}>{batch.dayLong}</time> : 'Дата уточняется'}</h3>
        <span>{batch ? batch.state : 'В подборе'}</span>
        <b>{batch && sum > 0 ? formatMoney(sum) : ''}</b>
      </div>
      {items.map((item) => (
        <ItemRow key={item.id} item={item} />
      ))}
    </section>
  );
}

function ItemRow({ item }: { item: ItemView }) {
  return (
    <article className="item">
      <div className="identity">
        <a href={`#item-${item.id}`} data-item={item.id}>
          <span className="art">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" draggable={false} src={item.image} />
          </span>
          <span>
            <strong>{item.name}</strong>
            <small>{item.smallLabel}</small>
            <code>{item.positionLabel}</code>
          </span>
        </a>
      </div>
      <dl className="metrics">
        <div>
          <dt>{item.shippingLabel}</dt>
          <dd>
            {item.shippingEta ? (
              <span className="eta">{item.shippingEta}</span>
            ) : item.deliveryIso ? (
              <time dateTime={item.deliveryIso}>{item.deliveryValue}</time>
            ) : (
              'Уточняется'
            )}
          </dd>
        </div>
        <div>
          <dt>Кол-во</dt>
          <dd>{item.quantityLabel}</dd>
        </div>
        <div>
          <dt>Цена</dt>
          <dd>{item.priceLabel}</dd>
        </div>
        <div>
          <dt>Сумма</dt>
          <dd>{item.totalLabel}</dd>
        </div>
      </dl>
    </article>
  );
}

function ProductPage({
  view,
  index,
  onAgree,
}: {
  view: OrderView;
  index: number | null;
  onAgree: (stage: number) => Promise<void>;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepsRef = useRef<HTMLOListElement>(null);
  const item = index === null ? null : view.items[index];

  useEffect(() => {
    if (item) headingRef.current?.focus({ preventScroll: true });
  }, [item]);

  if (!item) return <section id="product" hidden />;

  const { page } = item;
  const previous = index !== null && index > 0 ? view.items[index - 1] : null;
  const next = index !== null && index < view.items.length - 1 ? view.items[index + 1] : null;

  return (
    <section id="product">
      <nav>
        <a href="#request">
          <Icon name="back" />
          К заявке № {view.number}
        </a>
      </nav>
      <article className="panel productpage">
        <figure>
          <span className="art">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" draggable={false} src={item.image} />
          </span>
          <figcaption>Иллюстрация · не в масштабе</figcaption>
        </figure>
        <div>
          <small>
            Позиция {item.id} из {view.items.length}
          </small>
          <h1 tabIndex={-1} className="copy" ref={headingRef}>
            {page.heading}
          </h1>
          {page.skuLabel ? <code>{page.skuLabel}</code> : null}
          <dl>
            <dt>Исходный запрос</dt>
            <dd>{item.request}</dd>
            <dt>Количество</dt>
            <dd>{item.quantityLabel}</dd>
            {page.statusLabel ? (
              <>
                <dt>Статус</dt>
                <dd>{page.statusLabel}</dd>
              </>
            ) : (
              <>
                <dt>Цена за единицу</dt>
                <dd>{page.priceLabel}</dd>
                <dt>Стоимость</dt>
                <dd>
                  <b>{page.totalLabel}</b>
                </dd>
                <dt>{page.shippingLabel}</dt>
                <dd>{page.shippingValue}</dd>
                <dt>{page.deliveryLabel}</dt>
                <dd>{page.deliveryValue}</dd>
              </>
            )}
          </dl>
          {page.note ? <p>{page.note}</p> : null}
          {page.action ? (
            <button
              id="agree"
              className="primary"
              onClick={() => void onAgree(view.stageIndex === 2 ? 3 : 3)}
            >
              {page.action.label}
            </button>
          ) : null}
          <div className="neighbors">
            {previous ? (
              <a href={`#item-${previous.id}`}>
                <Icon name="back" />
                Предыдущая
              </a>
            ) : null}
            {next ? (
              <a href={`#item-${next.id}`}>
                Следующая
                <Icon name="right" />
              </a>
            ) : null}
          </div>
        </div>
      </article>
    </section>
  );
}

function ConfirmDialog({
  view,
  onCancel,
  onConfirm,
}: {
  view: OrderView;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const paying = view.stageIndex === 4;

  if (paying) {
    return (
      <>
        <p>
          Счёт № {view.invoice.number} на {formatMoney(view.totalKopecks)}. Оплата откроет сборку и
          отгрузку: первая поставка {view.batches[0]?.day}, вторая — {view.batches[1]?.dayLong}.
        </p>
        <p>
          Это прототип: деньги не списываются, оплата только переводит заявку на этап «Заказ
          собирают».
        </p>
        <div className="actions">
          <button id="cancel" onClick={onCancel}>
            Отмена
          </button>
          <button id="yes" className="primary" onClick={onConfirm}>
            Оплатить
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <p>
        Все 10 позиций на {formatMoney(view.totalKopecks)}. При оплате 25 декабря ожидаем первую
        поставку {view.batches[0]?.day}, вторую — {view.batches[1]?.dayLong}.
      </p>
      <p>После подтверждения появится окончательный учебный счёт. Деньги не списываются.</p>
      <div className="actions">
        <button id="cancel" onClick={onCancel}>
          Отмена
        </button>
        <button id="yes" className="primary" onClick={onConfirm}>
          Подтвердить
        </button>
      </div>
    </>
  );
}

function InvoiceDialog({
  view,
  items,
  onPrint,
  downloadName,
}: {
  view: OrderView;
  items: ItemView[];
  onPrint: () => void;
  downloadName: string;
}) {
  const total = items.reduce((sum, item) => sum + (item.lineTotalKopecks ?? 0), 0);
  return (
    <>
      <small>
        {view.invoice.fileLabel.replace(' · PDF', '')} · {view.createdAtLabel} · Не оплачивать
      </small>
      <p>
        ООО Учебный поставщик
        <br />
        для {view.payer.name}
      </p>
      {items.map((item) => (
        <div className="bill line" key={item.id}>
          <span>
            {item.name}
            <small>
              {item.quantityLabel} × {item.priceLabel}
            </small>
          </span>
          <b>{item.totalLabel}</b>
        </div>
      ))}
      <h3>Итого {formatMoney(total)}</h3>
      <div className="actions">
        <button id="print" onClick={onPrint}>
          <Icon name="print" />
          Печать
        </button>
        <a
          href={view.invoice.path ? invoiceUrl(view.invoice.path, view.stage) : '#'}
          download={downloadName}
        >
          <Icon name="download" />
          Скачать PDF
        </a>
      </div>
    </>
  );
}

/**
 * Кнопка «Копировать» с подтверждением. Одна на все места, где показываются
 * реквизиты: диалог плательщика и блок оплаты.
 */
function CopyButton({
  text,
  label,
  compact = false,
}: {
  text: string;
  label?: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      },
      () => undefined,
    );
  };

  if (compact) {
    return (
      <button
        type="button"
        className="copyBtn copyIcon"
        onClick={copy}
        aria-label={label ?? 'Копировать'}
        title={copied ? 'Скопировано' : (label ?? 'Копировать')}
      >
        <Icon name={copied ? 'check' : 'copy'} />
      </button>
    );
  }

  return (
    <button type="button" className="copyBtn" onClick={copy}>
      {copied ? 'Скопировано' : (label ?? 'Копировать')}
    </button>
  );
}

function PayerDialog({ view }: { view: OrderView }) {
  const rows: Array<{ key: string; label: string; value: string }> = [
    { key: 'name', label: 'Наименование', value: view.payer.name },
    { key: 'inn', label: 'ИНН', value: view.payer.inn },
    { key: 'kpp', label: 'КПП', value: view.payer.kpp },
    { key: 'address', label: 'Адрес', value: view.payer.address },
    { key: 'email', label: 'Email', value: view.payer.email },
  ];

  const all = rows.map((row) => `${row.label}: ${row.value}`).join('\n');

  return (
    <>
      <dl className="copyFields">
        {rows.map((row) => (
          <div key={row.key}>
            <dt>{row.label}</dt>
            <dd>
              <span>{row.value}</span>
              <CopyButton text={row.value} />
            </dd>
          </div>
        ))}
      </dl>

      <div className="actions">
        <span id="copyAll">
          <CopyButton text={all} label="Скопировать все реквизиты" />
        </span>
      </div>

      <p className="payNote">Учебные реквизиты — вымышленные, не для реальных платежей.</p>
    </>
  );
}

function NotificationsDialog({
  view,
  unreadIds,
}: {
  view: OrderView;
  unreadIds: string[];
}) {
  const items = view.notifications.items;
  if (items.length === 0) {
    return <p>Пока нет уведомлений по заявке.</p>;
  }

  return (
    <ol>
      {items.map((item) => (
        <li key={item.id} className={unreadIds.includes(item.id) ? 'unread' : undefined}>
          <span>
            <Icon name={item.icon} />
          </span>
          <div>
            <small>
              {item.when} · {item.who}
            </small>
            <b>{item.title}</b>
            <p>{item.message}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

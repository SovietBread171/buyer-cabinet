'use client';

import type { DemoPreset } from '@buyer-cabinet/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { applyDemoPreset } from '@/lib/client-api';
import { CheckIcon, SlidersIcon } from './icons';

interface DemoSwitcherProps {
  presets: readonly DemoPreset[];
  currentKey: string | null;
}

/**
 * Панель демонстрации состояний. Это часть прототипа, а не продукта:
 * покупателю такой переключатель не показывается.
 */
export function DemoSwitcher({ presets, currentKey }: DemoSwitcherProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function select(key: string) {
    setBusyKey(key);
    setError(null);
    try {
      await applyDemoPreset(key);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось переключить состояние');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink-soft transition-colors hover:border-brand hover:text-brand"
      >
        <SlidersIcon />
        Демо-состояния
      </button>

      {open ? (
        <div className="card absolute right-0 z-30 mt-2 w-[min(340px,calc(100vw-2rem))] p-2 shadow-[0_12px_32px_rgba(16,24,40,0.14)]">
          <p className="px-2 pt-1.5 pb-2 text-[12px] leading-snug text-muted">
            Переключатель для проверяющего: переводит заявку в разные состояния обработки и оплаты.
          </p>
          <ul className="max-h-[60vh] overflow-y-auto">
            {presets.map((preset) => {
              const current = preset.key === currentKey;
              return (
                <li key={preset.key}>
                  <button
                    type="button"
                    onClick={() => select(preset.key)}
                    disabled={busyKey !== null}
                    className={`flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors ${
                      current ? 'bg-brand-soft' : 'hover:bg-[#f7f8fa]'
                    } disabled:cursor-progress`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        current ? 'border-brand bg-brand text-white' : 'border-line-strong'
                      }`}
                    >
                      {current ? <CheckIcon width={11} height={11} /> : null}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-[13px] font-medium ${current ? 'text-brand' : 'text-ink'}`}
                      >
                        {preset.title}
                        {busyKey === preset.key ? ' · применяем…' : ''}
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-snug text-muted">
                        {preset.hint}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 border-t border-line px-2 pt-2 pb-1 text-[11px] leading-snug text-faint">
            В состояниях, где подобраны все 10 позиций, цена 10-й позиции условная: в учебных данных
            её нет, поэтому итог отличается от 131 786 ₽.
          </p>
          {error ? (
            <p role="alert" className="px-2 pt-1 text-[12px] text-warn">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { applyDemoPreset } from '@/lib/client-api';

interface DemoActionButtonProps {
  preset: string;
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'quiet';
  className?: string;
  title?: string;
}

const VARIANT: Record<string, string> = {
  primary:
    'bg-brand text-white hover:bg-[#0f3f49] disabled:bg-brand/60 focus-visible:outline-brand',
  secondary:
    'border border-line-strong bg-surface text-ink hover:border-brand hover:text-brand disabled:text-faint',
  quiet: 'text-brand hover:underline disabled:text-faint',
};

/**
 * Кнопка демо-действия покупателя: переводит заявку в следующее состояние
 * через API. В продукте на этом месте были бы реальные действия
 * (подтверждение предложения, оплата) — здесь они нужны, чтобы показать
 * переходы между статусами.
 */
export function DemoActionButton({
  preset,
  children,
  variant = 'primary',
  className = '',
  title,
}: DemoActionButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setBusy(true);
    setError(null);
    try {
      await applyDemoPreset(preset);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось выполнить действие');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        title={title}
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-colors disabled:cursor-progress ${VARIANT[variant]} ${className}`}
      >
        {busy ? 'Применяем…' : children}
      </button>
      {error ? (
        <span role="alert" className="text-[12px] text-warn">
          {error}
        </span>
      ) : null}
    </span>
  );
}

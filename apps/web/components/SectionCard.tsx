import type { ReactNode } from 'react';

interface SectionCardProps {
  title?: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  /** Класс для внутреннего контейнера: у таблиц он без отступов. */
  bodyClassName?: string;
  className?: string;
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  bodyClassName = 'px-5 py-4',
  className = '',
}: SectionCardProps) {
  return (
    <section
      className={`card shadow-[0_1px_2px_rgba(16,24,40,0.04)] ${className}`}
    >
      {title ? (
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[15px] leading-tight font-semibold text-ink">{title}</h2>
            {subtitle ? <p className="mt-1 text-[13px] text-muted">{subtitle}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </header>
      ) : null}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

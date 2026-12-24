import type { OrderView, PipelineStepView } from '@buyer-cabinet/shared';
import { SectionCard } from './SectionCard';
import { AlertIcon, CheckIcon } from './icons';

const STATE_LABEL: Record<PipelineStepView['state'], string> = {
  done: 'пройдено',
  current: 'сейчас',
  todo: 'впереди',
};

function StepDot({ step, index }: { step: PipelineStepView; index: number }) {
  if (step.state === 'done') {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-white">
        <CheckIcon width={15} height={15} />
      </span>
    );
  }
  if (step.state === 'current') {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-brand bg-brand-soft text-[12px] font-semibold text-brand">
        {index + 1}
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-[12px] font-medium text-faint">
      {index + 1}
    </span>
  );
}

/** Ход обработки заявки: что пройдено, что сейчас, что дальше. */
export function PipelineCard({ view }: { view: OrderView }) {
  const { steps, branch, canceled, title, description } = view.processing;

  return (
    <SectionCard title="Обработка заявки" subtitle={view.processing.progressLabel}>
      {/* Горизонтальная шкала — от планшета и шире */}
      <div className="hidden md:block">
        <ol className="flex items-start">
          {steps.map((step, index) => (
            <li key={step.id} className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center">
                <StepDot step={step} index={index} />
                {index < steps.length - 1 ? (
                  <span
                    className={`h-[2px] flex-1 ${step.state === 'done' ? 'bg-brand' : 'bg-line'}`}
                  />
                ) : null}
              </div>
              <p
                className={`mt-2.5 pr-3 text-[12.5px] leading-snug text-balance ${
                  step.state === 'current'
                    ? 'font-semibold text-ink'
                    : step.state === 'done'
                      ? 'text-ink-soft'
                      : 'text-faint'
                }`}
              >
                {step.title}
              </p>
            </li>
          ))}
        </ol>
      </div>

      {/* Вертикальный список — на телефоне */}
      <ol className="md:hidden">
        {steps.map((step, index) => (
          <li key={step.id} className="relative flex gap-3 pb-4 last:pb-0">
            {index < steps.length - 1 ? (
              <span
                aria-hidden
                className={`absolute top-8 bottom-0 left-[13px] w-[2px] ${
                  step.state === 'done' ? 'bg-brand' : 'bg-line'
                }`}
              />
            ) : null}
            <StepDot step={step} index={index} />
            <div className="min-w-0 pt-0.5">
              <p
                className={`text-[13.5px] leading-tight ${
                  step.state === 'current'
                    ? 'font-semibold text-ink'
                    : step.state === 'done'
                      ? 'text-ink-soft'
                      : 'text-faint'
                }`}
              >
                {step.title}
              </p>
              <p className="mt-0.5 text-[12px] text-faint">{STATE_LABEL[step.state]}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-4 border-t border-line pt-3.5">
        <p className="text-[13.5px] leading-snug text-ink-soft">
          <span className="font-medium text-ink">{title}.</span> {description}
        </p>
        {canceled ? (
          <p className="mt-2 text-[13px] text-muted">Обработка остановлена.</p>
        ) : null}
      </div>

      {branch ? (
        <div className="mt-3.5 flex items-start gap-2.5 rounded-[10px] border border-warn/20 bg-warn-soft px-3.5 py-3">
          <AlertIcon width={16} height={16} className="mt-0.5 shrink-0 text-warn" />
          <div>
            <p className="text-[13.5px] font-semibold text-ink">{branch.title}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-ink-soft">{branch.description}</p>
          </div>
        </div>
      ) : null}
    </SectionCard>
  );
}

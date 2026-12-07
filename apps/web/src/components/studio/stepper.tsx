import { Icon } from "@/components/ui/icon";

export type StepStatus = "complete" | "active" | "pending";

export interface StepperStep {
  label: string;
  status: StepStatus;
}

function overline(index: number, status: StepStatus) {
  return status === "active" ? `Step ${index + 1} · In progress` : `Step ${index + 1}`;
}

const STATUS_TEXT: Record<StepStatus, string> = {
  complete: "done",
  active: "in progress",
  pending: "not started",
};

/**
 * Stepper (Figma 7:180). Desktop: circles joined by connectors, as in screen
 * 06. Mobile: segmented bar with short labels, as in wireframe 4.
 * Vermilion marks only the active step.
 */
export function Stepper({ steps, className = "" }: { steps: StepperStep[]; className?: string }) {
  return (
    <nav aria-label="Progress" className={className}>
      {/* Mobile (< md) */}
      <ol className="grid gap-2 md:hidden" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((step, i) => (
          <li key={i} className="flex min-w-0 flex-col gap-1.5" aria-current={step.status === "active" ? "step" : undefined}>
            <span
              className={`h-1 rounded-[2px] ${
                step.status === "complete" ? "bg-ink" : step.status === "active" ? "bg-vermilion" : "bg-hairline"
              }`}
              aria-hidden
            />
            <span className="flex min-w-0 items-center gap-1">
              <span
                className={`flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-bold ${
                  step.status === "complete"
                    ? "bg-ink text-on-ink"
                    : step.status === "active"
                      ? "bg-vermilion text-on-ink"
                      : "border border-strong text-secondary"
                }`}
                aria-hidden
              >
                {step.status === "complete" ? <Icon name="check" size={10} /> : i + 1}
              </span>
              <span className={`truncate text-label-s ${step.status === "pending" ? "text-secondary" : "text-ink"}`}>
                {step.label}
              </span>
              <span className="sr-only">, {STATUS_TEXT[step.status]}</span>
            </span>
          </li>
        ))}
      </ol>

      {/* Desktop (≥ md) */}
      <ol className="hidden items-center gap-5 rounded-lg border border-hairline bg-canvas px-7 py-[18px] md:flex">
        {steps.map((step, i) => (
          <li key={i} className={`flex items-center gap-5 ${i < steps.length - 1 ? "flex-1" : ""}`}>
            <span className="flex shrink-0 items-center gap-3" aria-current={step.status === "active" ? "step" : undefined}>
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-[13px] font-bold ${
                  step.status === "complete"
                    ? "bg-ink text-on-ink"
                    : step.status === "active"
                      ? "bg-vermilion text-on-ink"
                      : "border border-strong bg-canvas text-secondary"
                }`}
                aria-hidden
              >
                {step.status === "complete" ? <Icon name="check" size={16} /> : i + 1}
              </span>
              <span className="flex flex-col whitespace-nowrap">
                <span className={`text-mono-xs ${step.status === "active" ? "text-vermilion" : "text-secondary"}`}>
                  {overline(i, step.status)}
                </span>
                <span className={`text-label-m ${step.status === "pending" ? "text-secondary" : "text-ink"}`}>
                  {step.label}
                </span>
                <span className="sr-only">, {STATUS_TEXT[step.status]}</span>
              </span>
            </span>
            {i < steps.length - 1 && <span className="h-[1.5px] min-w-4 flex-1 bg-strong" aria-hidden />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

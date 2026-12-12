import { PRECHECK_STEPS } from "@/components/rack-centre/precheckin/types";
import { RackIcon } from "@/components/rack-centre/shell/icon";

export function PreCheckInStepper({
  step,
  submitted,
}: {
  step: number;
  submitted: boolean;
}) {
  return (
    <div className="portal-stepper" aria-label="Registration progress">
      {PRECHECK_STEPS.map((item, index) => {
        const done = submitted || index < step;
        const active = !submitted && index === step;
        return (
          <div className={`${done ? "done" : ""} ${active ? "active" : ""}`.trim()} key={item.id}>
            <span>{done ? <RackIcon name="check" size={13} /> : index + 1}</span>
            <small>{item.title}</small>
          </div>
        );
      })}
    </div>
  );
}

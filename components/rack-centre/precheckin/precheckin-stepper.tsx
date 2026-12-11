import { PRECHECK_STEPS } from "@/components/rack-centre/precheckin/types";

export function PreCheckInStepper({
  step,
  submitted,
}: {
  step: number;
  submitted: boolean;
}) {
  return (
    <aside className="panel content-card">
      <h2>Your progress</h2>
      <p>Saved for this invitation, including on another device.</p>
      <div className="step-list">
        {PRECHECK_STEPS.map((item, index) => (
          <div className={`step ${index === step || (submitted && index === 4) ? "active" : ""}`} key={item.id}>
            <span>{index + 1}</span>
            {item.title}
          </div>
        ))}
      </div>
    </aside>
  );
}

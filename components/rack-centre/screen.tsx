import type { ReactNode } from "react";

export function RackCentreScreen({
  section,
  title,
  description,
  actions,
  children,
}: {
  /** Kept so existing screens can still name their section. The title is the page identity. */
  section?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="rc-screen">
      <div className="page-head">
        <div>
          {section ? <div className="eyebrow">{section}</div> : null}
          <h1>{title}</h1>
          {description ? <p className="page-desc">{description}</p> : null}
        </div>
        {actions ? <div className="heading-actions">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

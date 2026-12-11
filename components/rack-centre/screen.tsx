import type { ReactNode } from "react";

export function RackCentreScreen({
  section,
  title,
  description,
  actions,
  children,
}: {
  section: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="rc-screen">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" />
            Visitor management
            <span className="eyebrow-separator">/</span>
            {section}
          </div>
          <h1>{title}</h1>
          {description ? <p>{description}</p> : null}
        </div>
        {actions ? <div className="heading-actions">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

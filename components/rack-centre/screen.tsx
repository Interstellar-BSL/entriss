import type { ReactNode } from "react";

export function RackCentreScreen({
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
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          {description ? <p>{description}</p> : null}
        </div>
        {actions ? <div className="heading-actions">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

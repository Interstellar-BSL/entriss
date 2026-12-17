"use client";

import { useState, type ReactNode } from "react";

export function IntegrationTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: Array<{ id: string; label: string; panel: ReactNode }>;
}) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");

  return (
    <div>
      <div className="tabs" role="tablist" aria-label={label}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${label}-${tab.id}-tab`}
            className={active === tab.id ? "active" : ""}
            aria-selected={active === tab.id}
            aria-controls={`${label}-${tab.id}-panel`}
            tabIndex={active === tab.id ? 0 : -1}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className="integration-tab-panel"
          role="tabpanel"
          id={`${label}-${tab.id}-panel`}
          aria-labelledby={`${label}-${tab.id}-tab`}
          hidden={active !== tab.id}
        >
          {tab.panel}
        </div>
      ))}
    </div>
  );
}

"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import {
  INTEGRATION_ROUTES,
  readinessTone,
  type IntegrationCardModel,
  type IntegrationKey,
  type IntegrationsBoardModel,
} from "@/lib/rack-centre/integrations-board-model";

function StatusBadge({
  readiness,
  children,
}: {
  readiness: IntegrationCardModel["readiness"];
  children: ReactNode;
}) {
  const tone = readinessTone(readiness);
  return (
    <span className={tone ? `status ${tone}` : "status"}>
      <i />
      {children}
    </span>
  );
}

function formatCount(value: number) {
  return value.toLocaleString("en-GB");
}

export function IntegrationsBoard({ board }: { board: IntegrationsBoardModel }) {
  const router = useRouter();
  const [menu, setMenu] = useState<IntegrationKey | null>(null);

  useEffect(() => {
    if (!menu) {
      return;
    }
    function close() {
      setMenu(null);
    }
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menu]);

  function openCard(key: IntegrationKey) {
    setMenu(null);
    router.push(INTEGRATION_ROUTES[key]);
  }

  return (
    <div className="integrations-page">
      <div className={`notice integration-banner tone-${board.banner.readiness}`}>
        <RackIcon name="plug" />
        <div>
          <strong>{board.banner.title}</strong>
          <p>{board.banner.body}</p>
        </div>
        <StatusBadge readiness={board.banner.readiness}>{board.banner.badge}</StatusBadge>
      </div>

      <div className="integration-grid">
        {board.cards.map((card) => (
          <article
            key={card.key}
            className="integration-card"
            onClick={() => openCard(card.key)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.target === event.currentTarget) {
                openCard(card.key);
              }
            }}
            tabIndex={0}
          >
            <div className="integration-top">
              <span className="integration-logo">{card.initials}</span>
              <div>
                <h3>{card.name}</h3>
                <StatusBadge readiness={card.readiness}>{card.badge}</StatusBadge>
              </div>
              <div className="integration-menu">
                <button
                  type="button"
                  className="more"
                  aria-label={`Actions for ${card.name}`}
                  aria-expanded={menu === card.key}
                  onClick={(event) => {
                    event.stopPropagation();
                    setMenu((current) => (current === card.key ? null : card.key));
                  }}
                >
                  •••
                </button>
                {menu === card.key ? (
                  <div className="integration-menu-pop" role="menu">
                    {card.menu.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={(event) => {
                          event.stopPropagation();
                          setMenu(null);
                          if (item.id === "refresh") {
                            router.refresh();
                            return;
                          }
                          openCard(card.key);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="last-activity">
              <span>Last activity</span>
              <strong>{card.lastActivity}</strong>
            </div>
            <div className="integration-stats">
              <div>
                <strong>{formatCount(card.successful)}</strong>
                <span>Successful</span>
              </div>
              <div>
                <strong>{formatCount(card.failed)}</strong>
                <span>Failed</span>
              </div>
              <div>
                <strong>{formatCount(card.pending)}</strong>
                <span>Pending</span>
              </div>
            </div>
            {card.footnote ? <div className="simulated-note">{card.footnote}</div> : null}
          </article>
        ))}
      </div>
    </div>
  );
}

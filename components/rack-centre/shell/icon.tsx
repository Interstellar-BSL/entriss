const paths: Record<string, string> = {
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  file: "M7 3h7l4 4v14H7zM14 3v5h5M10 12h5M10 16h5",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  calendar: "M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2ZM8 2v4M16 2v4M3 9h18",
  reception: "M4 20h16M6 17h12M8 17v-3a4 4 0 0 1 8 0v3M12 3v3M7 7l2 2M17 7l-2 2",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM9 12l2 2 4-5",
  logout: "M10 17l5-5-5-5M15 12H3M15 3h5v18h-5",
  chart: "M4 19V9M10 19V5M16 19v-7M22 19H2",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  plug: "M8 12h8M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4",
  settings:
    "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z",
  search: "M21 21l-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  plus: "M12 5v14M5 12h14",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  chevron: "m9 18 6-6-6-6",
  arrow: "M5 12h14M14 7l5 5-5 5",
  check: "m5 12 4 4L19 6",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  alert: "M12 3 2.5 20h19L12 3M12 9v5M12 17h.01",
  "alert-circle": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M12 8v5M12 16h.01",
  minus: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M8 12h8",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM15 14h2v2h-2zM19 14h2v4h-2zM14 19h4v2h-4zM20 20h1v1h-1z",
  fingerprint:
    "M12 11a2 2 0 0 1 2 2c0 3-.5 6-2 8M8 20c1-2 1-4 1-7a3 3 0 0 1 6 0c0 4-.7 7-1.5 9M5.5 18c.4-1.4.5-3 .5-5a6 6 0 0 1 12 0c0 2-.2 4-.6 5.7M4 8a9 9 0 0 1 16 0",
  device: "M7 2h10v20H7zM10 18h4",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  help: "M9.1 9a3 3 0 1 1 4.8 2.4c-1.5 1-1.9 1.6-1.9 3.1M12 19h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  refresh: "M21 12a9 9 0 0 1-9 9 9 9 0 0 1-6.7-3L3 16M3 21v-5h5M3 12a9 9 0 0 1 9-9 9 9 0 0 1 6.7 3L21 8M21 3v5h-5",
  filter: "M4 5h16M7 12h10M10 19h4",
  building: "M4 21V3h12v18M8 7h4M8 11h4M8 15h4M16 9h4v12M2 21h20",
};

export function RackIcon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.grid} />
    </svg>
  );
}

export function RackLogo({ inverse = false }: { inverse?: boolean }) {
  return (
    <div className="logo">
      <div className={`logo-mark ${inverse ? "inverse" : ""}`}>
        <span />
        <span />
        <span />
      </div>
      <div>
        <strong className={inverse ? "on-navy" : ""}>RACK CENTRE</strong>
        <small className={inverse ? "on-navy-muted" : ""}>VISITOR OPERATIONS</small>
      </div>
    </div>
  );
}

export const RACK_NAV_ICONS: Record<string, string> = {
  "Command Centre": "grid",
  "Access Requests": "file",
  "Batch Registration": "plus",
  Visitors: "users",
  Visits: "calendar",
  "Self Check-In": "qr",
  Reception: "reception",
  "HSE Management": "shield",
  "Check-Out": "logout",
  "Reports & Analytics": "chart",
  "Audit Logs": "history",
  Integrations: "plug",
  Settings: "settings",
};

import { useMemo, useState } from "react";

type Experience = "staff" | "visitor" | "kiosk";
type Tone = "success" | "warning" | "danger" | "info" | "neutral";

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
  settings: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z",
  search: "M21 21l-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  plus: "M12 5v14M5 12h14",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  chevron: "m9 18 6-6-6-6",
  arrow: "M5 12h14M14 7l5 5-5 5",
  check: "m5 12 4 4L19 6",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM15 14h2v2h-2zM19 14h2v4h-2zM14 19h4v2h-4zM20 20h1v1h-1z",
  fingerprint: "M12 11a2 2 0 0 1 2 2c0 3-.5 6-2 8M8 20c1-2 1-4 1-7a3 3 0 0 1 6 0c0 4-.7 7-1.5 9M5.5 18c.4-1.4.5-3 .5-5a6 6 0 0 1 12 0c0 2-.2 4-.6 5.7M4 8a9 9 0 0 1 16 0",
  device: "M7 2h10v20H7zM10 18h4",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  help: "M9.1 9a3 3 0 1 1 4.8 2.4c-1.5 1-1.9 1.6-1.9 3.1M12 19h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  filter: "M4 5h16M7 12h10M10 19h4",
  building: "M4 21V3h12v18M8 7h4M8 11h4M8 15h4M16 9h4v12M2 21h20",
};

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.grid} /></svg>;
}

function Logo({ inverse = false }: { inverse?: boolean }) {
  return <div className="logo"><div className={`logo-mark ${inverse ? "inverse" : ""}`}><span /><span /><span /></div><div><strong className={inverse ? "text-white" : ""}>RACK CENTRE</strong><small className={inverse ? "text-blue-200" : ""}>VISITOR OPERATIONS</small></div></div>;
}

function Status({ children, tone = "neutral" }: { children: React.ReactNode; tone?: Tone }) {
  return <span className={`status ${tone}`}><i />{children}</span>;
}

function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const initials = name.split(" ").map((n) => n[0]).slice(0, 2).join("");
  return <span className={`avatar ${size}`}>{initials}</span>;
}

const staffNav = [
  { group: "OVERVIEW", items: [["Command Centre", "grid"]] },
  { group: "VISITOR OPERATIONS", items: [["Access Requests", "file"], ["Batch Registration", "plus"], ["Visitors", "users"], ["Visits", "calendar"]] },
  { group: "ONSITE OPERATIONS", items: [["Self Check-In", "qr"], ["Reception", "reception"], ["HSE Management", "shield"], ["Check-Out", "logout"]] },
  { group: "INSIGHTS", items: [["Reports & Analytics", "chart"], ["Audit Logs", "history"], ["Integrations", "plug"]] },
  { group: "ADMINISTRATION", items: [["Settings", "settings"]] },
];

const visitors = [
  { name: "Amara Okafor", company: "Vertex Energy", identity: "Verified", hse: "Valid", last: "Today, 09:42", visits: 8 },
  { name: "Tunde Balogun", company: "Nimbus Networks", identity: "Verified", hse: "Valid", last: "18 Jun 2025", visits: 4 },
  { name: "Nneka Eze", company: "Atlas Systems", identity: "Manual review", hse: "Pending", last: "First visit", visits: 0 },
  { name: "David Cole", company: "CloudBridge Africa", identity: "Verified", hse: "Expires soon", last: "02 May 2025", visits: 12 },
];

const requests = [
  { ref: "RC-2506-1842", company: "Vertex Energy", location: "Lagos — LGS1", window: "24 Jun · 09:00–16:00", count: "3 / 4", status: "Active" },
  { ref: "RC-2506-1839", company: "Nimbus Networks", location: "Lagos — LGS2", window: "24 Jun · 11:30–15:00", count: "2 / 2", status: "Active" },
  { ref: "RC-2506-1821", company: "Atlas Systems", location: "Lagos — LGS1", window: "25 Jun · 08:00–17:00", count: "6 / 6", status: "Upcoming" },
  { ref: "RC-2506-1794", company: "CloudBridge Africa", location: "Lagos — LGS1", window: "26 Jun · 10:00–14:00", count: "1 / 1", status: "Upcoming" },
];

function PageHeader({ title, eyebrow, action, onAction }: { title: string; eyebrow?: string; action?: string; onAction?: () => void }) {
  return <div className="page-head"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1></div>{action && <button className="btn primary" onClick={onAction}><Icon name="plus" />{action}</button>}</div>;
}

function Metric({ label, value, detail, tone = "blue" }: { label: string; value: string; detail: string; tone?: string }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}><Icon name={tone === "green" ? "users" : tone === "amber" ? "history" : tone === "red" ? "logout" : "file"} /></div><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div></div>;
}

function Toolbar({ placeholder = "Search by name, company or reference" }: { placeholder?: string }) {
  return <div className="toolbar"><label className="search"><Icon name="search" /><input placeholder={placeholder} /></label><button className="btn"><Icon name="filter" />Filters</button><button className="icon-btn"><Icon name="download" /></button></div>;
}

function ActivityChart() {
  return <div className="chart-wrap">
    <div className="chart-legend"><span><i className="blue" />Access Requests</span><span><i className="teal" />Check-Ins</span><span><i className="grey" />Check-Outs</span></div>
    <svg viewBox="0 0 760 240" className="chart" role="img" aria-label="Visitor activity trend for the last seven days">
      <defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1565d8" stopOpacity=".18" /><stop offset="1" stopColor="#1565d8" stopOpacity="0" /></linearGradient></defs>
      {[40, 90, 140, 190].map((y) => <line key={y} x1="32" y1={y} x2="742" y2={y} stroke="#e8edf4" strokeWidth="1" />)}
      <path d="M35 178 C95 150,120 165,155 130 S245 105,275 118 S360 152,395 102 S475 78,515 90 S610 122,635 70 S700 45,740 60 L740 220 L35 220Z" fill="url(#area)" />
      <path d="M35 178 C95 150,120 165,155 130 S245 105,275 118 S360 152,395 102 S475 78,515 90 S610 122,635 70 S700 45,740 60" fill="none" stroke="#1565d8" strokeWidth="3" />
      <path d="M35 195 C100 190,110 148,155 160 S240 175,275 138 S355 120,395 135 S475 112,515 108 S600 145,635 118 S700 94,740 105" fill="none" stroke="#0d9488" strokeWidth="2.5" />
      <path d="M35 205 C95 200,120 178,155 180 S235 158,275 168 S355 142,395 156 S480 130,515 142 S600 150,635 136 S705 120,740 128" fill="none" stroke="#8391a7" strokeWidth="2" strokeDasharray="6 5" />
    </svg>
    <div className="chart-labels">{["18 Jun", "19 Jun", "20 Jun", "21 Jun", "22 Jun", "23 Jun", "24 Jun"].map((d) => <span key={d}>{d}</span>)}</div>
  </div>;
}

function CommandCentre({ navigate }: { navigate: (s: string) => void }) {
  return <><PageHeader eyebrow="Tuesday, 24 June 2025" title="Command Centre" /><div className="metrics-grid">
    <Metric label="Active Requests" value="24" detail="6 require attention" />
    <Metric label="Visitors Onsite" value="37" detail="Across 2 locations" tone="green" />
    <Metric label="Pending Pre-Check-In" value="12" detail="4 arriving today" tone="amber" />
    <Metric label="Pending Check-Out" value="5" detail="Past access window" tone="red" />
  </div>
    <section className="panel chart-panel"><div className="panel-head"><div><h2>Visitor Activity Trend</h2><p>Request and site activity across all locations</p></div><button className="select-btn">Last 7 days <Icon name="chevron" size={14} /></button></div><ActivityChart /></section>
    <div className="two-col">
      <section className="panel"><div className="panel-head"><div><h2>Active Access Requests</h2><p>Approved visitor windows in progress</p></div><button className="text-btn" onClick={() => navigate("Access Requests")}>View all <Icon name="arrow" /></button></div>
        <div className="request-list">{requests.slice(0, 3).map((r) => <button className="request-row" key={r.ref} onClick={() => navigate("Access Requests")}><span className="ref-icon"><Icon name="file" /></span><span><strong>{r.company}</strong><small>{r.ref} · {r.location}</small></span><span className="row-end"><Status tone="success">{r.status}</Status><small>{r.count} visitors</small></span></button>)}</div>
      </section>
      <section className="panel"><div className="panel-head"><div><h2>Recent Visitor Activity</h2><p>Live events from reception and kiosk</p></div><button className="text-btn">Live <span className="live-dot" /></button></div>
        <div className="activity-list"><Activity name="Amara Okafor" text="Checked in at LGS1 Reception" time="2 min ago" /><Activity name="Tunde Balogun" text="Identity verification completed" time="11 min ago" /><Activity name="David Cole" text="Access card RC-084 assigned" time="18 min ago" /></div>
      </section>
    </div>
    <section className="quick-actions"><h2>Quick actions</h2><div>{[["Access Requests", "file"], ["Batch Registration", "plus"], ["Reception", "reception"], ["Reports & Analytics", "chart"]].map(([x, icon]) => <button key={x} onClick={() => navigate(x)}><span><Icon name={icon} /></span>{x}<Icon name="arrow" /></button>)}</div></section>
  </>;
}

function Activity({ name, text, time }: { name: string; text: string; time: string }) {
  return <div className="activity"><Avatar name={name} /><div><strong>{name}</strong><span>{text}</span></div><time>{time}</time></div>;
}

function AccessRequests({ onSelect }: { onSelect: () => void }) {
  const [filter, setFilter] = useState("Active");
  return <><PageHeader eyebrow="Visitor Operations" title="Access Requests" action="New request" /><div className="segmented">{["Active", "Upcoming", "Expired", "All requests"].map((x) => <button className={filter === x ? "active" : ""} onClick={() => setFilter(x)} key={x}>{x}</button>)}</div><section className="panel table-panel"><Toolbar placeholder="Search request, company or location" /><div className="table-scroll"><table><thead><tr><th>Request reference</th><th>Company</th><th>Location</th><th>Access window</th><th>Visitors</th><th>Status</th><th /></tr></thead><tbody>{requests.filter((r) => filter === "All requests" || r.status === filter).map((r) => <tr key={r.ref} onClick={onSelect}><td><strong className="link">{r.ref}</strong></td><td>{r.company}</td><td>{r.location}</td><td>{r.window}</td><td>{r.count} registered</td><td><Status tone={r.status === "Active" ? "success" : "info"}>{r.status}</Status></td><td><button className="more">•••</button></td></tr>)}</tbody></table></div></section></>;
}

function RequestDetail({ close }: { close: () => void }) {
  const [tab, setTab] = useState("Visitors");
  return <><button className="back-link" onClick={close}>← Access Requests</button><div className="detail-title"><div><div className="eyebrow">RC-2506-1842</div><h1>Vertex Energy site access</h1><p>Lagos — LGS1 · 24 June 2025, 09:00–16:00</p></div><div><button className="btn"><Icon name="mail" />Send invitation</button><button className="btn primary"><Icon name="plus" />Add visitor</button></div></div>
    <div className="detail-summary"><div><span>Request status</span><Status tone="success">Active</Status></div><div><span>Approved visitors</span><strong>3 approved / 4 registered</strong></div><div><span>Host</span><strong>Chinedu Obi</strong></div><div><span>Access zone</span><strong>Data Hall B · Level 2</strong></div></div>
    <div className="tabs">{["Overview", "Visitors", "Access Cards", "Activity"].map((x) => <button key={x} className={tab === x ? "active" : ""} onClick={() => setTab(x)}>{x}</button>)}</div>
    <section className="panel table-panel"><div className="panel-head pad"><div><h2>Registered visitors</h2><p>Compliance and arrival status for this request</p></div><button className="btn"><Icon name="plus" />Add visitor</button></div><div className="table-scroll"><table><thead><tr><th>Visitor</th><th>Pre-check-in</th><th>Identity</th><th>HSE</th><th>Check-in</th><th>Invitation</th></tr></thead><tbody>{visitors.slice(0, 4).map((v, i) => <tr key={v.name}><td><div className="person"><Avatar name={v.name} size="sm" /><div><strong>{v.name}</strong><small>{v.company}</small></div></div></td><td><Status tone={i === 2 ? "warning" : "success"}>{i === 2 ? "In progress" : "Complete"}</Status></td><td><Status tone={i === 2 ? "warning" : "success"}>{v.identity}</Status></td><td><Status tone={i === 2 ? "warning" : "success"}>{v.hse}</Status></td><td>{i === 0 ? <Status tone="success">Onsite</Status> : <Status>Expected</Status>}</td><td><Status tone="info">{i === 2 ? "Sent" : "Opened"}</Status></td></tr>)}</tbody></table></div></section>
  </>;
}

function BatchRegistration() {
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState("");
  if (done) return <div className="success-view"><div className="success-orbit"><Icon name="check" size={34} /></div><div className="eyebrow">Registration complete</div><h1>Visitor added to RC-2506-1842</h1><p>Nneka Eze has joined the approved Vertex Energy request. The original approval remains unchanged.</p><div className="audit-confirm"><Icon name="history" /><div><strong>Audit record created</strong><span>Added by Adaeze Nwosu · 24 Jun 2025, 10:14 · Reason: Unplanned specialist support</span></div></div><button className="btn primary" onClick={() => setDone(false)}>Add another visitor</button></div>;
  return <><PageHeader eyebrow="Visitor Operations" title="Batch Registration" /><div className="form-layout"><section className="panel form-card"><div className="form-step"><span>1</span><div><h2>Select approved request</h2><p>Add a visitor to an existing access approval.</p></div></div><label>Approved request<select><option>RC-2506-1842 · Vertex Energy · LGS1</option><option>RC-2506-1839 · Nimbus Networks · LGS2</option></select></label><div className="approved-box"><div><span>Approved count</span><strong>3 visitors</strong></div><div><span>Currently registered</span><strong>3 visitors</strong></div><Status tone="success">Window active</Status></div>
    <div className="form-step"><span>2</span><div><h2>Additional visitor</h2><p>Enter the visitor’s confirmed details.</p></div></div><div className="field-grid"><label>First name<input defaultValue="Nneka" /></label><label>Last name<input defaultValue="Eze" /></label><label>Email address<input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" /></label><label>Phone number<input placeholder="+234 800 000 0000" /></label></div>{email.includes("amara") && <div className="warning-box"><Icon name="history" /><div><strong>Possible duplicate visitor</strong><span>Amara Okafor already exists on this request. Review before continuing.</span></div></div>}<label>Reason for addition<textarea defaultValue="Unplanned specialist support required during approved maintenance window." /></label><label className="checkbox"><input type="checkbox" defaultChecked /><span>I confirm this visitor is authorized under the selected request.</span></label><div className="form-actions"><button className="btn">Cancel</button><button className="btn primary" onClick={() => setDone(true)}>Review & add visitor <Icon name="arrow" /></button></div></section>
    <aside className="context-card"><span className="context-icon"><Icon name="shield" /></span><h3>Approval context</h3><p>The visitor will inherit the request’s location, access window and approved zones.</p><dl><dt>Company</dt><dd>Vertex Energy</dd><dt>Location</dt><dd>Lagos — LGS1</dd><dt>Access window</dt><dd>24 Jun, 09:00–16:00</dd><dt>Approved by</dt><dd>Kelvin Ekanem</dd></dl><div className="context-note">This action does not create a new access request.</div></aside></div></>;
}

function VisitorDirectory({ openProfile }: { openProfile: () => void }) {
  return <><PageHeader eyebrow="Visitor Operations" title="Visitor Directory" action="Register visitor" /><section className="panel table-panel"><Toolbar placeholder="Search visitors by name, email or company" /><div className="table-scroll"><table><thead><tr><th>Visitor</th><th>Company</th><th>Identity status</th><th>HSE status</th><th>Last visit</th><th>Visit count</th></tr></thead><tbody>{visitors.map((v) => <tr key={v.name} onClick={openProfile}><td><div className="person"><Avatar name={v.name} size="sm" /><strong>{v.name}</strong></div></td><td>{v.company}</td><td><Status tone={v.identity === "Verified" ? "success" : "warning"}>{v.identity}</Status></td><td><Status tone={v.hse === "Valid" ? "success" : "warning"}>{v.hse}</Status></td><td>{v.last}</td><td>{v.visits}</td></tr>)}</tbody></table></div></section></>;
}

function VisitorProfile({ close }: { close: () => void }) {
  const [tab, setTab] = useState("Overview");
  return <><button className="back-link" onClick={close}>← Visitor Directory</button><div className="profile-head"><Avatar name="Amara Okafor" size="lg" /><div><div className="eyebrow">Verified visitor</div><h1>Amara Okafor</h1><p>Vertex Energy · amara.okafor@vertex.example</p></div><button className="btn">Edit profile</button></div><div className="tabs">{["Overview", "Visits", "Compliance", "Devices", "Activity"].map((x) => <button className={tab === x ? "active" : ""} onClick={() => setTab(x)} key={x}>{x}</button>)}</div><div className="profile-grid"><section className="panel profile-main"><h2>Current visit</h2><div className="current-visit"><div><span>Request</span><strong>RC-2506-1842</strong></div><div><span>Access window</span><strong>Today, 09:00–16:00</strong></div><div><span>Location</span><strong>Lagos — LGS1</strong></div><Status tone="success">Onsite since 09:42</Status></div><h2>Contact information</h2><div className="info-grid"><div><span>Email</span><strong>amara.okafor@vertex.example</strong></div><div><span>Phone</span><strong>+234 802 555 0148</strong></div><div><span>Company</span><strong>Vertex Energy</strong></div><div><span>Profile created</span><strong>08 February 2024</strong></div></div></section><aside className="panel compliance-card"><h2>Compliance</h2><Compliance label="Identity verification" value="Verified by Prembly" detail="21 May 2025" /><Compliance label="HSE induction" value="Valid" detail="Until 08 Feb 2026" /><Compliance label="Fingerprint" value="Enrolled" detail="BioStar 2 · FP-4288" /><Compliance label="Device declaration" value="2 devices" detail="Laptop, mobile phone" /></aside></div></>;
}

function Compliance({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="compliance-row"><span className="check-circle"><Icon name="check" size={13} /></span><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div></div>;
}

function Visits() {
  const [active, setActive] = useState("Currently Onsite");
  return <><PageHeader eyebrow="Visitor Operations" title="Visits" /><div className="segmented wide">{["Currently Onsite", "Expected Today", "Upcoming", "Completed", "Expired"].map((x) => <button className={active === x ? "active" : ""} onClick={() => setActive(x)} key={x}>{x}<small>{x === "Currently Onsite" ? 37 : x === "Expected Today" ? 18 : 24}</small></button>)}</div><section className="panel journey-panel"><div className="panel-head"><div className="person"><Avatar name="Amara Okafor" /><div><h2>Amara Okafor</h2><p>RC-2506-1842 · Vertex Energy</p></div></div><Status tone="success">Onsite</Status></div><div className="journey">{[["Invitation", "Sent 19 Jun"], ["Pre-check-in", "Complete"], ["Identity", "Verified"], ["HSE", "Valid"], ["Check-in", "09:42"], ["Check-out", "Pending"]].map(([a, b], i) => <div className={`journey-step ${i < 5 ? "complete" : ""}`} key={a}><span>{i < 5 ? <Icon name="check" size={14} /> : i + 1}</span><div><strong>{a}</strong><small>{b}</small></div></div>)}</div><div className="visit-detail-grid"><div><span>Approved access window</span><strong>24 Jun 2025 · 09:00–16:00</strong></div><div><span>Current location</span><strong>LGS1 · Reception cleared</strong></div><div><span>Access card</span><strong>RC-084 · Active</strong></div><div><span>Fingerprint status</span><strong>Enrolled · BioStar 2</strong></div></div></section></>;
}

function Reception() {
  const [processed, setProcessed] = useState(false);
  return <><PageHeader eyebrow="Onsite Operations" title="Reception" /><div className="metrics-grid compact"><Metric label="Expected Visitors" value="18" detail="Today" /><Metric label="Arrived Visitors" value="11" detail="61% of expected" tone="green" /><Metric label="Awaiting Processing" value={processed ? "2" : "3"} detail="At reception" tone="amber" /><Metric label="Visitors Onsite" value={processed ? "38" : "37"} detail="Across all zones" tone="blue" /></div><div className="section-title"><div><h2>Awaiting processing</h2><p>Visitors who have arrived and require reception action</p></div><Status tone="success">Systems operational</Status></div><div className="processing-grid">{!processed && <ProcessingCard onProcess={() => setProcessed(true)} />}{["Tunde Balogun", "Nneka Eze"].map((name, i) => <ProcessingCard key={name} name={name} company={i ? "Atlas Systems" : "Nimbus Networks"} warning={i === 1} />)}</div><section className="panel integration-strip"><div><h2>Access control status</h2><p>Live system availability</p></div>{[["Kantech", "Connected"], ["HID Manager", "Connected"], ["BioStar 2", "Connected"]].map(([a, b]) => <div key={a}><span className="system-icon"><Icon name="plug" /></span><span><strong>{a}</strong><small>Last sync · just now</small></span><Status tone="success">{b}</Status></div>)}</section></>;
}

function ProcessingCard({ name = "Amara Okafor", company = "Vertex Energy", warning = false, onProcess }: { name?: string; company?: string; warning?: boolean; onProcess?: () => void }) {
  return <article className="processing-card"><div className="processing-head"><Avatar name={name} size="lg" /><div><Status tone={warning ? "warning" : "info"}>{warning ? "Needs review" : "Arrived 8 min ago"}</Status><h3>{name}</h3><p>{company}</p></div><button className="more">•••</button></div><div className="destination"><Icon name="building" /><div><span>Destination</span><strong>Data Hall B · Level 2</strong></div><div><span>Access window</span><strong>09:00–16:00</strong></div></div><div className="status-trio"><div><span>Identity</span><Status tone={warning ? "warning" : "success"}>{warning ? "Review" : "Verified"}</Status></div><div><span>HSE</span><Status tone={warning ? "warning" : "success"}>{warning ? "Pending" : "Valid"}</Status></div><div><span>Fingerprint</span><Status tone="neutral">Not enrolled</Status></div></div><div className="card-actions"><button className="btn">View visitor</button><button className="btn primary" onClick={onProcess}>Confirm processing</button></div></article>;
}

function HSEManagement() {
  return <><PageHeader eyebrow="Onsite Operations" title="HSE Management" /><div className="metrics-grid"><Metric label="Pending Inductions" value="9" detail="4 arriving today" tone="amber" /><Metric label="Completed Today" value="14" detail="92% pass rate" tone="green" /><Metric label="Expiring Soon" value="23" detail="Within 30 days" /><Metric label="Expired" value="6" detail="Requires renewal" tone="red" /></div><section className="panel table-panel"><div className="panel-head pad"><div><h2>Induction Register</h2><p>Visitor safety training and one-year validity</p></div><button className="btn"><Icon name="download" />Export</button></div><Toolbar placeholder="Search visitor or company" /><div className="table-scroll"><table><thead><tr><th>Visitor</th><th>Company</th><th>Completion date</th><th>Expiry date</th><th>Course</th><th>Notification</th><th>Status</th></tr></thead><tbody>{visitors.map((v, i) => <tr key={v.name}><td><div className="person"><Avatar name={v.name} size="sm" /><strong>{v.name}</strong></div></td><td>{v.company}</td><td>{i === 2 ? "—" : "08 Feb 2025"}</td><td>{i === 2 ? "—" : "08 Feb 2026"}</td><td>{i === 2 ? "In progress" : "100% complete"}</td><td>{i === 3 ? "Reminder sent" : "Not required"}</td><td><Status tone={i === 2 ? "warning" : "success"}>{i === 2 ? "Pending" : "Valid"}</Status></td></tr>)}</tbody></table></div></section></>;
}

function Reports() {
  const [report, setReport] = useState("Visitor Activity");
  return <><PageHeader eyebrow="Insights" title="Reports & Analytics" /><div className="report-layout"><aside className="report-nav">{["Visitors Onsite", "Visitor Activity", "Company Visits", "Check-In / Check-Out", "HSE Compliance", "Pre-Check-In Completion", "Average Check-In Time", "Returning Visitors"].map((x) => <button className={report === x ? "active" : ""} onClick={() => setReport(x)} key={x}>{x}<Icon name="chevron" size={14} /></button>)}</aside><div className="report-content"><div className="report-filters"><button className="select-btn"><Icon name="calendar" />18–24 June 2025</button><button className="select-btn"><Icon name="building" />All locations</button><button className="btn"><Icon name="download" />Export report</button></div><div className="metrics-grid three"><Metric label="Total Visitor Events" value="428" detail="+12.4% vs prior period" tone="blue" /><Metric label="Check-In Rate" value="89.2%" detail="382 completed arrivals" tone="green" /><Metric label="Average Visit" value="4h 18m" detail="Within approved window" tone="amber" /></div><section className="panel chart-panel"><div className="panel-head"><div><h2>{report}</h2><p>Daily movement across Rack Centre locations</p></div><Status tone="info">Updated 2 min ago</Status></div><ActivityChart /></section><section className="panel company-breakdown"><div className="panel-head"><div><h2>Company breakdown</h2><p>Highest visitor activity this period</p></div><button className="text-btn">Drill down <Icon name="arrow" /></button></div>{[["Vertex Energy", 76], ["Nimbus Networks", 58], ["CloudBridge Africa", 43], ["Atlas Systems", 31]].map(([name, value]) => <div className="bar-row" key={name}><strong>{name}</strong><div><i style={{ width: `${value}%` }} /></div><span>{value} visits</span></div>)}</section></div></div></>;
}

function AuditLogs() {
  const [drawer, setDrawer] = useState(false);
  const rows = [["24 Jun 2025 · 10:14", "Adaeze Nwosu", "Visitor added", "Access Requests", "RC-2506-1842", "Successful"], ["24 Jun 2025 · 10:08", "Kiosk LGS1-02", "Check-in recorded", "Reception", "VIS-09281", "Successful"], ["24 Jun 2025 · 09:57", "System", "Identity callback", "Verification", "VIS-09279", "Successful"], ["24 Jun 2025 · 09:43", "T. Balogun", "Fingerprint capture", "BioStar 2", "VIS-09274", "Failed"]];
  return <><PageHeader eyebrow="Insights" title="Audit Logs" /><section className="panel table-panel"><Toolbar placeholder="Search user, action or reference" /><div className="table-scroll"><table><thead><tr><th>Date & time</th><th>User</th><th>Action</th><th>Module</th><th>Reference</th><th>Outcome</th></tr></thead><tbody>{rows.map((r) => <tr key={r[4]} onClick={() => setDrawer(true)}>{r.map((x, i) => <td key={i}>{i === 5 ? <Status tone={x === "Failed" ? "danger" : "success"}>{x}</Status> : x}</td>)}</tr>)}</tbody></table></div></section>{drawer && <div className="overlay" onClick={() => setDrawer(false)}><aside className="drawer" onClick={(e) => e.stopPropagation()}><button className="icon-btn close-btn" onClick={() => setDrawer(false)}><Icon name="close" /></button><div className="eyebrow">Audit event</div><h2>Visitor added to request</h2><Status tone="success">Successful</Status><div className="event-line"><span><Icon name="history" /></span><div><strong>24 June 2025 · 10:14:22 WAT</strong><small>Recorded by Rack Centre Visitor Operations</small></div></div><dl className="event-details"><dt>Actor</dt><dd>Adaeze Nwosu · Reception Officer</dd><dt>Action</dt><dd>Added Nneka Eze to an existing approved request</dd><dt>Reason</dt><dd>Unplanned specialist support</dd><dt>Related request</dt><dd className="link">RC-2506-1842</dd><dt>Source</dt><dd>Staff Workspace · LGS1</dd></dl></aside></div>}</>;
}

function Integrations() {
  const systems = [["Odoo SH", "Live inbound", "2 min ago", "1,284", "3", "0"], ["Prembly", "Connected", "8 min ago", "842", "2", "1"], ["BioStar 2", "Connected", "Just now", "1,106", "4", "3"], ["HID Manager", "Connected", "Just now", "972", "0", "2"], ["Kantech", "Connected", "1 min ago", "2,104", "1", "0"], ["Email Service", "Connected", "4 min ago", "3,884", "6", "12"]];
  return <><PageHeader eyebrow="Insights" title="Integrations" /><div className="notice"><Icon name="plug" /><div><strong>Odoo synchronization mode</strong><p>Inbound synchronization is live. Outbound updates are simulated because the supplied Odoo API is read-only.</p></div><Status tone="warning">Partial / simulated</Status></div><div className="integration-grid">{systems.map((s, i) => <article className="integration-card" key={s[0]}><div className="integration-top"><span className="integration-logo">{s[0].slice(0, 2).toUpperCase()}</span><div><h3>{s[0]}</h3><Status tone={i === 0 ? "warning" : "success"}>{s[1]}</Status></div><button className="more">•••</button></div><div className="last-activity"><span>Last activity</span><strong>{s[2]}</strong></div><div className="integration-stats"><div><strong>{s[3]}</strong><span>Successful</span></div><div><strong>{s[4]}</strong><span>Failed</span></div><div><strong>{s[5]}</strong><span>Pending</span></div></div>{i === 0 && <div className="simulated-note">Outbound write operations are shown in simulation only.</div>}</article>)}</div></>;
}

function Settings() {
  const [category, setCategory] = useState("Organization");
  const cats = ["Account", "Organization", "Users", "Locations", "HSE", "Notifications", "Identity Verification", "Integrations", "Security"];
  return <><PageHeader eyebrow="Administration" title="Settings" /><div className="settings-layout"><nav>{cats.map((x) => <button className={category === x ? "active" : ""} onClick={() => setCategory(x)} key={x}><Icon name={x === "Security" ? "shield" : x === "Users" ? "users" : "settings"} />{x}</button>)}</nav><section className="panel settings-content"><div className="panel-head"><div><h2>{category}</h2><p>Manage Rack Centre visitor operations preferences.</p></div><button className="btn primary">Save changes</button></div><div className="settings-section"><h3>Organization profile</h3><div className="field-grid"><label>Organization name<input defaultValue="Rack Centre Limited" /></label><label>Operations email<input defaultValue="visitor.operations@rack-centre.example" /></label><label>Default timezone<select><option>West Africa Time (UTC+1)</option></select></label><label>Default location<select><option>Lagos — LGS1</option></select></label></div></div><div className="settings-section"><h3>Visitor reference format</h3><label>Reference prefix<input defaultValue="RC" /></label><p className="hint">Example: RC-2506-1842</p></div><div className="settings-section toggle-row"><div><h3>Organization branding</h3><p>Show Rack Centre branding on visitor invitations, portal and kiosk.</p></div><button className="toggle on"><i /></button></div></section></div></>;
}

function GenericCheckout() {
  return <><PageHeader eyebrow="Onsite Operations" title="Check-Out" /><section className="panel empty-focus"><span><Icon name="logout" size={28} /></span><h2>5 visitors pending check-out</h2><p>Review visitors whose approved access window has ended.</p><button className="btn primary">Open check-out queue</button></section></>;
}

function StaffWorkspace({ setExperience }: { setExperience: (e: Experience) => void }) {
  const [page, setPage] = useState("Command Centre");
  const [menu, setMenu] = useState(false);
  const [detail, setDetail] = useState<"request" | "profile" | null>(null);
  const content = useMemo(() => {
    if (detail === "request") return <RequestDetail close={() => setDetail(null)} />;
    if (detail === "profile") return <VisitorProfile close={() => setDetail(null)} />;
    if (page === "Command Centre") return <CommandCentre navigate={setPage} />;
    if (page === "Access Requests") return <AccessRequests onSelect={() => setDetail("request")} />;
    if (page === "Batch Registration") return <BatchRegistration />;
    if (page === "Visitors") return <VisitorDirectory openProfile={() => setDetail("profile")} />;
    if (page === "Visits") return <Visits />;
    if (page === "Reception" || page === "Self Check-In") return <Reception />;
    if (page === "HSE Management") return <HSEManagement />;
    if (page === "Reports & Analytics") return <Reports />;
    if (page === "Audit Logs") return <AuditLogs />;
    if (page === "Integrations") return <Integrations />;
    if (page === "Settings") return <Settings />;
    return <GenericCheckout />;
  }, [page, detail]);
  const navigate = (x: string) => { setPage(x); setDetail(null); setMenu(false); };
  return <div className="staff-shell"><aside className={`sidebar ${menu ? "open" : ""}`}><div className="side-logo"><Logo inverse /><button className="mobile-close" onClick={() => setMenu(false)}><Icon name="close" /></button></div><nav>{staffNav.map((group) => <div className="nav-group" key={group.group}><span>{group.group}</span>{group.items.map(([item, icon]) => <button className={page === item && !detail ? "active" : ""} onClick={() => navigate(item)} key={item}><Icon name={icon} /><span>{item}</span>{item === "Reception" && <i className="nav-count">3</i>}</button>)}</div>)}</nav><button className="support"><Icon name="help" /><span><strong>Operations support</strong><small>Get help with the system</small></span></button></aside>{menu && <div className="menu-scrim" onClick={() => setMenu(false)} />}
    <div className="staff-main"><header className="topbar"><button className="hamburger" onClick={() => setMenu(true)}><Icon name="menu" /></button><div className="site-switch"><span className="site-dot" /><div><small>Operating location</small><strong>All Rack Centre Sites</strong></div><Icon name="chevron" size={14} /></div><div className="top-actions"><button className="experience-switch" onClick={() => setExperience("visitor")}><Icon name="eye" />Preview visitor portal</button><button className="icon-btn"><Icon name="search" /></button><button className="icon-btn badge"><Icon name="bell" /><i /></button><button className="user-menu"><Avatar name="Adaeze Nwosu" size="sm" /><span><strong>Adaeze Nwosu</strong><small>Operations Admin</small></span><Icon name="chevron" size={14} /></button></div></header><main>{content}</main></div></div>;
}

const portalSteps = ["Registration", "Visitor Details", "Identity Verification", "Safety & Compliance", "Review & Submit"];

function PortalStepper({ step }: { step: number }) {
  return <div className="portal-stepper">{portalSteps.map((x, i) => <div className={`${i < step ? "done" : ""} ${i === step ? "active" : ""}`} key={x}><span>{i < step ? <Icon name="check" size={13} /> : i + 1}</span><small>{x}</small></div>)}</div>;
}

function VisitorPortal({ setExperience }: { setExperience: (e: Experience) => void }) {
  const [step, setStep] = useState(0);
  const [returning, setReturning] = useState(true);
  const [identity, setIdentity] = useState<"idle" | "verified">("idle");
  const [submitted, setSubmitted] = useState(false);
  if (submitted) return <div className="portal-shell success-portal"><PortalHeader onBack={() => setExperience("staff")} /><div className="portal-success"><div className="success-orbit"><Icon name="check" size={34} /></div><div className="eyebrow">Registration completed</div><h1>You’re ready to visit Rack Centre</h1><p>Present this unique visit QR code when you arrive at Lagos — LGS1.</p><div className="qr-card"><div className="fake-qr"><Icon name="qr" size={150} /></div><strong>RC-2506-1842 · AMARA OKAFOR</strong><span>Valid 24 June 2025 · 09:00–16:00</span></div><div className="arrival-note"><Icon name="building" /><div><strong>Arrival instructions</strong><span>Bring a valid photo ID. Proceed to the visitor entrance and scan your code at the self-service kiosk.</span></div></div><button className="btn" onClick={() => { setSubmitted(false); setStep(0); }}>View registration</button></div></div>;
  return <div className="portal-shell"><PortalHeader onBack={() => setExperience("staff")} /><PortalStepper step={step} /><main className="portal-main">
    {step === 0 && <PortalCard title="Your visit to Rack Centre" subtitle="Review your approved visit before continuing."><div className="visit-hero"><div className="date-block"><strong>24</strong><span>JUN<br />2025</span></div><div><Status tone="success">Approved</Status><h2>Vertex Energy site access</h2><p>Request RC-2506-1842</p></div></div><div className="visit-facts"><div><Icon name="building" /><span>Approved site<strong>Lagos — LGS1</strong></span></div><div><Icon name="calendar" /><span>Access window<strong>09:00–16:00 WAT</strong></span></div><div><Icon name="users" /><span>Rack Centre host<strong>Chinedu Obi</strong></span></div></div><label className="checkbox consent"><input type="checkbox" defaultChecked /><span>I am the invited visitor and the details above match my visit.</span></label></PortalCard>}
    {step === 1 && <PortalCard title={returning ? "Welcome back, Amara" : "Confirm your details"} subtitle={returning ? "We found your secure visitor profile. Confirm that your details are current." : "Tell us how to identify and contact you."}>{returning && <div className="welcome-back"><Icon name="shield" /><div><strong>Existing profile found</strong><span>Last verified 21 May 2025 · HSE valid until 08 February 2026</span></div></div>}<div className="photo-profile"><Avatar name="Amara Okafor" size="lg" /><button className="text-btn">Update photo</button></div><div className="field-grid"><label>Full name<input defaultValue="Amara Okafor" /></label><label>Company<input defaultValue="Vertex Energy" /></label><label>Email<input defaultValue="amara.okafor@vertex.example" /></label><label>Phone<input defaultValue="+234 802 555 0148" /></label></div><div className="subsection"><h3>Device declaration</h3><p>Declare devices you intend to bring onsite.</p><label className="checkbox"><input type="checkbox" defaultChecked /><span>Laptop computer</span></label><label className="checkbox"><input type="checkbox" defaultChecked /><span>Mobile phone</span></label></div></PortalCard>}
    {step === 2 && <PortalCard title="Identity verification" subtitle="Rack Centre verifies identity securely before arrival.">{returning ? <div className="skip-state"><span className="success-orbit small"><Icon name="check" /></span><h2>Identity already verified</h2><p>Your previous verification remains valid. We will not ask for your NIN again.</p><div><span>Provider</span><strong>Prembly</strong></div><div><span>Verified</span><strong>21 May 2025</strong></div></div> : <><div className="secure-input"><label>National Identification Number<input type="password" placeholder="Enter NIN securely" /></label><Icon name="shield" /></div><p className="privacy-note">Your NIN is sent securely to Prembly for verification. Rack Centre does not display or retain it after verification.</p><button className="btn primary full" onClick={() => setIdentity("verified")}>{identity === "verified" ? <><Icon name="check" />Identity verified</> : "Verify identity"}</button></>}</PortalCard>}
    {step === 3 && <PortalCard title="Safety & compliance" subtitle="Complete the required safety checks before your visit.">{returning ? <div className="skip-state"><span className="success-orbit small"><Icon name="check" /></span><h2>Your HSE induction is valid</h2><p>You do not need to repeat the induction video for this visit.</p><div><span>Course</span><strong>Rack Centre Visitor HSE</strong></div><div><span>Valid until</span><strong>08 February 2026</strong></div></div> : <div className="video-box"><button><span>▶</span></button><small>Visitor HSE induction · 06:24</small></div>}<label className="checkbox consent"><input type="checkbox" defaultChecked /><span>I have read and accept Rack Centre’s visitor safety and site policies.</span></label></PortalCard>}
    {step === 4 && <PortalCard title="Review & submit" subtitle="Confirm your information before completing registration."><div className="review-profile"><Avatar name="Amara Okafor" /><div><strong>Amara Okafor</strong><span>Vertex Energy · amara.okafor@vertex.example</span></div><button className="text-btn" onClick={() => setStep(1)}>Edit</button></div><div className="review-list"><div><span><Icon name="shield" />Identity status</span><Status tone="success">Verified</Status></div><div><span><Icon name="check" />HSE status</span><Status tone="success">Valid until Feb 2026</Status></div><div><span><Icon name="device" />Device declaration</span><strong>2 devices</strong></div><div><span><Icon name="file" />Policy acceptance</span><Status tone="success">Accepted</Status></div></div></PortalCard>}
    <div className="portal-actions"><button className="btn" disabled={step === 0} onClick={() => setStep(Math.max(0, step - 1))}>Back</button><button className="btn primary" onClick={() => step === 4 ? setSubmitted(true) : setStep(step + 1)}>{step === 4 ? "Complete registration" : "Continue"} <Icon name="arrow" /></button></div><button className="return-toggle" onClick={() => setReturning(!returning)}>Prototype: switch to {returning ? "new" : "returning"} visitor</button>
  </main><footer className="portal-footer">Rack Centre · Secure visitor registration <span>Privacy · Help</span></footer></div>;
}

function PortalCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="portal-card"><div className="portal-card-head"><h1>{title}</h1><p>{subtitle}</p></div>{children}</section>;
}

function PortalHeader({ onBack }: { onBack: () => void }) {
  return <header className="portal-header"><Logo /><div><span className="secure-label"><Icon name="shield" size={14} />Secure registration</span><button className="text-btn" onClick={onBack}>Staff workspace</button></div></header>;
}

function Kiosk({ setExperience }: { setExperience: (e: Experience) => void }) {
  const [mode, setMode] = useState<"welcome" | "scan" | "confirm" | "success" | "checkout">("welcome");
  return <div className="kiosk-shell"><header className="kiosk-header"><Logo inverse /><div><span className="site-dot" />Lagos — LGS1</div><time>10:24 AM</time><button onClick={() => setExperience("staff")}>Exit kiosk preview</button></header>
    {mode === "welcome" && <main className="kiosk-welcome"><div className="kiosk-title"><span className="kiosk-symbol"><Icon name="building" size={34} /></span><h1>Welcome to Rack Centre</h1><p>Choose an option to begin your secure visit.</p></div><div className="kiosk-actions"><button className="primary-tile" onClick={() => setMode("scan")}><span><Icon name="qr" size={46} /></span><div><strong>Scan QR Code</strong><small>Use your pre-check-in code</small></div><Icon name="arrow" size={28} /></button><button onClick={() => setMode("confirm")}><span><Icon name="search" size={36} /></span><div><strong>Find My Visit</strong><small>Search using your visit details</small></div><Icon name="arrow" /></button><button onClick={() => setMode("checkout")}><span><Icon name="logout" size={36} /></span><div><strong>Check-Out</strong><small>Complete your visit</small></div><Icon name="arrow" /></button><button><span><Icon name="help" size={36} /></span><div><strong>Contact Security</strong><small>Get assistance</small></div><Icon name="arrow" /></button></div><div className="kiosk-help">Need help? Touch <strong>Contact Security</strong> or speak to a reception officer.</div></main>}
    {mode === "scan" && <main className="kiosk-flow"><KioskProgress current={0} /><div className="scanner-layout"><div className="scanner"><div className="scan-frame"><i /><i /><i /><i /><Icon name="qr" size={100} /></div><span>Hold your QR code inside the frame</span></div><div className="scanner-copy"><div className="eyebrow">Step 1 of 6</div><h1>Scan your visit QR code</h1><p>Open the confirmation email on your phone and hold the code in front of the scanner.</p><div className="instruction"><span>1</span>Increase your screen brightness</div><div className="instruction"><span>2</span>Keep your phone 15–20 cm from the scanner</div><button className="kiosk-btn primary" onClick={() => setMode("confirm")}>Simulate successful scan <Icon name="arrow" /></button><button className="kiosk-btn" onClick={() => setMode("welcome")}>Cancel</button></div></div></main>}
    {mode === "confirm" && <main className="kiosk-flow"><KioskProgress current={3} /><div className="kiosk-confirm"><div className="visitor-confirm"><Avatar name="Amara Okafor" size="lg" /><div><div className="eyebrow">Visitor found</div><h1>Welcome back, Amara</h1><p>Vertex Energy · Request RC-2506-1842</p></div></div><div className="kiosk-status-grid"><KStatus icon="calendar" label="Access window" value="Valid until 4:00 PM" /><KStatus icon="shield" label="Identity" value="Verified" /><KStatus icon="check" label="HSE induction" value="Valid" /><KStatus icon="device" label="Devices" value="2 declared" /></div><div className="fingerprint-callout"><Icon name="fingerprint" size={42} /><div><strong>Fingerprint enrollment required</strong><span>A reception officer will assist after you confirm.</span></div><Status tone="warning">Next step</Status></div><div className="kiosk-buttons"><button className="kiosk-btn" onClick={() => setMode("welcome")}>This is not me</button><button className="kiosk-btn primary" onClick={() => setMode("success")}>Confirm & check in <Icon name="arrow" /></button></div></div></main>}
    {mode === "success" && <main className="kiosk-result"><span className="success-orbit large"><Icon name="check" size={48} /></span><div className="eyebrow">Check-in successful</div><h1>You’re checked in, Amara</h1><p>Please collect your visitor badge from reception before proceeding.</p><div className="result-card"><div><span>Check-in time</span><strong>10:24 AM</strong></div><div><span>Access valid until</span><strong>4:00 PM</strong></div><div><span>Destination</span><strong>Data Hall B · Level 2</strong></div></div><button className="kiosk-btn primary" onClick={() => setMode("welcome")}>Done</button></main>}
    {mode === "checkout" && <main className="kiosk-flow"><KioskProgress current={0} checkout /><div className="checkout-choice"><div className="eyebrow">Check-out</div><h1>How would you like to identify yourself?</h1><p>Use either method to securely complete your visit.</p><div><button onClick={() => setMode("success")}><Icon name="qr" size={48} /><strong>Scan QR code</strong><span>Use your visit code</span></button><i>OR</i><button onClick={() => setMode("success")}><Icon name="fingerprint" size={48} /><strong>Verify fingerprint</strong><span>Touch the reader</span></button></div><button className="kiosk-btn" onClick={() => setMode("welcome")}>Back to welcome</button></div></main>}
  </div>;
}

function KioskProgress({ current, checkout = false }: { current: number; checkout?: boolean }) {
  const steps = checkout ? ["Identify", "Confirm", "Check-Out"] : ["Scan", "Confirm", "Validate", "Compliance", "Fingerprint", "Check-In"];
  return <div className="kiosk-progress">{steps.map((x, i) => <div className={i <= current ? "active" : ""} key={x}><span>{i < current ? <Icon name="check" size={14} /> : i + 1}</span><strong>{x}</strong></div>)}</div>;
}

function KStatus({ icon, label, value }: { icon: string; label: string; value: string }) {
  return <div><span><Icon name={icon} /></span><small>{label}</small><strong>{value}</strong><i><Icon name="check" size={14} /></i></div>;
}

export default function App() {
  const [experience, setExperience] = useState<Experience>("staff");
  if (experience === "visitor") return <VisitorPortal setExperience={setExperience} />;
  if (experience === "kiosk") return <Kiosk setExperience={setExperience} />;
  return <><StaffWorkspace setExperience={setExperience} /><button className="kiosk-preview" onClick={() => setExperience("kiosk")}><Icon name="qr" />Kiosk preview</button></>;
}

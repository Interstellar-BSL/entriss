import "@/components/rack-centre/shell/prototype.css";

export function PreCheckInShell({ children }: { children: React.ReactNode }) {
  const year = new Date().getFullYear();

  return (
    <div data-product="rack-centre" className="app" style={{ display: "block", height: "auto", overflow: "auto" }}>
      <header className="visitor-top">
        <div className="brand" style={{ border: 0, height: "auto", padding: 0 }}>
          <div className="brand-mark">R</div>
          <div className="brand-name">
            rack<span>centre</span>
            <small>CONNECTED POSSIBILITIES</small>
          </div>
        </div>
        <span style={{ fontSize: 11, color: "#9db4c9" }}>Visitor pre-check-in</span>
      </header>
      <main className="content">{children}</main>
      <footer className="app-footer">
        <span>© {year} Rack Centre. All rights reserved.</span>
        <span>
          Visitor Management System <span className="footer-dot">·</span> v1.0
        </span>
      </footer>
    </div>
  );
}

import { rackCentreFontClass } from "@/components/rack-centre/shell/fonts";
import { RackLogo } from "@/components/rack-centre/shell/icon";

import "@/components/rack-centre/shell/prototype.css";
import "@/components/rack-centre/shell/figma.css";
import "@/components/rack-centre/shell/figma-bridge.css";

export function PreCheckInShell({ children }: { children: React.ReactNode }) {
  return (
    <div data-product="rack-centre" className={`${rackCentreFontClass} portal-shell`}>
      <header className="portal-header">
        <RackLogo />
        <div>
          <span className="secure-label">Secure registration</span>
        </div>
      </header>
      {children}
      <footer className="portal-footer">
        Rack Centre · Secure visitor registration <span>Privacy · Help</span>
      </footer>
    </div>
  );
}

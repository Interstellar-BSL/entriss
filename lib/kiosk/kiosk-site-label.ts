export interface KioskSiteLabelInput {
  name: string;
  code: string | null;
  isActive: boolean;
}

function siteLine(site: KioskSiteLabelInput) {
  const name = site.name.trim();
  const code = site.code?.trim() ?? "";
  if (name && code) {
    return `${name} — ${code}`;
  }
  return name || code;
}

/** Configured branch name and code. Never invents a site code. */
export function formatKioskSiteLabel(sites: KioskSiteLabelInput[]) {
  const lines = sites
    .filter((site) => site.isActive)
    .map(siteLine)
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return "Location not configured";
  }

  return lines.join(" · ");
}

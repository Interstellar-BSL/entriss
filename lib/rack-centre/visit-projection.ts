export type ProjectionSource = "request" | "match" | "fallback" | "only-candidate";

export interface BranchCandidate {
  id: string;
  code: string | null;
  slug: string;
  name: string;
}

export interface HostCandidate {
  id: string;
  name: string | null;
}

export interface VisitProjectionInput {
  branchId: string | null;
  locationCode: string | null;
  hostMemberId: string | null;
  hostLabel: string | null;
  windowStart: Date | null;
  createdAt: Date;
  branches: readonly BranchCandidate[];
  hosts: readonly HostCandidate[];
  fallbackBranchId: string | null;
  fallbackHostMemberId: string | null;
}

export type VisitProjectionDecision =
  | {
      ok: true;
      branchId: string;
      hostMemberId: string;
      scheduledAt: Date;
      branchSource: ProjectionSource;
      hostSource: ProjectionSource;
    }
  | { ok: false; reason: string };

function compact(value: string | null | undefined) {
  return value?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
}

function uniqueMatch<T>(items: readonly T[], predicate: (item: T) => boolean): T | null {
  const matches = items.filter(predicate);
  return matches.length === 1 ? matches[0] : null;
}

function resolveBranch(input: VisitProjectionInput): { id: string; source: ProjectionSource } | null {
  const explicit = input.branches.find((branch) => branch.id === input.branchId);
  if (explicit) {
    return { id: explicit.id, source: "request" };
  }

  const code = compact(input.locationCode);
  if (code) {
    const matched = uniqueMatch(
      input.branches,
      (branch) => compact(branch.code) === code || compact(branch.slug) === code || compact(branch.name) === code,
    );
    if (matched) {
      return { id: matched.id, source: "match" };
    }
  }

  const fallback = input.branches.find((branch) => branch.id === input.fallbackBranchId);
  if (fallback) {
    return { id: fallback.id, source: "fallback" };
  }

  if (input.branches.length === 1) {
    return { id: input.branches[0].id, source: "only-candidate" };
  }

  return null;
}

function resolveHost(input: VisitProjectionInput): { id: string; source: ProjectionSource } | null {
  const explicit = input.hosts.find((host) => host.id === input.hostMemberId);
  if (explicit) {
    return { id: explicit.id, source: "request" };
  }

  const label = compact(input.hostLabel);
  if (label) {
    const exact = uniqueMatch(input.hosts, (host) => compact(host.name) === label);
    if (exact) {
      return { id: exact.id, source: "match" };
    }
    const partial = uniqueMatch(input.hosts, (host) => {
      const name = compact(host.name);
      return name.length > 0 && (name.includes(label) || label.includes(name));
    });
    if (partial) {
      return { id: partial.id, source: "match" };
    }
  }

  const fallback = input.hosts.find((host) => host.id === input.fallbackHostMemberId);
  if (fallback) {
    return { id: fallback.id, source: "fallback" };
  }

  if (input.hosts.length === 1) {
    return { id: input.hosts[0].id, source: "only-candidate" };
  }

  return null;
}

export function decideVisitProjection(input: VisitProjectionInput): VisitProjectionDecision {
  const branch = resolveBranch(input);
  const host = resolveHost(input);
  if (!branch && !host) {
    return { ok: false, reason: "No branch or host could be mapped for this request." };
  }
  if (!branch) {
    return { ok: false, reason: "No branch could be mapped for this request." };
  }
  if (!host) {
    return { ok: false, reason: "No host could be mapped for this request." };
  }
  return {
    ok: true,
    branchId: branch.id,
    hostMemberId: host.id,
    scheduledAt: input.windowStart ?? input.createdAt,
    branchSource: branch.source,
    hostSource: host.source,
  };
}

export function projectionPurpose(reference: string | null, companyName: string | null) {
  const who = companyName?.trim();
  const ref = reference?.trim();
  const text = who && ref ? `${who} · ${ref}` : who || ref || "Rack Centre access";
  return text.slice(0, 500);
}

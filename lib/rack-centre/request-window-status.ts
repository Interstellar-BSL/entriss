import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";

export type RequestWindowTone = "success" | "info" | "danger" | "";

export interface RequestWindowStatus {
  label: "Active" | "Upcoming" | "Expired" | "Cancelled" | "Archived";
  tone: RequestWindowTone;
}

const dayLabel = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
});

const timeLabel = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const detailDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "long",
  year: "numeric",
});

const lagosDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const lagosStamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function recordedSource(sourceStatus: string | null | undefined) {
  return sourceStatus?.trim().toLowerCase() ?? "";
}

/** Operational status of an approved access request. This is not a visitor check-in. */
export function requestWindowStatus(
  request: {
    windowStart: string | null;
    windowEnd: string | null;
    sourceStatus?: string | null;
  },
  now = Date.now(),
): RequestWindowStatus {
  const source = recordedSource(request.sourceStatus);
  if (source === "cancel" || source === "cancelled" || source === "canceled") {
    return { label: "Cancelled", tone: "danger" };
  }
  if (source === "archive" || source === "archived") {
    return { label: "Archived", tone: "" };
  }

  const start = request.windowStart ? new Date(request.windowStart).getTime() : Number.NaN;
  const end = request.windowEnd ? new Date(request.windowEnd).getTime() : Number.NaN;
  if (!Number.isNaN(start) && start > now) {
    return { label: "Upcoming", tone: "info" };
  }
  if (!Number.isNaN(end) && end < now) {
    return { label: "Expired", tone: "" };
  }
  return { label: "Active", tone: "success" };
}

export function formatRequestWindow(startIso: string | null, endIso: string | null) {
  const start = startIso ? new Date(startIso) : null;
  const end = endIso ? new Date(endIso) : null;
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
  const validEnd = end && !Number.isNaN(end.getTime()) ? end : null;
  if (!validStart && !validEnd) {
    return "Window not specified";
  }
  if (validStart && validEnd && dayLabel.format(validStart) === dayLabel.format(validEnd)) {
    return `${dayLabel.format(validStart)} · ${timeLabel.format(validStart)}–${timeLabel.format(validEnd)}`;
  }
  const part = (value: Date) => `${dayLabel.format(value)} · ${timeLabel.format(value)}`;
  if (validStart && validEnd) {
    return `${part(validStart)} – ${part(validEnd)}`;
  }
  if (validStart) {
    return part(validStart);
  }
  if (validEnd) {
    return part(validEnd);
  }
  return "Window not specified";
}

export function formatLagosStamp(value: string | null) {
  if (!value) {
    return "Not recorded";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Not recorded";
  }
  return lagosStamp.format(date);
}

/** Approved window in Africa/Lagos, including the year. */
export function formatApprovedWindow(startIso: string | null, endIso: string | null) {
  const subtitle = formatDetailSubtitle(null, startIso, endIso);
  const marker = " · ";
  const index = subtitle.indexOf(marker);
  return index >= 0 ? subtitle.slice(index + marker.length) : subtitle;
}

/** Location and approved window for the request header. Dates are Africa/Lagos. */
export function formatDetailSubtitle(
  location: string | null | undefined,
  startIso: string | null,
  endIso: string | null,
) {
  const place = location?.trim() || "Location not specified";
  const start = startIso ? new Date(startIso) : null;
  const end = endIso ? new Date(endIso) : null;
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
  const validEnd = end && !Number.isNaN(end.getTime()) ? end : null;
  if (!validStart && !validEnd) {
    return `${place} · Window not specified`;
  }
  const clock = (value: Date) => timeLabel.format(value);
  if (validStart && validEnd && lagosDay.format(validStart) === lagosDay.format(validEnd)) {
    return `${place} · ${detailDate.format(validStart)}, ${clock(validStart)}–${clock(validEnd)}`;
  }
  const part = (value: Date) => `${detailDate.format(value)}, ${clock(value)}`;
  if (validStart && validEnd) {
    return `${place} · ${part(validStart)} – ${part(validEnd)}`;
  }
  const only = validStart ?? validEnd;
  return only ? `${place} · ${part(only)}` : `${place} · Window not specified`;
}

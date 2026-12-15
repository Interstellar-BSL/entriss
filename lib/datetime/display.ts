const displayFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Africa/Lagos — used for Rack Centre operational timestamps (audit, visits). */
const lagosDisplayFormat = new Intl.DateTimeFormat("en", {
  timeZone: "Africa/Lagos",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Day, month, year, and time. Null when the value is missing or not a date. */
export function formatDisplayDateTime(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return displayFormat.format(date);
}

/** Day, month, year, and time in Africa/Lagos. Null when missing or invalid. */
export function formatLagosDisplayDateTime(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return lagosDisplayFormat.format(date);
}

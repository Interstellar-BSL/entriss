/**
 * When a projected visit last moved operationally.
 * Check-out and check-in win. The access window start is used only when the
 * visitor has not arrived. The visit row's updatedAt is ignored, because
 * projection and import rewrite that field for many visitors at once.
 */
export function resolveProjectedVisitActivity(input: {
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  scheduledAt: Date | null;
  createdAt: Date | null;
}): Date | null {
  const arrivals = [input.checkedOutAt, input.checkedInAt].filter(
    (value): value is Date => value instanceof Date,
  );

  if (arrivals.length > 0) {
    return arrivals.reduce((latest, value) =>
      value.getTime() > latest.getTime() ? value : latest,
    );
  }

  return input.scheduledAt ?? input.createdAt;
}

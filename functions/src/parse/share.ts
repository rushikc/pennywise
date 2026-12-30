/** The part of an expense that is the owner's, 0 to 1. Undefined means all of it (1 is never stored). */
export function normalizeShare(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 1) {
    return undefined;
  }
  const rounded = Math.round(raw * 1e6) / 1e6;
  return rounded < 1 ? rounded : undefined;
}

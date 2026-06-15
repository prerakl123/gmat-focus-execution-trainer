// In-memory reading-phase state for bundles (RC/MSR). Single local user, so a
// process-memory map is sufficient; state is per (session, bundle). The elapsed
// reading time is consumed when the bundle's first member attempt is recorded.
const readingDone = new Set<string>();
const pendingReadingTime = new Map<string, number>();

function key(sessionId: number, bundleId: number): string {
  return `${sessionId}:${bundleId}`;
}

export function completeReading(
  sessionId: number,
  bundleId: number,
  readingTimeS: number
): void {
  const k = key(sessionId, bundleId);
  readingDone.add(k);
  pendingReadingTime.set(k, readingTimeS);
}

export function isReadingDone(sessionId: number, bundleId: number): boolean {
  return readingDone.has(key(sessionId, bundleId));
}

/** Returns the reading time once, then clears it (recorded on first member). */
export function consumePendingReading(
  sessionId: number,
  bundleId: number
): number | undefined {
  const k = key(sessionId, bundleId);
  const v = pendingReadingTime.get(k);
  if (v !== undefined) pendingReadingTime.delete(k);
  return v;
}

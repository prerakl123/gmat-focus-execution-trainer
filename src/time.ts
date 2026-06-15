// Server-authoritative timing helpers. The server timestamp is the source of truth;
// the client countdown is only UX. We recompute elapsed on submit.

export function nowIso(): string {
  return new Date().toISOString();
}

export function elapsedSeconds(fromIso: string, toIso?: string): number {
  const from = new Date(fromIso).getTime();
  const to = toIso ? new Date(toIso).getTime() : Date.now();
  return Math.max(0, (to - from) / 1000);
}

/** True if the elapsed time meets/exceeds the cap (cap may be null = no cap). */
export function isCapped(elapsedS: number, capS: number | null): boolean {
  if (capS === null) return false;
  // Small tolerance so a clean on-the-buzzer answer isn't punished by rounding.
  return elapsedS >= capS + 0.5;
}

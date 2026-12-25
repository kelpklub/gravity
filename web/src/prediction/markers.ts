export type ApsisKind = 'Pe' | 'Ap';

/** Keep at most the next periapsis and apoapsis for each body, ignoring nearly circular noise. */
export function acceptApsisMarker(
  kind: ApsisKind,
  bodyId: string,
  eccentricity: number,
  seen: Set<string>,
  minimumEccentricity = 0.015,
): boolean {
  if (!Number.isFinite(eccentricity) || eccentricity < minimumEccentricity) return false;
  const key = `${bodyId}:${kind}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

import { unit, type MissionDefinition } from './campaign.ts';
import type { Flight } from './model.ts';

export const medal = (points: number): 'GOLD' | 'SILVER' | 'BRONZE' =>
  points >= 950 ? 'GOLD' : points >= 800 ? 'SILVER' : 'BRONZE';
export const multiplier = (assists: number) => Math.max(0.85, 1 - 0.05 * assists);
export function score(f: Flight, def: MissionDefinition) {
  const success = f.phase === 'success';
  const ratio = (par: number, used: number) => unit(par / Math.max(used, 1));
  const parts = {
    completion: success ? 400 : 0,
    fuel: Math.round(250 * ratio(def.par.dv, f.used)),
    time: Math.round(100 * ratio(def.par.seconds, f.world.time)),
    precision: Math.round(150 * unit(f.progress.precision)),
    safety: success && !f.nodes.some((n) => n.status === 'missed') ? 50 : 0,
    optional: success && f.progress.optional ? 50 : 0,
  };
  const total = success
    ? Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * multiplier(f.assists))
    : 0;
  return { total, parts, medal: success ? medal(total) : undefined };
}

export const SAVE_KEY = 'orbitsim-campaign';
type RecordEntry = { score: number; medal: ReturnType<typeof medal> };
export type Save = { version: 2; best: Record<string, RecordEntry> };
export function migrate(raw: string | null): Save {
  const save: Save = { version: 2, best: {} };
  try {
    const data = JSON.parse(raw || 'null');
    if (data?.version !== 1 && data?.version !== 2) return save;
    for (const [key, value] of Object.entries(data.version === 1 ? data.scores : data.best)) {
      const points = data.version === 1 ? value : (value as RecordEntry)?.score;
      if (
        /^\d{1,2}$/.test(key) &&
        typeof points === 'number' &&
        Number.isInteger(points) &&
        points > 0 &&
        points <= 1000
      )
        save.best[key.padStart(2, '0')] = { score: points, medal: medal(points) };
    }
  } catch {}
  return save;
}
export function remember(save: Save, id: string, result: ReturnType<typeof score>) {
  if (!result.medal || result.total <= (save.best[id]?.score ?? 0)) return false;
  save.best[id] = { score: result.total, medal: result.medal };
  return true;
}

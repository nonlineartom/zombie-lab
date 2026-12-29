// Who is in the lab, by names a person would use, and which controller each of them gets. One list for the whole page: picking a
// zombie brings its own body, its own skin and the controller that drives it. No other file decides that.
import type { Character } from './traits.ts';

export const TEST_BODY = 'v1'; // the first mannequin, model/lab.xml: no skin of its own

export interface PolicyEntry { id: string; body: string | null; bodies?: string[]; label: string | null; steps: number | null; obs_version?: number; exported?: string | null }
export interface Manifest { policy: string | null; current?: string | null; policies?: PolicyEntry[]; rigs?: string[]; characters?: Record<string, Character>; synced?: string }
export interface Zombie { id: string; name: string; policy: string | null }

/** In the order of the list and of the N key: the first few go down at the first good run-in, the heavy ones come last. A new body needs no entry: it gets its file name, tidied up, at the end. */
const NAMES: Record<string, string> = {
  office_worker: 'Office worker', hoodie_premium: 'Man in a hoodie', nurse: 'Nurse', farmer: 'Farmer', legless: 'Legless crawler', hoodie_teen: 'Teenager in a hoodie',
  one_arm: 'One-armed man', mutant_arm: 'Mutant', lanky_stalker: 'Stalker', builder: 'Builder', bloated_giant: 'Giant',
  riot_officer: 'Riot officer', bride: 'Bride', chef: 'Chef', old_woman: 'Old woman', runner: 'Runner',
  knuckle_brute: 'Knuckle brute', tiny_husk: 'Husk', stilt_legs: 'Stilt', ball: 'Ball', armless: 'Armless man', one_leg: 'One-legged soldier',
  half_crawler: 'Half crawler', scythe_arm: 'Scythe', big_head: 'Big head', two_heads: 'Two heads', [TEST_BODY]: 'Mannequin (first test body)',
};
export const nameOf = (id: string) => NAMES[id] ?? id.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const bodiesOf = (p: PolicyEntry) => (p.bodies?.length ? p.bodies : [p.body ?? TEST_BODY]);

/** The controller for a body: the lab's default where it drives this body; else a finished one before a preview, and the newest of those. */
export function controllerFor(body: string, m: Manifest): PolicyEntry | null {
  const fit = (m.policies ?? []).filter((p) => bodiesOf(p).includes(body)), draft = (p: PolicyEntry) => Number(/preview/.test(p.id));
  return fit.find((p) => p.id === m.current) ?? fit.sort((a, b) => draft(a) - draft(b) || (b.exported ?? '').localeCompare(a.exported ?? '') || (b.steps ?? 0) - (a.steps ?? 0))[0] ?? null;
}

/** The crowd, yard and platform scenes are fitted to these eleven: their places, gait samples, spacing and climbing data. Later zombies play on the solo page. */
const CROWD = new Set(['office_worker', 'hoodie_premium', 'nurse', 'farmer', 'legless', 'hoodie_teen', 'one_arm', 'mutant_arm', 'lanky_stalker', 'builder', 'bloated_giant']);
export const crowdCast = (m: Manifest): Zombie[] => roster(m).filter((z) => CROWD.has(z.id) && m.rigs?.includes(z.id));

/** Everyone a controller can move, people first, the test body last. */
export function roster(m: Manifest): Zombie[] {
  const ids = [...new Set((m.policies ?? []).flatMap(bodiesOf))], order = Object.keys(NAMES), at = (id: string) => (id === TEST_BODY ? 999 : order.includes(id) ? order.indexOf(id) : 500);
  return ids.sort((a, b) => at(a) - at(b) || a.localeCompare(b)).map((id) => ({ id, name: nameOf(id), policy: controllerFor(id, m)?.id ?? null }));
}

/** The remark in brackets of a controller's label: "Giant (walks; cannot get up yet)" gives "walks; cannot get up yet". */
export function remarkOf(p: PolicyEntry | null | undefined): string {
  return /\(([^)]+)\)/.exec(p?.label ?? '')?.[1] ?? '';
}
/** A controller in the lab's own list. */
export const describe = (p: PolicyEntry) => `${p.label ?? p.id}${p.steps ? ` · ${(p.steps / 1e6).toFixed(0)}M steps` : ''}`;

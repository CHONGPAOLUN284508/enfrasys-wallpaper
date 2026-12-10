/**
 * The sky and the weather, and the scene settings in the ☰ menu. The time of
 * day follows the clock unless one is picked; the season is picked at random
 * each time the page loads unless one is chosen. The choices are kept in
 * localStorage. ?time=morning|day|evening|night and
 * ?season=spring|summer|autumn|winter|rainy pin them for one visit
 * (?winter still means winter), until the menu changes them. ?screen=N
 * keeps a separate set of choices for each screen.
 */
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter' | 'rainy';

export const TIMES: readonly TimeOfDay[] = ['morning', 'day', 'evening', 'night'];
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter', 'rainy'];

export interface Scene {
  time: 'auto' | TimeOfDay;
  season: 'random' | Season;
  /** how much sea life: 0 few, 1 normal, 2 lots */
  life: 0 | 1 | 2;
  birds: boolean;
}

const q = new URLSearchParams(location.search);
// ?screen=2 keeps that screen's choices apart, so each screen of a multi-screen desktop has its own look
const KEY = 'enfrasys.scene' + (q.get('screen') ? '.' + q.get('screen') : '');
const pick = <T extends string>(v: string | null | undefined, all: readonly T[]) => (all.includes(v as T) ? (v as T) : null);

function load(): Scene {
  const s: Scene = { time: 'auto', season: 'random', life: 1, birds: true };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Scene>;
    if (saved.time === 'auto' || pick(saved.time, TIMES)) s.time = saved.time!;
    if (saved.season === 'random' || pick(saved.season, SEASONS)) s.season = saved.season!;
    if (saved.life === 0 || saved.life === 1 || saved.life === 2) s.life = saved.life;
    if (typeof saved.birds === 'boolean') s.birds = saved.birds;
  } catch {
    // no storage (a private window): the defaults
  }
  return s;
}

export const scene: Scene = load();

export function timeAt(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'evening';
  return 'night';
}

let urlTime = pick(q.get('time'), TIMES);
export const currentTime = (): TimeOfDay => urlTime ?? (scene.time !== 'auto' ? scene.time : timeAt(new Date().getHours()));

const randomSeason = () => SEASONS[Math.floor(Math.random() * SEASONS.length)];
let season: Season = pick(q.get('season'), SEASONS) ?? (q.has('winter') ? 'winter' : scene.season !== 'random' ? scene.season : randomSeason());
export const currentSeason = () => season;

/** change the scene from the menu; returns what changed so the page can follow */
export function setScene(patch: Partial<Scene>) {
  const before = { time: currentTime(), season };
  Object.assign(scene, patch);
  if (patch.time) urlTime = null;
  if (patch.season) season = patch.season === 'random' ? randomSeason() : patch.season;
  try {
    localStorage.setItem(KEY, JSON.stringify(scene));
  } catch {
    // not kept, but still applied
  }
  return { time: currentTime() !== before.time, season: season !== before.season };
}

export interface Sky {
  /** gradient top → bottom (the bottom shows through the water) */
  stops: [string, string, string];
  /** a soft light: where (fractions of the page) and its colour */
  glow: { x: number; y: number; r: number; color: string };
  /** the small line above the headline */
  eye: string;
  stars: boolean;
  /** a sun or a moon disc */
  disc: { x: number; y: number; r: number; color: string } | null;
}

const SKIES: Record<TimeOfDay, Sky> = {
  morning: {
    stops: ['#2a4669', '#7d7aa3', '#e3a47e'],
    glow: { x: 0.5, y: 0.62, r: 0.6, color: '255,196,150' },
    eye: '#ffe2c4',
    stars: false,
    disc: { x: 0.8, y: 0.5, r: 0.035, color: '255,226,190' },
  },
  day: {
    stops: ['#1c5b98', '#3a82c2', '#8cc4ea'],
    glow: { x: 0.82, y: 0.12, r: 0.45, color: '255,250,225' },
    eye: '#d8f6ff',
    stars: false,
    disc: { x: 0.82, y: 0.12, r: 0.03, color: '255,252,236' },
  },
  evening: {
    stops: ['#1b1937', '#6a3a5e', '#e2733d'],
    glow: { x: 0.25, y: 0.6, r: 0.6, color: '255,140,80' },
    eye: '#ffc79a',
    stars: false,
    disc: { x: 0.22, y: 0.56, r: 0.04, color: '255,170,110' },
  },
  night: {
    stops: ['#121416', '#0d0f10', '#0a0b0c'],
    glow: { x: 0.5, y: 0.22, r: 0.55, color: '70,86,96' },
    eye: '#6fe6d6',
    stars: true,
    disc: { x: 0.84, y: 0.13, r: 0.022, color: '236,240,250' },
  },
};

/** the sky for now, dimmed under rain clouds */
export function sky(): Sky {
  const s = SKIES[currentTime()];
  return season === 'rainy' ? { ...s, disc: null, stars: false } : s;
}

export interface DailyStudyEntry {
  readingMs: number;
  pagesRead: number;
}

export interface StudyGoalsConfig {
  dailyMinutesGoal: number;
  dailyPagesGoal: number;
}

export interface StudyActivityMap {
  [dateKey: string]: DailyStudyEntry;
}

export interface StudyGoalSnapshot {
  todayKey: string;
  todayReadingMs: number;
  todayPagesRead: number;
  minutesGoalPct: number;
  pagesGoalPct: number;
  dailyMinutesGoal: number;
  dailyPagesGoal: number;
  currentStreak: number;
  bestStreak: number;
  weekDays: Array<{
    dateKey: string;
    label: string;
    readingMs: number;
    pagesRead: number;
    metGoal: boolean;
    isToday: boolean;
  }>;
  activeDaysLast14: number;
}

export const DEFAULT_STUDY_GOALS: StudyGoalsConfig = {
  dailyMinutesGoal: 30,
  dailyPagesGoal: 20,
};

const ACTIVITY_STORAGE_KEY = 'foliosync.studyActivity.v1';
const GOALS_STORAGE_KEY = 'foliosync.studyGoals.v1';

export function toLocalDateKey(input: Date | number = new Date()): string {
  const d = typeof input === 'number' ? new Date(input) : input;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateKey(dt);
}

function shortDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString(undefined, { weekday: 'short' });
}

export function loadStudyActivity(): StudyActivityMap {
  try {
    const raw = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: StudyActivityMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      const entry = v as Partial<DailyStudyEntry>;
      result[k] = {
        readingMs: Math.max(0, Math.floor(Number(entry.readingMs) || 0)),
        pagesRead: Math.max(0, Math.floor(Number(entry.pagesRead) || 0)),
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function persistStudyActivity(map: StudyActivityMap): void {
  try {
    // Keep last 180 days so localStorage stays compact
    const cutoff = shiftDateKey(toLocalDateKey(), -180);
    const pruned: StudyActivityMap = {};
    for (const [k, v] of Object.entries(map)) {
      if (k >= cutoff) pruned[k] = v;
    }
    localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // ignore storage errors
  }
}

export function loadStudyGoals(): StudyGoalsConfig {
  try {
    const raw = localStorage.getItem(GOALS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDY_GOALS };
    const parsed = JSON.parse(raw) as Partial<StudyGoalsConfig>;
    return {
      dailyMinutesGoal: clampGoal(parsed.dailyMinutesGoal, 5, 480, DEFAULT_STUDY_GOALS.dailyMinutesGoal),
      dailyPagesGoal: clampGoal(parsed.dailyPagesGoal, 1, 500, DEFAULT_STUDY_GOALS.dailyPagesGoal),
    };
  } catch {
    return { ...DEFAULT_STUDY_GOALS };
  }
}

export function persistStudyGoals(goals: StudyGoalsConfig): void {
  try {
    localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(goals));
  } catch {
    // ignore
  }
}

function clampGoal(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.max(min, Math.min(max, num));
}

export function recordStudyDelta(
  activity: StudyActivityMap,
  delta: { readingMs?: number; pagesRead?: number },
  now: Date | number = new Date()
): StudyActivityMap {
  const key = toLocalDateKey(now);
  const existing = activity[key] || { readingMs: 0, pagesRead: 0 };
  const addMs = Math.max(0, Math.floor(delta.readingMs || 0));
  const addPages = Math.max(0, Math.floor(delta.pagesRead || 0));
  if (addMs === 0 && addPages === 0) return activity;
  return {
    ...activity,
    [key]: {
      readingMs: existing.readingMs + addMs,
      pagesRead: existing.pagesRead + addPages,
    },
  };
}

export function mergeStudyActivities(
  local: StudyActivityMap,
  remote: StudyActivityMap
): StudyActivityMap {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  const merged: StudyActivityMap = {};
  for (const k of keys) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const l = local[k];
    const r = remote[k];
    merged[k] = {
      readingMs: Math.max(l?.readingMs || 0, r?.readingMs || 0),
      pagesRead: Math.max(l?.pagesRead || 0, r?.pagesRead || 0),
    };
  }
  return merged;
}

function isDayActive(entry: DailyStudyEntry | undefined): boolean {
  if (!entry) return false;
  return entry.readingMs >= 60_000 || entry.pagesRead >= 1;
}

export function computeStudyGoalSnapshot(
  activity: StudyActivityMap,
  goals: StudyGoalsConfig,
  now: Date | number = new Date()
): StudyGoalSnapshot {
  const todayKey = toLocalDateKey(now);
  const today = activity[todayKey] || { readingMs: 0, pagesRead: 0 };
  const targetMs = Math.max(1, goals.dailyMinutesGoal) * 60_000;
  const targetPages = Math.max(1, goals.dailyPagesGoal);

  const minutesGoalPct = Math.min(100, Math.round((today.readingMs / targetMs) * 100));
  const pagesGoalPct = Math.min(100, Math.round((today.pagesRead / targetPages) * 100));

  // Current streak: consecutive active days ending today (or yesterday if not studied yet today)
  let currentStreak = 0;
  let cursor = isDayActive(activity[todayKey]) ? todayKey : shiftDateKey(todayKey, -1);
  while (isDayActive(activity[cursor])) {
    currentStreak++;
    cursor = shiftDateKey(cursor, -1);
  }

  // Best streak across all recorded dates
  const activeDates = Object.keys(activity)
    .filter((k) => isDayActive(activity[k]))
    .sort();
  let bestStreak = 0;
  let run = 0;
  let prev = '';
  for (const key of activeDates) {
    if (prev && shiftDateKey(prev, 1) === key) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = key;
  }

  // Last 7 days bar series
  const weekDays = [];
  for (let i = 6; i >= 0; i--) {
    const key = shiftDateKey(todayKey, -i);
    const entry = activity[key] || { readingMs: 0, pagesRead: 0 };
    const metGoal = entry.readingMs >= targetMs || entry.pagesRead >= targetPages;
    weekDays.push({
      dateKey: key,
      label: shortDayLabel(key),
      readingMs: entry.readingMs,
      pagesRead: entry.pagesRead,
      metGoal,
      isToday: key === todayKey,
    });
  }

  let activeDaysLast14 = 0;
  for (let i = 13; i >= 0; i--) {
    const key = shiftDateKey(todayKey, -i);
    if (isDayActive(activity[key])) activeDaysLast14++;
  }

  return {
    todayKey,
    todayReadingMs: today.readingMs,
    todayPagesRead: today.pagesRead,
    minutesGoalPct,
    pagesGoalPct,
    dailyMinutesGoal: goals.dailyMinutesGoal,
    dailyPagesGoal: goals.dailyPagesGoal,
    currentStreak,
    bestStreak,
    weekDays,
    activeDaysLast14,
  };
}

import type { StudyActivityMap, StudyGoalsConfig } from './studyGoals';
import { DEFAULT_STUDY_GOALS, mergeStudyActivities } from './studyGoals';

export const DRIVE_STUDY_SYNC_FILE_NAME = 'foliosync_study_goals.json';
export const DRIVE_STUDY_SYNC_DOC_ID = '__foliosync_study_goals__';
const GOALS_UPDATED_AT_KEY = 'foliosync.studyGoalsUpdatedAt.v1';

export interface StudySyncPayload {
  schemaVersion: 1;
  updatedAt: number;
  studyGoals: StudyGoalsConfig;
  studyGoalsUpdatedAt: number;
  studyActivity: StudyActivityMap;
}

export function loadStudyGoalsUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(GOALS_UPDATED_AT_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function persistStudyGoalsUpdatedAt(ts: number): void {
  try {
    localStorage.setItem(GOALS_UPDATED_AT_KEY, String(ts));
  } catch {
    // ignore storage quota errors
  }
}

export function buildStudySyncPayload(input: {
  studyGoals: StudyGoalsConfig;
  studyGoalsUpdatedAt?: number;
  studyActivity: StudyActivityMap;
  updatedAt?: number;
}): StudySyncPayload {
  return {
    schemaVersion: 1,
    updatedAt: input.updatedAt ?? Date.now(),
    studyGoals: input.studyGoals,
    studyGoalsUpdatedAt: input.studyGoalsUpdatedAt ?? 0,
    studyActivity: input.studyActivity,
  };
}

export function parseStudySyncPayload(raw: unknown): StudySyncPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) return null;

  const rawGoals =
    obj.studyGoals && typeof obj.studyGoals === 'object'
      ? (obj.studyGoals as Partial<StudyGoalsConfig>)
      : {};
  const studyGoals: StudyGoalsConfig = {
    dailyMinutesGoal:
      typeof rawGoals.dailyMinutesGoal === 'number' && rawGoals.dailyMinutesGoal > 0
        ? Math.round(rawGoals.dailyMinutesGoal)
        : DEFAULT_STUDY_GOALS.dailyMinutesGoal,
    dailyPagesGoal:
      typeof rawGoals.dailyPagesGoal === 'number' && rawGoals.dailyPagesGoal > 0
        ? Math.round(rawGoals.dailyPagesGoal)
        : DEFAULT_STUDY_GOALS.dailyPagesGoal,
  };

  const studyActivity: StudyActivityMap = {};
  if (obj.studyActivity && typeof obj.studyActivity === 'object') {
    for (const [k, v] of Object.entries(obj.studyActivity as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      const e = v as { readingMs?: unknown; pagesRead?: unknown };
      studyActivity[k] = {
        readingMs: Math.max(0, Math.floor(Number(e.readingMs) || 0)),
        pagesRead: Math.max(0, Math.floor(Number(e.pagesRead) || 0)),
      };
    }
  }

  return {
    schemaVersion: 1,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
    studyGoals,
    studyGoalsUpdatedAt:
      typeof obj.studyGoalsUpdatedAt === 'number' ? obj.studyGoalsUpdatedAt : 0,
    studyActivity,
  };
}

export function mergeStudySyncPayloads(
  local: StudySyncPayload,
  remote: StudySyncPayload | null
): StudySyncPayload {
  if (!remote) return local;

  const useRemoteGoals = remote.studyGoalsUpdatedAt > local.studyGoalsUpdatedAt;
  const studyGoals = useRemoteGoals ? remote.studyGoals : local.studyGoals;
  const studyGoalsUpdatedAt = Math.max(local.studyGoalsUpdatedAt, remote.studyGoalsUpdatedAt);
  const studyActivity = mergeStudyActivities(local.studyActivity, remote.studyActivity);

  return {
    schemaVersion: 1,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    studyGoals,
    studyGoalsUpdatedAt,
    studyActivity,
  };
}

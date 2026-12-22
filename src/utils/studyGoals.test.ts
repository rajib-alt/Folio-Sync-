import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_STUDY_GOALS,
  computeStudyGoalSnapshot,
  mergeStudyActivities,
  recordStudyDelta,
  shiftDateKey,
  toLocalDateKey,
} from './studyGoals';

test('toLocalDateKey and shiftDateKey handle month/year rollovers', () => {
  assert.equal(toLocalDateKey(new Date(2026, 0, 1)), '2026-01-01');
  assert.equal(shiftDateKey('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
});

test('recordStudyDelta accumulates reading time and pages per day', () => {
  const now = new Date(2026, 11, 20);
  const a1 = recordStudyDelta({}, { readingMs: 120_000, pagesRead: 3 }, now);
  const a2 = recordStudyDelta(a1, { readingMs: 60_000, pagesRead: 2 }, now);
  assert.deepEqual(a2['2026-12-20'], { readingMs: 180_000, pagesRead: 5 });
});

test('computeStudyGoalSnapshot computes current streak, best streak, and goal percentages', () => {
  const now = new Date(2026, 11, 20);
  const activity = {
    '2026-12-10': { readingMs: 900_000, pagesRead: 10 },
    '2026-12-11': { readingMs: 900_000, pagesRead: 10 },
    '2026-12-12': { readingMs: 900_000, pagesRead: 10 },
    '2026-12-13': { readingMs: 900_000, pagesRead: 10 },
    '2026-12-18': { readingMs: 600_000, pagesRead: 5 },
    '2026-12-19': { readingMs: 1_800_000, pagesRead: 22 },
    '2026-12-20': { readingMs: 900_000, pagesRead: 10 },
  };
  const snap = computeStudyGoalSnapshot(activity, DEFAULT_STUDY_GOALS, now);
  assert.equal(snap.currentStreak, 3);
  assert.equal(snap.bestStreak, 4);
  assert.equal(snap.minutesGoalPct, 50);
  assert.equal(snap.pagesGoalPct, 50);
  assert.equal(snap.weekDays.length, 7);
  assert.equal(snap.weekDays[6].isToday, true);
  assert.equal(snap.weekDays[5].metGoal, true);
  assert.equal(snap.activeDaysLast14, 7);
});

test('current streak stays alive if yesterday was active and today not yet started', () => {
  const now = new Date(2026, 11, 20);
  const activity = {
    '2026-12-18': { readingMs: 300_000, pagesRead: 3 },
    '2026-12-19': { readingMs: 300_000, pagesRead: 3 },
  };
  const snap = computeStudyGoalSnapshot(activity, DEFAULT_STUDY_GOALS, now);
  assert.equal(snap.currentStreak, 2);
});

test('mergeStudyActivities takes max per day so cross-device time never regresses', () => {
  const merged = mergeStudyActivities(
    { '2026-12-20': { readingMs: 120_000, pagesRead: 8 } },
    { '2026-12-20': { readingMs: 300_000, pagesRead: 5 }, '2026-12-19': { readingMs: 60_000, pagesRead: 2 } }
  );
  assert.deepEqual(merged['2026-12-20'], { readingMs: 300_000, pagesRead: 8 });
  assert.deepEqual(merged['2026-12-19'], { readingMs: 60_000, pagesRead: 2 });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudySyncPayload,
  mergeStudySyncPayloads,
  parseStudySyncPayload,
} from './studySync.ts';

test('parseStudySyncPayload validates schema and ignores malformed activity keys', () => {
  assert.equal(parseStudySyncPayload(null), null);
  assert.equal(parseStudySyncPayload({ schemaVersion: 2 }), null);

  const parsed = parseStudySyncPayload({
    schemaVersion: 1,
    updatedAt: 500,
    studyGoals: { dailyMinutesGoal: 45, dailyPagesGoal: 30 },
    studyGoalsUpdatedAt: 400,
    studyActivity: {
      '2026-12-01': { readingMs: 120000, pagesRead: 5 },
      bad: { readingMs: 999, pagesRead: 99 },
    },
  });
  assert.ok(parsed);
  assert.equal(parsed.studyGoals.dailyMinutesGoal, 45);
  assert.equal(parsed.studyGoals.dailyPagesGoal, 30);
  assert.deepEqual(Object.keys(parsed.studyActivity), ['2026-12-01']);
});

test('mergeStudySyncPayloads uses newest study goals and max activity per day', () => {
  const local = buildStudySyncPayload({
    studyGoals: { dailyMinutesGoal: 20, dailyPagesGoal: 15 },
    studyGoalsUpdatedAt: 100,
    studyActivity: {
      '2026-12-01': { readingMs: 300_000, pagesRead: 4 },
      '2026-12-02': { readingMs: 600_000, pagesRead: 10 },
    },
    updatedAt: 150,
  });
  const remote = buildStudySyncPayload({
    studyGoals: { dailyMinutesGoal: 60, dailyPagesGoal: 40 },
    studyGoalsUpdatedAt: 200,
    studyActivity: {
      '2026-12-01': { readingMs: 180_000, pagesRead: 8 },
      '2026-12-03': { readingMs: 90_000, pagesRead: 2 },
    },
    updatedAt: 250,
  });

  const merged = mergeStudySyncPayloads(local, remote);
  assert.deepEqual(merged.studyGoals, { dailyMinutesGoal: 60, dailyPagesGoal: 40 });
  assert.equal(merged.studyGoalsUpdatedAt, 200);
  assert.deepEqual(merged.studyActivity['2026-12-01'], { readingMs: 300_000, pagesRead: 8 });
  assert.deepEqual(merged.studyActivity['2026-12-02'], { readingMs: 600_000, pagesRead: 10 });
  assert.deepEqual(merged.studyActivity['2026-12-03'], { readingMs: 90_000, pagesRead: 2 });
});

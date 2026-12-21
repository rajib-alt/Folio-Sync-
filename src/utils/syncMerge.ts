import type { AnnotationRecord } from '../types';

/**
 * Conflict-safe Last-Write-Wins merge for offline-first annotation sync.
 * Tombstones (`deleted: true`) win only when their `updatedAt` is newer.
 */
export function mergeAnnotationSets(
  local: AnnotationRecord[],
  remote: AnnotationRecord[]
): AnnotationRecord[] {
  const byId = new Map<string, AnnotationRecord>();

  for (const item of local) {
    byId.set(item.id, item);
  }

  for (const rItem of remote) {
    const existing = byId.get(rItem.id);
    if (!existing) {
      byId.set(rItem.id, rItem);
      continue;
    }
    if (rItem.updatedAt > existing.updatedAt) {
      byId.set(rItem.id, rItem);
    } else if (rItem.updatedAt === existing.updatedAt && rItem.deleted && !existing.deleted) {
      // Tie-breaker favors explicit deletion so deleted notes don't resurrect
      byId.set(rItem.id, rItem);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    return a.createdAt - b.createdAt;
  });
}

/**
 * Determines whether heavy PDF network transfers should be blocked right now
 * based on user mobile-data preferences and browser Network Information API.
 */
export function shouldBlockHeavyTransfer(params: {
  isOnline: boolean;
  pausePdfOnCellular: boolean;
  connectionType?: string;
  saveData?: boolean;
  userOverride?: boolean;
}): { blocked: boolean; reason: string | null } {
  if (!params.isOnline) {
    return { blocked: true, reason: 'Offline — heavy PDF transfers wait until reconnected.' };
  }
  if (params.userOverride) {
    return { blocked: false, reason: null };
  }
  if (!params.pausePdfOnCellular) {
    return { blocked: false, reason: null };
  }
  if (params.saveData) {
    return {
      blocked: true,
      reason: 'Data Saver is active — PDF transfer paused to protect mobile data.',
    };
  }
  if (params.connectionType === 'cellular') {
    return {
      blocked: true,
      reason: 'Mobile data detected — PDF transfer paused. Notes and highlights still sync.',
    };
  }
  return { blocked: false, reason: null };
}

import type { SubjectCustomResource, TutorMessage, TutorSubject } from '../types';

const CHATS_KEY = 'foliosync.tutorChats.v1';
const CUSTOM_RESOURCES_KEY = 'foliosync.tutorResources.v1';
const COMPLETED_TOPICS_KEY = 'foliosync.tutorCompleted.v1';

export type TutorChatMap = Record<TutorSubject, TutorMessage[]>;

export function emptyChatMap(): TutorChatMap {
  return { bangla: [], english: [], math: [], gk: [] };
}

export function loadTutorChats(): TutorChatMap {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    if (!raw) return emptyChatMap();
    const parsed = JSON.parse(raw) as Partial<TutorChatMap>;
    return {
      bangla: Array.isArray(parsed.bangla) ? parsed.bangla : [],
      english: Array.isArray(parsed.english) ? parsed.english : [],
      math: Array.isArray(parsed.math) ? parsed.math : [],
      gk: Array.isArray(parsed.gk) ? parsed.gk : [],
    };
  } catch {
    return emptyChatMap();
  }
}

export function persistTutorChats(map: TutorChatMap): void {
  try {
    localStorage.setItem(CHATS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCustomResources(): SubjectCustomResource[] {
  try {
    const raw = localStorage.getItem(CUSTOM_RESOURCES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SubjectCustomResource[]) : [];
  } catch {
    return [];
  }
}

export function persistCustomResources(items: SubjectCustomResource[]): void {
  try {
    localStorage.setItem(CUSTOM_RESOURCES_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadCompletedTopicIds(): string[] {
  try {
    const raw = localStorage.getItem(COMPLETED_TOPICS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function persistCompletedTopicIds(ids: string[]): void {
  try {
    localStorage.setItem(COMPLETED_TOPICS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

/** Strict URL check allowing only http/https schemes for user-saved resource links */
export function sanitizeResourceUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

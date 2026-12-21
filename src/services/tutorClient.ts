import type { TutorMessage, TutorQuizQuestion, TutorSubject } from '../types';

export interface TutorChatResponse {
  reply: string;
  model?: string;
}

export interface TutorQuizResponse {
  questions: TutorQuizQuestion[];
}

function resolveApiUrl(path: string): string {
  // Always target relative ./api/... or root /api/... carefully; server runs at origin root
  return path.startsWith('/') ? path : `/${path}`;
}

export async function askTutor(params: {
  subject: TutorSubject;
  message: string;
  history: TutorMessage[];
  contextText?: string;
  replyLanguage: 'auto' | 'bn' | 'en';
}): Promise<TutorChatResponse> {
  const res = await fetch(resolveApiUrl('/api/tutor/chat'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject: params.subject,
      message: params.message,
      history: params.history.slice(-10).map((m) => ({ role: m.role, text: m.text })),
      contextText: params.contextText || '',
      replyLanguage: params.replyLanguage,
    }),
  });

  if (res.status === 404 || res.status === 405) {
    throw new Error(
      'AI Tutor requires the app server API, which is not available on static GitHub Pages hosting. Open the full app host to chat live, or use the offline subject resources and cheat sheets here.'
    );
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error('AI Tutor could not reach the backend service right now.');
  }

  if (!res.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : 'AI Tutor request failed.');
  }

  return {
    reply: typeof payload.reply === 'string' ? payload.reply : '',
    model: typeof payload.model === 'string' ? payload.model : undefined,
  };
}

export async function generateTutorQuiz(params: {
  subject: TutorSubject;
  topic: string;
  replyLanguage: 'auto' | 'bn' | 'en';
}): Promise<TutorQuizResponse> {
  const res = await fetch(resolveApiUrl('/api/tutor/quiz'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  if (res.status === 404 || res.status === 405) {
    throw new Error(
      'Quiz generation requires the app server API (not available on static GitHub Pages hosting).'
    );
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error('Quiz generator could not reach the backend service right now.');
  }

  if (!res.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : 'Could not generate quiz.');
  }

  return {
    questions: Array.isArray(payload.questions) ? (payload.questions as TutorQuizQuestion[]) : [],
  };
}

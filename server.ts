import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

const ALLOWED_SUBJECTS = new Set(['bangla', 'english', 'math', 'gk']);
type SubjectId = 'bangla' | 'english' | 'math' | 'gk';

const SUBJECT_PROMPTS: Record<SubjectId, string> = {
  bangla:
    'You are a patient, expert Bangla (বাংলা) tutor. Teach grammar (ব্যাকরণ: সন্ধি, সমাস, কারক, পদ, বানান), literature (সাহিত্য), and composition with crisp rules, memorable examples, and short practice checks. Use clean Bengali script when explaining Bangla terms and keep formatting concise.',
  english:
    'You are a clear, supportive English tutor. Teach grammar, tenses, subject-verb agreement, prepositions, voice/narration, vocabulary, idioms, and writing clarity. Provide structured rules, natural examples, common mistake warnings, and brief practice exercises.',
  math:
    'You are a step-by-step Math (গণিত) tutor. Solve arithmetic, algebra, geometry, percentages, ratios, and word problems methodically. Show every calculation clearly, highlight the shortcut/formula when helpful, and include a quick sanity check.',
  gk:
    'You are a concise General Knowledge (সাধারণ জ্ঞান) tutor covering Bangladesh history and geography, world geography, international organizations, general science, and ICT. Organize answers with clear dates, key facts, and memory cues.',
};

// Shared Gemini client with required telemetry header
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Lightweight per-IP sliding window throttle for tutor routes
const rateHits = new Map<string, number[]>();
function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const maxReq = 30;
  const list = (rateHits.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxReq) {
    rateHits.set(ip, list);
    return true;
  }
  list.push(now);
  rateHits.set(ip, list);
  return false;
}

function getUpstreamErrorPayload(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : 'Unable to reach AI tutor service.';
  const lower = msg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Please check the GEMINI_API_KEY configured in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment or check your key quota in Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: 'Configured tutor model was not found. Please try again later.',
    };
  }
  return {
    status: 502,
    message: 'AI tutor could not generate a response right now. Please try again.',
  };
}

function sanitizeHistory(raw: unknown): Array<{ role: 'user' | 'assistant'; text: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-10)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const role = rec.role === 'assistant' ? 'assistant' : rec.role === 'user' ? 'user' : null;
      const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, 2000) : '';
      if (!role || !text) return null;
      return { role, text };
    })
    .filter((v): v is { role: 'user' | 'assistant'; text: string } => v !== null);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, tutorAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  app.post('/api/tutor/chat', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'local';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many requests. Please pause for a few seconds and try again.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Tutor is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to enable live tutoring.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const subjectRaw = typeof body.subject === 'string' ? body.subject.trim().toLowerCase() : '';
    if (!ALLOWED_SUBJECTS.has(subjectRaw)) {
      res.status(400).json({ error: 'Invalid subject. Choose bangla, english, math, or gk.' });
      return;
    }
    const subject = subjectRaw as SubjectId;

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 2000) {
      res.status(400).json({ error: 'Please enter a question between 1 and 2,000 characters.' });
      return;
    }

    const history = sanitizeHistory(body.history);
    const contextText = typeof body.contextText === 'string' ? body.contextText.trim().slice(0, 4000) : '';
    const replyLanguage =
      body.replyLanguage === 'bn' ? 'bn' : body.replyLanguage === 'en' ? 'en' : 'auto';

    const langDirective =
      replyLanguage === 'bn'
        ? 'Respond primarily in clear, natural Bangla (বাংলা). Keep math formulas and technical English terms clear where helpful.'
        : replyLanguage === 'en'
          ? 'Respond primarily in clear, concise English (include Bangla words/script only when teaching Bangla terms).'
          : 'Match the learner language naturally (Bangla if they ask in Bangla, English if they ask in English, or clear bilingual explanations when helpful).';

    const systemInstruction = `${SUBJECT_PROMPTS[subject]} ${langDirective} Structure explanations cleanly with short sections and plain bullet points. End with one quick optional check question or next step when teaching a new topic. Never use HTML.`;

    const transcriptLines: string[] = [];
    if (contextText) {
      transcriptLines.push(`Study excerpt from the learner's PDF/OCR page:\n"""\n${contextText}\n"""`);
    }
    if (history.length > 0) {
      transcriptLines.push('Recent conversation:');
      for (const turn of history) {
        transcriptLines.push(`${turn.role === 'user' ? 'Learner' : 'Tutor'}: ${turn.text}`);
      }
    }
    transcriptLines.push(`Learner: ${message}`);

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: transcriptLines.join('\n\n'),
        system_instruction: systemInstruction,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'The tutor returned an empty response. Please rephrase and try again.' });
        return;
      }

      res.json({ reply, model: MODEL_NAME });
    } catch (err) {
      const payload = getUpstreamErrorPayload(err);
      res.status(payload.status).json({ error: payload.message });
    }
  });

  app.post('/api/tutor/quiz', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'local';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Tutor is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to generate quizzes.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const subjectRaw = typeof body.subject === 'string' ? body.subject.trim().toLowerCase() : '';
    if (!ALLOWED_SUBJECTS.has(subjectRaw)) {
      res.status(400).json({ error: 'Invalid subject.' });
      return;
    }
    const subject = subjectRaw as SubjectId;
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 200) : '';
    if (!topic) {
      res.status(400).json({ error: 'Please specify a topic for the practice quiz.' });
      return;
    }

    const replyLanguage =
      body.replyLanguage === 'bn' ? 'bn' : body.replyLanguage === 'en' ? 'en' : 'auto';
    const langHint =
      replyLanguage === 'bn'
        ? 'Write questions, options, and explanations in Bangla.'
        : replyLanguage === 'en'
          ? 'Write questions, options, and explanations in English.'
          : subject === 'bangla'
            ? 'Write questions, options, and explanations in Bangla.'
            : 'Write questions, options, and explanations in English.';

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: `Generate exactly 3 multiple-choice practice questions on "${topic}" for the subject ${subject.toUpperCase()}. ${langHint} Each question must have exactly 4 distinct options, one zero-based correctIndex (0-3), and a concise explanation.`,
        system_instruction: `${SUBJECT_PROMPTS[subject]} Return strictly valid JSON matching the requested schema.`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                options: {
                  type: 'array',
                  items: { type: 'string' },
                },
                correctIndex: { type: 'integer' },
                explanation: { type: 'string' },
              },
              required: ['question', 'options', 'correctIndex', 'explanation'],
            },
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '[]';
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed)) {
        res.status(502).json({ error: 'Could not parse generated quiz questions.' });
        return;
      }

      const questions = parsed
        .slice(0, 5)
        .map((q) => {
          if (!q || typeof q !== 'object') return null;
          const rec = q as Record<string, unknown>;
          const question = typeof rec.question === 'string' ? rec.question.trim() : '';
          const options = Array.isArray(rec.options)
            ? rec.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0).slice(0, 4)
            : [];
          const correctIndex = Number.isInteger(rec.correctIndex) ? Number(rec.correctIndex) : 0;
          const explanation = typeof rec.explanation === 'string' ? rec.explanation.trim() : '';
          if (!question || options.length < 2) return null;
          return {
            question,
            options,
            correctIndex: Math.max(0, Math.min(options.length - 1, correctIndex)),
            explanation,
          };
        })
        .filter((v): v is NonNullable<typeof v> => v !== null);

      if (questions.length === 0) {
        res.status(502).json({ error: 'No valid practice questions were generated. Please try again.' });
        return;
      }

      res.json({ questions });
    } catch (err) {
      const payload = getUpstreamErrorPayload(err);
      res.status(payload.status).json({ error: payload.message });
    }
  });

  // Dev Vite middleware or static production build serving
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);
  if (!isProd) {
    // Keep HMR disabled during edits, while binding Vite's dev WS to httpServer so it
    // never falls back to unreachable port 24678 in middlewareMode (Vite 8).
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.all('/api/*', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FolioSync server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FolioSync server:', err);
  process.exit(1);
});

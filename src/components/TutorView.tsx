import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  ExternalLink,
  HelpCircle,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  SubjectCustomResource,
  TutorMessage,
  TutorQuizQuestion,
  TutorSubject,
} from '../types';
import { getSubjectConfig, TUTOR_SUBJECTS } from '../data/tutorResources';
import { askTutor, generateTutorQuiz } from '../services/tutorClient';
import {
  loadCompletedTopicIds,
  loadCustomResources,
  loadTutorChats,
  persistCompletedTopicIds,
  persistCustomResources,
  persistTutorChats,
  sanitizeResourceUrl,
  type TutorChatMap,
} from '../utils/tutorStorage';
import { generateId } from '../utils/format';
import { FormattedTutorText } from '../utils/tutorText';

export interface TutorContextPayload {
  label: string;
  text: string;
  suggestedSubject?: TutorSubject;
}

interface TutorViewProps {
  initialContext?: TutorContextPayload | null;
  onClearContext?: () => void;
  onBackToLibrary: () => void;
  onNotify?: (msg: string) => void;
}

export function TutorView({
  initialContext,
  onClearContext,
  onBackToLibrary,
  onNotify,
}: TutorViewProps) {
  const [subject, setSubject] = useState<TutorSubject>(initialContext?.suggestedSubject || 'bangla');
  const [pane, setPane] = useState<'chat' | 'resources'>('chat');
  const [replyLanguage, setReplyLanguage] = useState<'auto' | 'bn' | 'en'>('auto');

  const [chats, setChats] = useState<TutorChatMap>(loadTutorChats);
  const [customResources, setCustomResources] = useState<SubjectCustomResource[]>(loadCustomResources);
  const [completedTopicIds, setCompletedTopicIds] = useState<string[]>(loadCompletedTopicIds);
  const [activeContext, setActiveContext] = useState<TutorContextPayload | null>(initialContext || null);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Resource creation form state
  const [showAddResource, setShowAddResource] = useState(false);
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resNote, setResNote] = useState('');
  const [resError, setResError] = useState<string | null>(null);

  // Quiz state
  const [quizTopic, setQuizTopic] = useState<string | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<TutorQuizQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const subjectCfg = getSubjectConfig(subject);
  const messages = chats[subject] || [];

  const subjectCustomResources = useMemo(
    () => customResources.filter((r) => r.subject === subject),
    [customResources, subject]
  );

  const completedInSubject = useMemo(
    () => subjectCfg.resources.filter((r) => completedTopicIds.includes(r.id)).length,
    [subjectCfg.resources, completedTopicIds]
  );

  useEffect(() => {
    if (initialContext) {
      setActiveContext(initialContext);
      if (initialContext.suggestedSubject) {
        setSubject(initialContext.suggestedSubject);
      }
      setPane('chat');
    }
  }, [initialContext]);

  useEffect(() => {
    persistTutorChats(chats);
  }, [chats]);

  useEffect(() => {
    persistCustomResources(customResources);
  }, [customResources]);

  useEffect(() => {
    persistCompletedTopicIds(completedTopicIds);
  }, [completedTopicIds]);

  useEffect(() => {
    if (pane === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, sending, pane, subject]);

  const sendMessage = async (rawText: string, overrideSubject?: TutorSubject) => {
    const text = rawText.trim();
    if (!text || sending) return;
    const targetSubject = overrideSubject || subject;
    const existing = chats[targetSubject] || [];

    const userMsg: TutorMessage = {
      id: generateId('msg'),
      role: 'user',
      text,
      createdAt: Date.now(),
      contextLabel: activeContext?.label,
    };

    setSubject(targetSubject);
    setPane('chat');
    setInput('');
    setChatError(null);
    setSending(true);
    setChats((prev) => ({
      ...prev,
      [targetSubject]: [...(prev[targetSubject] || []), userMsg],
    }));

    try {
      const res = await askTutor({
        subject: targetSubject,
        message: text,
        history: existing,
        contextText: activeContext?.text,
        replyLanguage,
      });

      const assistantMsg: TutorMessage = {
        id: generateId('msg'),
        role: 'assistant',
        text: res.reply,
        createdAt: Date.now(),
      };
      setChats((prev) => ({
        ...prev,
        [targetSubject]: [...(prev[targetSubject] || []), assistantMsg],
      }));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach AI Tutor right now.');
    } finally {
      setSending(false);
    }
  };

  const handleClearChat = () => {
    setChats((prev) => ({ ...prev, [subject]: [] }));
    setChatError(null);
    onNotify?.(`Cleared ${subjectCfg.label} chat.`);
  };

  const handleToggleTopicDone = (topicId: string) => {
    setCompletedTopicIds((prev) =>
      prev.includes(topicId) ? prev.filter((id) => id !== topicId) : [...prev, topicId]
    );
  };

  const handleStartQuiz = async (topicTitle: string) => {
    setQuizTopic(topicTitle);
    setQuizLoading(true);
    setQuizError(null);
    setQuizQuestions([]);
    setQuizAnswers({});

    try {
      const res = await generateTutorQuiz({
        subject,
        topic: topicTitle,
        replyLanguage,
      });
      setQuizQuestions(res.questions);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Could not generate quiz.');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSaveResource = (e: React.FormEvent) => {
    e.preventDefault();
    const title = resTitle.trim();
    if (!title) {
      setResError('Enter a resource title.');
      return;
    }
    let cleanUrl: string | undefined;
    if (resUrl.trim()) {
      const validated = sanitizeResourceUrl(resUrl);
      if (!validated) {
        setResError('Enter a valid http:// or https:// link.');
        return;
      }
      cleanUrl = validated;
    }
    const item: SubjectCustomResource = {
      id: generateId('res'),
      subject,
      title,
      note: resNote.trim() || undefined,
      url: cleanUrl,
      createdAt: Date.now(),
    };
    setCustomResources((prev) => [item, ...prev]);
    setResTitle('');
    setResUrl('');
    setResNote('');
    setResError(null);
    setShowAddResource(false);
    onNotify?.(`Saved to ${subjectCfg.label} resources.`);
  };

  const handleDeleteResource = (id: string) => {
    setCustomResources((prev) => prev.filter((r) => r.id !== id));
  };

  const quizScore = useMemo(() => {
    if (quizQuestions.length === 0) return 0;
    return quizQuestions.reduce(
      (sum, q, idx) => (quizAnswers[idx] === q.correctIndex ? sum + 1 : sum),
      0
    );
  }, [quizQuestions, quizAnswers]);

  const allAnswered =
    quizQuestions.length > 0 && Object.keys(quizAnswers).length === quizQuestions.length;

  return (
    <main className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#F8F7F4] dark:bg-[#141413]">
      <div className="max-w-5xl w-full mx-auto flex-1 flex flex-col min-h-0 px-4 sm:px-8 pt-6 pb-4">
        {/* Header */}
        <div className="shrink-0 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5E3DC] dark:border-[#2E2C28]">
          <div>
            <button
              type="button"
              onClick={onBackToLibrary}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Library
            </button>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1C1B18] dark:text-[#ECEAE4]">
              AI Tutor &amp; Study Desk
            </h1>
            <p className="mt-1 text-sm text-[#62605A] dark:text-[#9A968C] max-w-2xl">
              {subjectCfg.tagline}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-end">
            <label htmlFor="tutor-lang" className="text-[11px] font-medium text-[#62605A] dark:text-[#9A968C]">
              Reply:
            </label>
            <select
              id="tutor-lang"
              value={replyLanguage}
              onChange={(e) => setReplyLanguage(e.target.value as 'auto' | 'bn' | 'en')}
              className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              <option value="auto">Auto (Match me)</option>
              <option value="bn">বাংলা (Bangla)</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        {/* Subject Tabs + Sub-pane Switcher */}
        <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E3DC] dark:border-[#2E2C28]">
          <div
            role="tablist"
            aria-label="Study subjects"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
          >
            {TUTOR_SUBJECTS.map((s) => {
              const active = subject === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSubject(s.id);
                    setChatError(null);
                    setQuizTopic(null);
                    setQuizQuestions([]);
                    setShowAddResource(false);
                  }}
                  className={`px-3 sm:px-3.5 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                    active
                      ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                      : 'border-transparent text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                  }`}
                >
                  {s.label}
                  <span className="hidden sm:inline ml-1.5 text-[11px] font-normal text-[#62605A] dark:text-[#9A968C]">
                    {s.nativeLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 pb-2 sm:pb-0">
            <button
              type="button"
              onClick={() => setPane('chat')}
              aria-pressed={pane === 'chat'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                pane === 'chat'
                  ? 'bg-[#1B5E63] text-white dark:bg-[#5EB5BC] dark:text-[#111110]'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              Tutor Chat
            </button>
            <button
              type="button"
              onClick={() => setPane('resources')}
              aria-pressed={pane === 'resources'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                pane === 'resources'
                  ? 'bg-[#1B5E63] text-white dark:bg-[#5EB5BC] dark:text-[#111110]'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Resources
              <span className="font-mono-tabular opacity-80">
                {subjectCfg.resources.length + subjectCustomResources.length}
              </span>
            </button>
          </div>
        </div>

        {/* Active Pane */}
        {pane === 'chat' ? (
          <div className="flex-1 flex flex-col min-h-0 pt-4">
            {/* Attached OCR / PDF Context Banner */}
            {activeContext && (
              <div className="shrink-0 mb-3 rounded-lg border border-[#1B5E63]/25 dark:border-[#5EB5BC]/30 bg-[#1B5E63]/5 dark:bg-[#5EB5BC]/10 px-3.5 py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#1B5E63] dark:text-[#5EB5BC]">
                    Attached study excerpt · {activeContext.label}
                  </div>
                  <p className="mt-0.5 text-xs text-[#62605A] dark:text-[#9A968C] line-clamp-2">
                    {activeContext.text}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveContext(null);
                    onClearContext?.();
                  }}
                  aria-label="Remove attached page excerpt"
                  className="p-1 text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Chat History */}
            <div className="flex-1 overflow-y-auto studio-scroll pr-1 space-y-4">
              {messages.length === 0 ? (
                <div className="py-8 max-w-2xl">
                  <div className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium ${subjectCfg.accentBg} ${subjectCfg.accentText}`}>
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    {subjectCfg.label} Tutor Ready
                  </div>
                  <h2 className="mt-3 font-display text-xl font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                    What would you like to learn today?
                  </h2>
                  <p className="mt-1 text-sm text-[#62605A] dark:text-[#9A968C]">
                    Ask any question in Bangla or English, paste a tough problem, or pick a topic below.
                  </p>

                  <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {subjectCfg.starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendMessage(prompt)}
                        className="text-left rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] hover:border-[#1B5E63] dark:hover:border-[#5EB5BC] px-4 py-3 text-sm text-[#1C1B18] dark:text-[#ECEAE4] transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>

                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={() => setPane('resources')}
                      className="text-xs font-medium text-[#1B5E63] dark:text-[#5EB5BC] hover:underline"
                    >
                      Browse offline {subjectCfg.label} cheat sheet &amp; {subjectCfg.resources.length} study guides →
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[11px] text-[#62605A] dark:text-[#9A968C]">
                    <span className="font-mono-tabular">
                      {messages.length} message{messages.length === 1 ? '' : 's'} saved locally
                    </span>
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="inline-flex items-center gap-1 hover:text-[#B9382C] dark:hover:text-[#F08A80]"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      Clear chat
                    </button>
                  </div>

                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                          m.role === 'user'
                            ? 'bg-[#1B5E63] text-white dark:bg-[#5EB5BC] dark:text-[#111110]'
                            : 'border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] text-[#1C1B18] dark:text-[#ECEAE4]'
                        }`}
                      >
                        {m.contextLabel && m.role === 'user' && (
                          <div className="text-[10px] opacity-80 mb-1">
                            With excerpt: {m.contextLabel}
                          </div>
                        )}
                        {m.role === 'assistant' ? (
                          <FormattedTutorText text={m.text} />
                        ) : (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.text}</p>
                        )}
                      </div>
                    </div>
                  ))}

                  {sending && (
                    <div className="flex justify-start">
                      <div className="rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-4 py-3 inline-flex items-center gap-2 text-xs text-[#62605A] dark:text-[#9A968C]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        Thinking through your {subjectCfg.label} question…
                      </div>
                    </div>
                  )}
                </>
              )}

              {chatError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#B9382C]/30 bg-[#B9382C]/5 dark:bg-[#B9382C]/15 px-4 py-3 text-xs text-[#8C2820] dark:text-[#F5A8A1] leading-relaxed"
                >
                  {chatError}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="shrink-0 mt-3 pt-3 border-t border-[#E5E3DC] dark:border-[#2E2C28] flex items-end gap-2"
            >
              <label htmlFor="tutor-chat-input" className="sr-only">
                Ask your {subjectCfg.label} tutor
              </label>
              <textarea
                id="tutor-chat-input"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(input);
                  }
                }}
                placeholder={`Ask your ${subjectCfg.label} tutor anything… (Enter to send)`}
                className="flex-1 rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3.5 py-2.5 text-sm text-[#1C1B18] dark:text-[#ECEAE4] placeholder:text-[#8E8B84] resize-none leading-relaxed"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message to tutor"
                className="shrink-0 h-11 px-4 rounded-xl bg-[#1B5E63] hover:bg-[#14494D] disabled:opacity-45 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Ask</span>
              </button>
            </form>
          </div>
        ) : (
          /* Dedicated Subject Resources Tab */
          <div className="flex-1 overflow-y-auto studio-scroll pt-5 pb-10 space-y-8 pr-1">
            {/* Offline Cheat Sheet */}
            <section className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                  {subjectCfg.cheatSheetTitle}
                </h2>
                <span className="text-[11px] font-mono-tabular text-[#62605A] dark:text-[#9A968C]">
                  Available offline
                </span>
              </div>
              <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
                {subjectCfg.cheatSheet.map((row) => (
                  <div
                    key={row.key}
                    className="border-t border-[#E5E3DC] dark:border-[#2E2C28] pt-2.5"
                  >
                    <dt className="text-xs font-semibold text-[#1B5E63] dark:text-[#5EB5BC]">
                      {row.key}
                    </dt>
                    <dd className="mt-0.5 text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Interactive Practice Quiz Panel (appears when Quiz Me is clicked) */}
            {quizTopic && (
              <section className="rounded-xl border border-[#1B5E63]/35 dark:border-[#5EB5BC]/40 bg-white dark:bg-[#1D1C1A] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-[#1B5E63] dark:text-[#5EB5BC]">
                      Quick Practice Quiz · {subjectCfg.label}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                      {quizTopic}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizTopic(null);
                      setQuizQuestions([]);
                      setQuizError(null);
                    }}
                    aria-label="Close quiz"
                    className="p-1 text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {quizLoading ? (
                  <div className="py-6 flex items-center gap-2 text-xs text-[#62605A] dark:text-[#9A968C]">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Generating 3 practice questions…
                  </div>
                ) : quizError ? (
                  <div className="text-xs text-[#8C2820] dark:text-[#F5A8A1] bg-[#B9382C]/5 dark:bg-[#B9382C]/15 rounded-lg p-3">
                    {quizError}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {quizQuestions.map((q, qIdx) => {
                      const picked = quizAnswers[qIdx];
                      const answered = picked !== undefined;
                      return (
                        <div key={qIdx} className="space-y-2 border-t border-[#E5E3DC] dark:border-[#2E2C28] pt-3 first:border-t-0 first:pt-0">
                          <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                            {qIdx + 1}. {q.question}
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.options.map((opt, oIdx) => {
                              const isPicked = picked === oIdx;
                              const isRight = oIdx === q.correctIndex;
                              let cls =
                                'border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63]';
                              if (answered && isRight) {
                                cls = 'border-[#2F9E5D] bg-[#2F9E5D]/10 text-[#1E6B3E] dark:text-[#7CE0A6]';
                              } else if (answered && isPicked && !isRight) {
                                cls = 'border-[#B9382C] bg-[#B9382C]/10 text-[#8C2820] dark:text-[#F5A8A1]';
                              }
                              return (
                                <button
                                  key={oIdx}
                                  type="button"
                                  disabled={answered}
                                  onClick={() => setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                                  className={`text-left rounded-lg border px-3 py-2 text-xs transition-colors flex items-center justify-between gap-2 ${cls}`}
                                >
                                  <span>{opt}</span>
                                  {answered && isRight && <Check className="w-3.5 h-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                          {answered && q.explanation && (
                            <p className="text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                              {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {allAnswered && (
                      <div className="pt-2 flex items-center justify-between text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                        <span>
                          Score: {quizScore} / {quizQuestions.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStartQuiz(quizTopic)}
                          className="text-xs text-[#1B5E63] dark:text-[#5EB5BC] hover:underline"
                        >
                          Try another 3 questions
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Core Structured Study Guides */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                  {subjectCfg.label} Study Guides
                </h2>
                <span className="text-xs font-mono-tabular text-[#62605A] dark:text-[#9A968C]">
                  {completedInSubject} / {subjectCfg.resources.length} studied
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {subjectCfg.resources.map((res) => {
                  const done = completedTopicIds.includes(res.id);
                  return (
                    <article
                      key={res.id}
                      className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-[#62605A] dark:text-[#9A968C]">
                              {res.category}
                              {res.subtitle ? ` · ${res.subtitle}` : ''}
                            </div>
                            <h3 className="mt-0.5 font-display text-base font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                              {res.title}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleTopicDone(res.id)}
                            aria-label={done ? `Mark ${res.title} not studied` : `Mark ${res.title} studied`}
                            className={`shrink-0 p-1 rounded-full transition-colors ${
                              done
                                ? 'text-[#2F9E5D] dark:text-[#6FCF97]'
                                : 'text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                            }`}
                          >
                            {done ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>
                        </div>
                        <p className="mt-1.5 text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                          {res.summary}
                        </p>
                        <p className="mt-2 rounded-lg bg-[#F8F7F4] dark:bg-[#161513] px-3 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4] leading-relaxed">
                          {res.quickNote}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => sendMessage(res.tutorPrompt)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-3 py-1.5 text-xs font-medium transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          Learn with Tutor
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartQuiz(res.title)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] hover:bg-[#F8F7F4] dark:hover:bg-[#242320] px-3 py-1.5 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] transition-colors"
                        >
                          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Quiz Me
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* User-Saved Custom Resources per Subject */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                    My Saved {subjectCfg.label} Resources
                  </h2>
                  <p className="text-xs text-[#62605A] dark:text-[#9A968C]">
                    Save personal study links, book chapters, or revision notes inside this subject tab.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddResource((s) => !s)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-1.5 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add resource
                </button>
              </div>

              {showAddResource && (
                <form
                  onSubmit={handleSaveResource}
                  className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="res-title" className="block text-[11px] font-medium text-[#62605A] dark:text-[#9A968C] mb-1">
                        Title
                      </label>
                      <input
                        id="res-title"
                        type="text"
                        placeholder="e.g., Bangla Grammar Chapter 4"
                        value={resTitle}
                        onChange={(e) => setResTitle(e.target.value)}
                        className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4]"
                      />
                    </div>
                    <div>
                      <label htmlFor="res-url" className="block text-[11px] font-medium text-[#62605A] dark:text-[#9A968C] mb-1">
                        Link (optional)
                      </label>
                      <input
                        id="res-url"
                        type="text"
                        placeholder="https://…"
                        value={resUrl}
                        onChange={(e) => setResUrl(e.target.value)}
                        className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4]"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="res-note" className="block text-[11px] font-medium text-[#62605A] dark:text-[#9A968C] mb-1">
                      Note or reminder (optional)
                    </label>
                    <textarea
                      id="res-note"
                      rows={2}
                      placeholder="Key formula, page range, or short summary…"
                      value={resNote}
                      onChange={(e) => setResNote(e.target.value)}
                      className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4] resize-none"
                    />
                  </div>
                  {resError && <p className="text-xs text-[#B9382C] dark:text-[#F08A80]">{resError}</p>}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddResource(false);
                        setResError(null);
                      }}
                      className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3 py-1.5 text-xs text-[#62605A] dark:text-[#9A968C]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-3.5 py-1.5 text-xs font-medium"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              {subjectCustomResources.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E3DC] dark:border-[#2E2C28] px-4 py-6 text-center text-xs text-[#62605A] dark:text-[#9A968C]">
                  No custom {subjectCfg.label} resources yet. Click “Add resource” to keep your links and notes organized in this tab.
                </div>
              ) : (
                <div className="divide-y divide-[#E5E3DC] dark:divide-[#2E2C28] rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] overflow-hidden">
                  {subjectCustomResources.map((item) => (
                    <div key={item.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                            {item.title}
                          </h3>
                          {item.url && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#1B5E63] dark:text-[#5EB5BC] hover:underline shrink-0"
                            >
                              Open
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        {item.note && (
                          <p className="mt-1 text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                            {item.note}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteResource(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1 text-[#62605A] dark:text-[#9A968C] hover:text-[#B9382C] dark:hover:text-[#F08A80] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

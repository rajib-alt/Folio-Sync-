import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, RotateCw, X } from 'lucide-react';
import type { FlashcardItem, FlashcardProgressMap, FlashcardRating } from '../utils/flashcards';
import {
  loadFlashcardProgress,
  persistFlashcardProgress,
  rateFlashcard,
  selectDueFlashcards,
} from '../utils/flashcards';
import { SUBJECT_LABEL_MAP } from '../utils/libraryOrg';

interface FlashcardsModalProps {
  open: boolean;
  cards: FlashcardItem[];
  onClose: () => void;
  onOpenPage: (docId: string, page: number, annotationId?: string) => void;
}

export function FlashcardsModal({ open, cards, onClose, onOpenPage }: FlashcardsModalProps) {
  const [progress, setProgress] = useState<FlashcardProgressMap>(loadFlashcardProgress);
  const [onlyDue, setOnlyDue] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [queue, setQueue] = useState<FlashcardItem[]>([]);

  const dueCount = useMemo(
    () => selectDueFlashcards(cards, progress).length,
    [cards, progress]
  );

  // Initialize queue whenever opened or filter changes
  useEffect(() => {
    if (!open) return;
    const base = onlyDue ? selectDueFlashcards(cards, progress) : cards;
    setQueue(base.length > 0 ? base : onlyDue ? [] : cards);
    setFlipped(false);
    setSessionReviewed(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onlyDue]);

  const current = queue[0] || null;

  const handleRate = useCallback(
    (rating: FlashcardRating) => {
      if (!current) return;
      const nextState = rateFlashcard(progress[current.id], rating);
      const nextProgress: FlashcardProgressMap = {
        ...progress,
        [current.id]: nextState,
      };
      setProgress(nextProgress);
      persistFlashcardProgress(nextProgress);
      setFlipped(false);
      setSessionReviewed((c) => c + 1);

      setQueue((prev) => {
        const [, ...rest] = prev;
        if (rating === 'again') {
          // Put card back shortly so learner retries immediately
          const insertIdx = Math.min(2, rest.length);
          const next = [...rest];
          next.splice(insertIdx, 0, current);
          return next;
        }
        return rest;
      });
    },
    [current, progress]
  );

  const handleSkip = useCallback(() => {
    setFlipped(false);
    setQueue((prev) => (prev.length > 1 ? [...prev.slice(1), prev[0]] : prev));
  }, []);

  // Keyboard shortcuts: Space flip, 1-4 rate, ArrowRight skip, Esc close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (!current) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        handleSkip();
      } else if (flipped) {
        if (e.key === '1') handleRate('again');
        else if (e.key === '2') handleRate('hard');
        else if (e.key === '3') handleRate('good');
        else if (e.key === '4') handleRate('easy');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, current, flipped, handleRate, handleSkip, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Revision flashcards"
        className="w-full max-w-xl rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#191816] shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
              Revision Flashcards
            </h2>
            <p className="text-xs text-[#62605A] dark:text-[#9A968C] font-mono-tabular">
              {queue.length} left · {sessionReviewed} reviewed · {dueCount} due of {cards.length}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyDue((v) => !v)}
              className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63]"
            >
              {onlyDue ? 'Due only' : 'All cards'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close flashcards"
              className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
          {cards.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-7 h-7 mx-auto text-[#62605A] dark:text-[#9A968C]" aria-hidden="true" />
              <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                No flashcards yet
              </p>
              <p className="text-xs text-[#62605A] dark:text-[#9A968C] max-w-sm mx-auto">
                Add notes, labeled highlights, or bookmarks inside any PDF to turn them into spaced-repetition flashcards automatically.
              </p>
            </div>
          ) : !current ? (
            <div className="py-12 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 mx-auto text-[#1B5E63] dark:text-[#5EB5BC]" aria-hidden="true" />
              <p className="font-display text-xl font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                All due cards reviewed
              </p>
              <p className="text-xs text-[#62605A] dark:text-[#9A968C]">
                Great work! Switch to all cards if you want an extra practice round.
              </p>
              <button
                type="button"
                onClick={() => setOnlyDue(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-4 py-2 text-xs font-medium"
              >
                Practice all {cards.length} cards
              </button>
            </div>
          ) : (
            <>
              {/* Card surface */}
              <button
                type="button"
                data-testid="flashcard-surface"
                onClick={() => setFlipped((f) => !f)}
                className="w-full text-left rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-6 min-h-[240px] flex flex-col justify-between gap-4 hover:border-[#1B5E63]/50 dark:hover:border-[#5EB5BC]/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#62605A] dark:text-[#9A968C]">
                  <span className="truncate font-medium">
                    {current.docTitle} · {SUBJECT_LABEL_MAP[current.subject]}
                  </span>
                  <span className="font-mono-tabular shrink-0">Page {current.page}</span>
                </div>

                <div className="space-y-3 my-auto">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1B5E63] dark:text-[#5EB5BC]">
                    {flipped ? 'Answer / Note' : current.kind === 'bookmark' ? 'Bookmark recall' : 'Prompt'}
                  </div>
                  <p className="text-base sm:text-lg font-medium text-[#1C1B18] dark:text-[#ECEAE4] leading-relaxed whitespace-pre-wrap">
                    {flipped ? current.answer : current.prompt}
                  </p>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#62605A] dark:text-[#9A968C]">
                  <span className="inline-flex items-center gap-1">
                    <RotateCw className="w-3 h-3" aria-hidden="true" />
                    {flipped ? 'Tap to hide answer' : 'Tap or press Space to reveal'}
                  </span>
                  <span className="capitalize">{current.kind}</span>
                </div>
              </button>

              {/* Controls */}
              {flipped ? (
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    data-testid="flashcard-rate-again"
                    onClick={() => handleRate('again')}
                    className="rounded-xl border border-[#B9382C]/35 bg-[#B9382C]/8 hover:bg-[#B9382C]/15 py-2.5 text-center transition-colors"
                  >
                    <div className="text-xs font-semibold text-[#8C2820] dark:text-[#F5A8A1]">Again</div>
                    <div className="text-[10px] text-[#62605A] dark:text-[#9A968C]">Retry</div>
                  </button>
                  <button
                    type="button"
                    data-testid="flashcard-rate-hard"
                    onClick={() => handleRate('hard')}
                    className="rounded-xl border border-[#E5B567]/55 bg-[#FDF7EB] dark:bg-[#2A2316] hover:opacity-90 py-2.5 text-center transition-opacity"
                  >
                    <div className="text-xs font-semibold text-[#9A5B13] dark:text-[#E5B567]">Hard</div>
                    <div className="text-[10px] text-[#62605A] dark:text-[#9A968C]">1d</div>
                  </button>
                  <button
                    type="button"
                    data-testid="flashcard-rate-good"
                    onClick={() => handleRate('good')}
                    className="rounded-xl border border-[#1B5E63]/35 bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15 hover:opacity-90 py-2.5 text-center transition-opacity"
                  >
                    <div className="text-xs font-semibold text-[#1B5E63] dark:text-[#5EB5BC]">Good</div>
                    <div className="text-[10px] text-[#62605A] dark:text-[#9A968C]">Next</div>
                  </button>
                  <button
                    type="button"
                    data-testid="flashcard-rate-easy"
                    onClick={() => handleRate('easy')}
                    className="rounded-xl border border-[#2F9E5D]/35 bg-[#2F9E5D]/10 hover:opacity-90 py-2.5 text-center transition-opacity"
                  >
                    <div className="text-xs font-semibold text-[#1E6B3E] dark:text-[#7CE0A6]">Easy</div>
                    <div className="text-[10px] text-[#62605A] dark:text-[#9A968C]">4d+</div>
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenPage(current.docId, current.page, current.annotationId);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-2 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63]"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Open page {current.page}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSkip}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3 py-2 text-xs font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
                    >
                      Skip
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipped(true)}
                      className="rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-4 py-2 text-xs font-medium"
                    >
                      Show answer
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

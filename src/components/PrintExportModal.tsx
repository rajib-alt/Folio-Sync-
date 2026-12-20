import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Printer, X } from 'lucide-react';
import type { AnnotationRecord, PdfDocumentMeta } from '../types';
import { parsePageRange } from '../utils/pageRange';
import { exportAnnotatedPdfRange } from '../services/pdfEngine';

interface PrintExportModalProps {
  open: boolean;
  doc: PdfDocumentMeta | null;
  blob: Blob | null;
  annotations: AnnotationRecord[];
  onClose: () => void;
}

export function PrintExportModal({ open, doc, blob, annotations, onClose }: PrintExportModalProps) {
  const [rangeInput, setRangeInput] = useState('1-4');
  const [includeHighlights, setIncludeHighlights] = useState(true);
  const [includeInk, setIncludeInk] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [includeNotesSummaryPage, setIncludeNotesSummaryPage] = useState(true);
  const [busyMode, setBusyMode] = useState<'download' | 'print' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open && doc) {
      const end = Math.min(doc.pageCount, Math.max(2, Math.min(5, doc.pageCount)));
      setRangeInput(doc.pageCount <= 1 ? '1' : `1-${end}`);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [open, doc]);

  const parsed = useMemo(() => {
    if (!doc) return { pages: [], error: null, summary: '0 pages' };
    return parsePageRange(rangeInput, doc.pageCount);
  }, [rangeInput, doc]);

  const matchingNotesCount = useMemo(() => {
    if (!doc || parsed.error) return 0;
    const set = new Set(parsed.pages);
    return annotations.filter(
      (a) => !a.deleted && a.docId === doc.id && set.has(a.page) && (a.content || a.title || a.type === 'note')
    ).length;
  }, [annotations, doc, parsed]);

  if (!open || !doc) return null;

  const runExport = async (mode: 'download' | 'print') => {
    if (!blob) {
      setErrorMsg('Download this PDF offline before printing or exporting pages.');
      return;
    }
    if (parsed.error || parsed.pages.length === 0) {
      setErrorMsg(parsed.error || 'Enter a valid page range.');
      return;
    }
    setBusyMode(mode);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const result = await exportAnnotatedPdfRange({
        sourceBlob: blob,
        docTitle: doc.title,
        annotations: annotations.filter((a) => a.docId === doc.id),
        options: {
          rangeInput,
          includeHighlights,
          includeInk,
          includeNotes,
          includeNotesSummaryPage,
          mode,
        },
      });

      const url = URL.createObjectURL(result.blob);
      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = url;
        a.download = result.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setSuccessMsg(
          `Exported ${result.exportedPages} page${result.exportedPages === 1 ? '' : 's'}${
            result.summaryPages > 0 ? ` + ${result.summaryPages} notes sheet` : ''
          } as ${result.fileName}.`
        );
      } else {
        // Print using hidden same-origin blob iframe (never blocked by popup blockers)
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.src = url;
        document.body.appendChild(iframe);
        iframe.onload = () => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch {
            // Fallback message if mobile browser restricts iframe PDF print
            setSuccessMsg('Prepared annotated PDF. Use Export PDF if your mobile browser blocks inline printing.');
          }
          setTimeout(() => {
            iframe.remove();
            URL.revokeObjectURL(url);
          }, 30000);
        };
        setSuccessMsg(`Prepared ${result.exportedPages} annotated page${result.exportedPages === 1 ? '' : 's'} for printing.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="print-export-title"
        className="w-full max-w-lg rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] shadow-xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="print-export-title"
              className="font-display text-xl font-semibold text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              Print or export pages
            </h2>
            <p className="mt-1 text-xs text-[#62605A] dark:text-[#9A968C]">
              {doc.title} · {doc.pageCount} total pages
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close print and export dialog"
            className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="export-page-range"
            className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4]"
          >
            Page range
          </label>
          <input
            id="export-page-range"
            type="text"
            value={rangeInput}
            onChange={(e) => setRangeInput(e.target.value)}
            placeholder="e.g. 10-20 or 1, 3, 5-8 or all"
            className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3.5 py-2.5 text-sm font-mono-tabular text-[#1C1B18] dark:text-[#ECEAE4]"
          />
          {parsed.error ? (
            <p className="text-xs text-[#B9382C] dark:text-[#F08A80]">{parsed.error}</p>
          ) : (
            <p className="text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
              Selected: {parsed.summary}
              {includeNotesSummaryPage && matchingNotesCount > 0
                ? ` · + notes sheet (${matchingNotesCount} item${matchingNotesCount === 1 ? '' : 's'})`
                : ''}
            </p>
          )}
        </div>

        <fieldset className="space-y-2.5 pt-2 border-t border-[#E5E3DC] dark:border-[#2E2C28]">
          <legend className="text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
            Burn onto exported PDF
          </legend>
          <label className="flex items-center gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
            <input
              type="checkbox"
              checked={includeHighlights}
              onChange={(e) => setIncludeHighlights(e.target.checked)}
              className="rounded border-[#C9C6BC] text-[#1B5E63] accent-[#1B5E63]"
            />
            Rectangle highlights
          </label>
          <label className="flex items-center gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
            <input
              type="checkbox"
              checked={includeInk}
              onChange={(e) => setIncludeInk(e.target.checked)}
              className="rounded border-[#C9C6BC] text-[#1B5E63] accent-[#1B5E63]"
            />
            Freehand ink marks
          </label>
          <label className="flex items-center gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={(e) => setIncludeNotes(e.target.checked)}
              className="rounded border-[#C9C6BC] text-[#1B5E63] accent-[#1B5E63]"
            />
            Numbered note pins on pages
          </label>
          <label className="flex items-center gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
            <input
              type="checkbox"
              checked={includeNotesSummaryPage}
              onChange={(e) => setIncludeNotesSummaryPage(e.target.checked)}
              className="rounded border-[#C9C6BC] text-[#1B5E63] accent-[#1B5E63]"
            />
            Append printable notes summary sheet
          </label>
        </fieldset>

        {errorMsg && (
          <p className="text-xs text-[#B9382C] dark:text-[#F08A80]">{errorMsg}</p>
        )}
        {successMsg && (
          <p className="text-xs text-[#1B5E63] dark:text-[#5EB5BC]">{successMsg}</p>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busyMode !== null || Boolean(parsed.error)}
            onClick={() => runExport('print')}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-4 py-2.5 text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-50 transition-colors min-h-[44px]"
          >
            {busyMode === 'print' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            Print range
          </button>
          <button
            type="button"
            disabled={busyMode !== null || Boolean(parsed.error)}
            onClick={() => runExport('download')}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-4 py-2.5 text-sm font-medium disabled:opacity-50 transition-colors min-h-[44px]"
          >
            {busyMode === 'download' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Export annotated PDF
          </button>
        </div>
      </div>
    </div>
  );
}

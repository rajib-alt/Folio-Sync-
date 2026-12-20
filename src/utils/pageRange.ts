export interface ParsedPageRange {
  pages: number[];
  error: string | null;
  summary: string;
}

/**
 * Parses human page range strings like "10-20", "1, 3, 10-15", or "all"
 * into a deduplicated, ascending array of 1-indexed page numbers.
 */
export function parsePageRange(input: string, totalPages: number): ParsedPageRange {
  const safeTotal = Math.max(0, Math.floor(totalPages));
  if (safeTotal === 0) {
    return { pages: [], error: 'Document has no pages.', summary: '0 pages' };
  }

  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === 'all') {
    const all = Array.from({ length: safeTotal }, (_, i) => i + 1);
    return { pages: all, error: null, summary: `${all.length} page${all.length === 1 ? '' : 's'} (1–${safeTotal})` };
  }

  const pageSet = new Set<number>();
  const tokens = trimmed.split(',').map((t) => t.trim()).filter(Boolean);

  if (tokens.length === 0) {
    return { pages: [], error: 'Enter a page range such as 10-20 or 1, 4, 8-12.', summary: '0 pages' };
  }

  for (const token of tokens) {
    const rangeMatch = token.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (start < 1 || end < 1) {
        return { pages: [], error: `Page numbers must start at 1 (got "${token}").`, summary: 'Invalid range' };
      }
      if (start > end) {
        return { pages: [], error: `Range start cannot exceed end ("${token}").`, summary: 'Invalid range' };
      }
      if (start > safeTotal) {
        return { pages: [], error: `Page ${start} exceeds document length (${safeTotal} pages).`, summary: 'Out of bounds' };
      }
      const clampedEnd = Math.min(end, safeTotal);
      for (let p = start; p <= clampedEnd; p++) {
        pageSet.add(p);
      }
      continue;
    }

    const singleMatch = token.match(/^(\d+)$/);
    if (singleMatch) {
      const page = Number.parseInt(singleMatch[1], 10);
      if (page < 1 || page > safeTotal) {
        return {
          pages: [],
          error: `Page ${page} is outside this document (1–${safeTotal}).`,
          summary: 'Out of bounds',
        };
      }
      pageSet.add(page);
      continue;
    }

    return {
      pages: [],
      error: `Could not parse "${token}". Use formats like 10-20 or 1, 3, 5-8.`,
      summary: 'Invalid format',
    };
  }

  const pages = Array.from(pageSet).sort((a, b) => a - b);
  return {
    pages,
    error: null,
    summary: formatCompactRange(pages),
  };
}

/** Formats sorted page array into compact display string, e.g. "3 pages (2–4)" */
export function formatCompactRange(pages: number[]): string {
  if (pages.length === 0) return '0 pages';
  const sorted = [...pages].sort((a, b) => a - b);
  const runs: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
      continue;
    }
    runs.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = curr;
    prev = curr;
  }
  runs.push(start === prev ? `${start}` : `${start}–${prev}`);
  const label = `${sorted.length} page${sorted.length === 1 ? '' : 's'}`;
  return `${label} (${runs.join(', ')})`;
}

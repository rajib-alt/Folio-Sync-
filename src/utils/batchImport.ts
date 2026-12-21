export interface ImportCandidateFile {
  name: string;
  type?: string;
  webkitRelativePath?: string;
}

export interface BatchImportProgress {
  current: number;
  total: number;
  currentFileName: string;
  folderName: string | null;
}

export interface BatchImportSummaryInput {
  imported: number;
  updated: number;
  failed: number;
  skipped: number;
  folderName?: string | null;
}

export function isPdfFile(file: ImportCandidateFile): boolean {
  const baseName = file.name.trim();
  if (!baseName) return false;
  // Skip hidden macOS AppleDouble / metadata sidecar files (e.g. ._chapter1.pdf)
  if (baseName.startsWith('._')) return false;
  if (file.type === 'application/pdf') return true;
  return baseName.toLowerCase().endsWith('.pdf');
}

export function extractFolderDisplayName(files: ImportCandidateFile[]): string | null {
  for (const file of files) {
    const rel = (file.webkitRelativePath || '').trim();
    if (!rel) continue;
    const segments = rel.split('/').filter(Boolean);
    if (segments.length >= 2) {
      return segments[0];
    }
  }
  return null;
}

export function filterAndSortPdfFiles<T extends ImportCandidateFile>(
  files: Iterable<T>
): { pdfs: T[]; skippedCount: number; folderName: string | null } {
  const all = Array.from(files);
  const pdfs: T[] = [];
  let skippedCount = 0;

  for (const file of all) {
    if (isPdfFile(file)) {
      pdfs.push(file);
    } else {
      skippedCount++;
    }
  }

  pdfs.sort((a, b) => {
    const keyA = (a.webkitRelativePath || a.name).toLowerCase();
    const keyB = (b.webkitRelativePath || b.name).toLowerCase();
    return keyA.localeCompare(keyB, undefined, { numeric: true, sensitivity: 'base' });
  });

  return {
    pdfs,
    skippedCount,
    folderName: extractFolderDisplayName(all),
  };
}

export function formatBatchImportSummary(stats: BatchImportSummaryInput): string {
  const { imported, updated, failed, skipped, folderName } = stats;
  const totalSaved = imported + updated;
  const scope = folderName ? ` from “${folderName}”` : '';

  if (totalSaved === 0 && failed > 0) {
    return `Could not import ${failed} PDF${failed === 1 ? '' : 's'}${scope}.`;
  }
  if (totalSaved === 0) {
    return folderName
      ? `No PDF files found inside “${folderName}”.`
      : 'Select one or more PDF files.';
  }

  const parts: string[] = [];
  if (imported > 0) {
    parts.push(`Imported ${imported} PDF${imported === 1 ? '' : 's'}${scope} offline`);
  }
  if (updated > 0) {
    parts.push(
      imported > 0
        ? `${updated} already in library refreshed`
        : `Refreshed ${updated} existing PDF${updated === 1 ? '' : 's'}${scope} offline`
    );
  }
  if (failed > 0) {
    parts.push(`${failed} failed`);
  }

  let message = `${parts.join(' · ')}.`;
  if (skipped > 0) {
    message += ` (${skipped} non-PDF skipped)`;
  }
  return message;
}

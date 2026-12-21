export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, exp);
  const precision = exp === 0 ? 0 : value >= 100 ? 0 : 1;
  return `${value.toFixed(precision)} ${units[exp]}`;
}

export function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return 'Never';
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function hashFileQuick(blob: Blob): Promise<string> {
  // Fast fingerprint for very heavy PDFs (400MB+): hash header + middle + tail + size
  // Avoids reading the entire 400MB into RAM just to compute an ID on Android phones.
  const sliceSize = 1024 * 64; // 64KB samples
  const size = blob.size;
  const parts: ArrayBuffer[] = [];
  parts.push(await blob.slice(0, Math.min(sliceSize, size)).arrayBuffer());
  if (size > sliceSize * 2) {
    const mid = Math.floor(size / 2 - sliceSize / 2);
    parts.push(await blob.slice(mid, mid + sliceSize).arrayBuffer());
  }
  if (size > sliceSize) {
    parts.push(await blob.slice(Math.max(0, size - sliceSize), size).arrayBuffer());
  }
  const encoder = new TextEncoder();
  const sizeBuf = encoder.encode(`size:${size}`);
  const totalLen = parts.reduce((sum, p) => sum + p.byteLength, sizeBuf.byteLength);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const p of parts) {
    merged.set(new Uint8Array(p), offset);
    offset += p.byteLength;
  }
  merged.set(sizeBuf, offset);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', merged);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 16);
  }
  // Deterministic fallback hash
  let h = 2166136261;
  for (let i = 0; i < merged.length; i++) {
    h ^= merged[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function buildGitHubPagesWorkflow(_pagesRepoName?: string): string {
  return `name: Deploy FolioSync to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  build-and-deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Install dependencies
        run: |
          if [ -f package-lock.json ]; then
            npm ci
          else
            npm install
          fi
      - name: Build static site
        run: npm run build
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
`;
}

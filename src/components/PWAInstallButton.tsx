import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-2 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] dark:hover:border-[#5EB5BC] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-2 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Install App
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              className="w-full max-w-sm rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <h2 id="ios-install-title" className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                  Add to Home Screen
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1 rounded-md text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-[#62605A] dark:text-[#9A968C] list-decimal list-inside leading-relaxed">
                <li>Tap the Share button in Safari.</li>
                <li>Choose <span className="font-medium text-[#1C1B18] dark:text-[#ECEAE4]">Add to Home Screen</span>.</li>
                <li>Launch FolioSync offline anytime from your home screen.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white py-2.5 text-sm font-medium transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

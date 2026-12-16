import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  showUnavailableHint?: boolean;
}

export function PWAInstallButton({
  compact = false,
  showUnavailableHint = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (!showUnavailableHint) return null;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
        <Smartphone className="w-4 h-4" />
        Installed on this device
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'w-full min-h-[40px] px-3 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity'
            : 'min-h-[42px] px-4 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        Install Loop App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors'
              : 'min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors'
          }
        >
          <Download className="w-4 h-4 shrink-0" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          >
            <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 space-y-3 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 id="ios-install-title" className="font-display text-base font-bold">
                  Install Loop on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="min-w-[38px] min-h-[38px] rounded-xl inline-flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-zinc-600 dark:text-zinc-300 space-y-2 leading-relaxed list-decimal list-inside">
                <li>
                  Tap the <strong>Share</strong> button in your Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[42px] rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (!showUnavailableHint) return null;

  return (
    <span className="text-xs text-zinc-500">
      Open Loop in Android Chrome or Edge and tap <strong>Install app</strong> in the browser menu.
    </span>
  );
}

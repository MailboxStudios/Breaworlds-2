import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="game-btn px-2.5 py-1 rounded-[3px] text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center gap-1 text-emerald-200 border-emerald-700"
      >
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
          className="game-btn px-2.5 py-1 rounded-[3px] text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center"
        >
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="game-panel w-full max-w-sm p-5 space-y-3">
              <h3 className="text-lg font-bold text-[#f3df8a]">Install on iPhone / iPad</h3>
              <p className="text-sm text-gray-200 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="game-btn w-full h-10 rounded-[3px] text-sm font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

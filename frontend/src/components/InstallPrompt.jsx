import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Share, SquarePlus, EllipsisVertical, Download } from 'lucide-react';

// "Install ViMusic" bottom sheet for phone visitors.
//
// Android Chrome / Edge / Samsung Internet fire `beforeinstallprompt` once the
// manifest (public/manifest.webmanifest) checks out; keeping that event lets
// the Install button open the browser's own install dialog. iPhone browsers
// have no such event, so there the sheet shows the Share → Add to Home Screen
// steps instead, and Firefox on Android gets its menu steps.
//
// Never shown on desktop, inside the installed app, or for 14 days after
// "Not now".

const SHOW_AFTER_MS = 4000;
const DISMISSED_KEY = 'vimusic.installPrompt.dismissedAt';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

// The event can fire before React has mounted anything, so it is caught at
// module load and handed to the component when it subscribes.
let deferredPrompt = null;
const subscribers = new Set();
const notify = () => subscribers.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Stops Chrome's own "Add to Home screen" mini bar; this sheet replaces it.
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });
}

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
// iPadOS reports itself as a Mac; the touch points give it away.
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const isMobile = isIOS || isAndroid || navigator.userAgentData?.mobile === true;
const isAndroidFirefox = isAndroid && /Firefox/i.test(ua);
// In-app browsers (Instagram, Facebook, LINE) can't add to the home screen.
const isInAppBrowser = /FBAN|FBAV|Instagram|Line\//i.test(ua);

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  window.matchMedia('(display-mode: minimal-ui)').matches ||
  navigator.standalone === true;

const recentlyDismissed = () => {
  const at = Number(localStorage.getItem(DISMISSED_KEY) || 0);
  return Date.now() - at < SNOOZE_MS;
};

const snooze = () => localStorage.setItem(DISMISSED_KEY, String(Date.now()));

const Step = ({ n, children }) => (
  <li className="flex items-center gap-3 text-sm text-gray-200">
    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gray-700 text-xs font-semibold text-gray-300 flex items-center justify-center">
      {n}
    </span>
    <span className="flex flex-wrap items-center gap-1.5">{children}</span>
  </li>
);

const Chip = ({ children }) => (
  <span className="inline-flex items-center justify-center w-7 h-7 rounded-[0.5rem] bg-gray-700 text-cyan-300">
    {children}
  </span>
);

const InstallPrompt = () => {
  const [eligible] = useState(() => isMobile && !isInAppBrowser && !isStandalone() && !recentlyDismissed());
  const [delayDone, setDelayDone] = useState(false);
  const [hasNativePrompt, setHasNativePrompt] = useState(() => !!deferredPrompt);
  const [closed, setClosed] = useState(false);
  const sheetRef = useRef(null);

  useEffect(() => {
    if (!eligible) return;
    const timer = setTimeout(() => setDelayDone(true), SHOW_AFTER_MS);
    const update = () => {
      setHasNativePrompt(!!deferredPrompt);
      if (isStandalone()) setClosed(true);
    };
    subscribers.add(update);
    update();
    return () => {
      clearTimeout(timer);
      subscribers.delete(update);
    };
  }, [eligible]);

  const mode = hasNativePrompt ? 'native' : isIOS ? 'ios' : isAndroidFirefox ? 'menu' : null;
  const visible = eligible && delayDone && !closed && mode !== null;

  const dismiss = useCallback(() => {
    snooze();
    setClosed(true);
  }, []);

  const install = useCallback(async () => {
    const prompt = deferredPrompt;
    if (!prompt) return;
    // A prompt event can only be used once.
    deferredPrompt = null;
    setClosed(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice?.outcome !== 'accepted') snooze();
    } catch (error) {
      console.error('Install prompt failed:', error);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, dismiss]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:p-6">
      <div
        className="absolute inset-0 bg-black/60 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
        onClick={dismiss}
        aria-hidden="true"
      />

      <div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-prompt-title"
        className="relative w-full max-w-md bg-gray-800 border border-gray-700 border-b-0 sm:border-b rounded-t-2xl sm:rounded-2xl shadow-2xl outline-none px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]
          motion-safe:animate-in motion-safe:slide-in-from-bottom motion-safe:duration-300"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-600" aria-hidden="true" />

        <button
          onClick={dismiss}
          aria-label="Close"
          className="absolute top-3 right-3 p-1.5 rounded-full text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
        >
          <X size={20} />
        </button>

        <div className="flex items-center gap-4">
          <img
            src="/icons/icon-192.png"
            alt=""
            width="56"
            height="56"
            className="w-14 h-14 rounded-2xl shadow-lg shadow-green-500/20"
          />
          <div className="min-w-0">
            <h2 id="install-prompt-title" className="text-lg font-bold text-white">
              Install{' '}
              <span className="bg-gradient-to-r from-green-400 via-cyan-400 to-purple-500 bg-clip-text text-transparent">
                ViMusic
              </span>
            </h2>
            <p className="text-sm text-gray-400">Free, right on your home screen</p>
          </div>
        </div>

        <p className="mt-4 text-sm text-gray-300 leading-relaxed">
          Opens full screen like an app, without the browser bars, one tap away.
        </p>

        {mode === 'ios' && (
          <ol className="mt-4 space-y-3">
            <Step n={1}>
              Tap <Chip><Share size={16} /></Chip> <span className="font-medium">Share</span> in the browser bar
            </Step>
            <Step n={2}>
              Choose <Chip><SquarePlus size={16} /></Chip>
              <span className="font-medium">Add to Home Screen</span>
            </Step>
          </ol>
        )}

        {mode === 'menu' && (
          <ol className="mt-4 space-y-3">
            <Step n={1}>
              Open the browser menu <Chip><EllipsisVertical size={16} /></Chip>
            </Step>
            <Step n={2}>
              Tap <span className="font-medium">Install</span> or <span className="font-medium">Add to Home screen</span>
            </Step>
          </ol>
        )}

        <div className="mt-5 flex gap-3">
          {mode === 'native' ? (
            <>
              <button
                onClick={dismiss}
                className="flex-1 px-4 py-2.5 bg-gray-700 hover:bg-gray-600 text-white rounded-xl transition-colors font-medium"
              >
                Not now
              </button>
              <button
                onClick={install}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl transition-colors font-medium"
              >
                <Download size={18} />
                Install
              </button>
            </>
          ) : (
            <button
              onClick={dismiss}
              className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl transition-colors font-medium"
            >
              Got it
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default InstallPrompt;

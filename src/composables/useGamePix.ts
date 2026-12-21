import { ref } from 'vue';

interface GamePixAdsApi {
  interstitial?: () => Promise<unknown> | unknown;
  reward?: () => Promise<unknown> | unknown;
}

interface GamePixLifecycleApi {
  loading?: (percentage: number) => void;
  loaded?: () => Promise<unknown> | unknown;
  gameStart?: () => void;
}

interface GamePixEventsApi {
  on?: (event: 'pause' | 'resume' | string, handler: () => void) => void;
}

declare global {
  interface Window {
    GamePixConfig?: {
      lifecycle?: 'manual' | 'auto';
    };
    GamePix?: {
      init?: (config?: Record<string, unknown>) => void;
      gameReady?: () => void;
      happyMoment?: (type?: string) => void;
      interstitialAd?: () => Promise<unknown> | unknown;
      ads?: GamePixAdsApi;
      lifecycle?: GamePixLifecycleApi;
      events?: GamePixEventsApi;
    };
  }
}

const HAPPY_MOMENT_COOLDOWN_MS = 10_000;

export function useGamePix() {
  const isReady = ref(false);
  const isAdPlaying = ref(false);

  let activeAdPromise: Promise<void> | null = null;
  let disposed = false;
  let eventsBound = false;
  let lastHappyMomentAt = 0;

  let currentOnPause: (() => void) | undefined;
  let currentOnResume: (() => void) | undefined;

  function bindHostEvents(): void {
    if (eventsBound || typeof window === 'undefined') return;
    const on = window.GamePix?.events?.on;
    if (!on) return;

    try {
      on('pause', () => {
        if (disposed) return;
        isAdPlaying.value = true;
        currentOnPause?.();
      });

      on('resume', () => {
        if (disposed) return;
        if (!activeAdPromise) {
          isAdPlaying.value = false;
        }
        currentOnResume?.();
      });

      eventsBound = true;
    } catch {
      // Ignora fora do host oficial
    }
  }

  function reportLoading(percentage: number): void {
    if (disposed || typeof window === 'undefined') return;
    const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
    try {
      window.GamePix?.lifecycle?.loading?.(clamped);
    } catch {
      // Ignora fora do host oficial
    }
  }

  async function init(
    gameId?: string,
    onHostPause?: () => void,
    onHostResume?: () => void,
  ): Promise<void> {
    disposed = false;
    currentOnPause = onHostPause;
    currentOnResume = onHostResume;

    if (typeof window === 'undefined') return;
    const sdk = window.GamePix;
    if (!sdk) return;

    try {
      bindHostEvents();
      sdk.init?.(gameId ? { gameId } : undefined);
      sdk.lifecycle?.loading?.(100);

      if (sdk.lifecycle?.loaded) {
        await sdk.lifecycle.loaded();
      } else {
        sdk.gameReady?.();
      }

      if (!disposed) {
        isReady.value = true;
      }
    } catch {
      // Não quebra o jogo fora do portal
    }
  }

  function notifyGameStart(): void {
    if (disposed || !isReady.value || typeof window === 'undefined') return;
    try {
      window.GamePix?.lifecycle?.gameStart?.();
    } catch {
      // Ignora fora do host oficial
    }
  }

  function notifyHappyMoment(type = 'level_complete'): void {
    if (disposed || !isReady.value || typeof window === 'undefined') return;
    const now = Date.now();
    if (now - lastHappyMomentAt < HAPPY_MOMENT_COOLDOWN_MS) return;

    lastHappyMomentAt = now;
    try {
      window.GamePix?.happyMoment?.(type);
    } catch {
      // Ignora fora do host oficial
    }
  }

  async function showInterstitial(onPause?: () => void, onResume?: () => void): Promise<void> {
    if (disposed) return;
    if (activeAdPromise) return activeAdPromise;

    const sdk = window.GamePix;
    const hasModernAd = typeof sdk?.ads?.interstitial === 'function';
    const adTarget = hasModernAd ? sdk.ads : sdk;
    const adFn = hasModernAd ? sdk?.ads?.interstitial : sdk?.interstitialAd;

    if (!adFn || !adTarget) return;

    isAdPlaying.value = true;
    onPause?.();

    activeAdPromise = (async () => {
      try {
        await adFn.call(adTarget);
      } catch {
        // Evita travar a transição se o SDK rejeitar
      } finally {
        activeAdPromise = null;
        if (!disposed) {
          isAdPlaying.value = false;
          onResume?.();
        }
      }
    })();

    return activeAdPromise;
  }

  function dispose(): void {
    disposed = true;
    currentOnPause = undefined;
    currentOnResume = undefined;
    isReady.value = false;
    isAdPlaying.value = false;
    activeAdPromise = null;
  }

  return {
    isReady,
    isAdPlaying,
    reportLoading,
    init,
    notifyGameStart,
    notifyHappyMoment,
    showInterstitial,
    dispose,
  };
}

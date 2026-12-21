import { ref } from 'vue';

declare global {
  interface Window {
    GamePix?: {
      init?: (config?: Record<string, unknown>) => void;
      gameReady?: () => void;
      happyMoment?: () => void;
      interstitialAd?: () => Promise<unknown> | unknown;
      rewardedAd?: () => Promise<{ reward?: boolean } | unknown> | unknown;
      pause?: () => void;
      resume?: () => void;
    };
  }
}

export function useGamePix() {
  const isReady = ref(false);
  const isAdPlaying = ref(false);
  let activeAdPromise: Promise<void> | null = null;
  let disposed = false;

  function init(gameId?: string): void {
    if (disposed || typeof window === 'undefined') return;
    const sdk = window.GamePix;
    if (!sdk) return;

    try {
      sdk.init?.(gameId ? { gameId } : undefined);
      sdk.gameReady?.();
      isReady.value = true;
    } catch {
      // Não quebra o jogo se o SDK falhar fora do portal
    }
  }

  function notifyHappyMoment(): void {
    if (disposed || !isReady.value || typeof window === 'undefined') return;
    try {
      window.GamePix?.happyMoment?.();
    } catch {
      // Ignora falhas silenciosas fora do iframe oficial
    }
  }

  async function showInterstitial(onPause?: () => void, onResume?: () => void): Promise<void> {
    if (disposed) return;
    if (activeAdPromise) return activeAdPromise;
    const fn = window.GamePix?.interstitialAd;
    if (!fn) return;

    isAdPlaying.value = true;
    onPause?.();

    activeAdPromise = (async () => {
      try {
        await fn();
      } catch {
        // Evita travar a troca de nível se o SDK rejeitar a promise
      } finally {
        activeAdPromise = null;
        if (disposed) return;
        isAdPlaying.value = false;
        onResume?.();
      }
    })();

    return activeAdPromise;
  }

  function dispose(): void {
    disposed = true;
    isReady.value = false;
    isAdPlaying.value = false;
    activeAdPromise = null;
  }

  return {
    isReady,
    isAdPlaying,
    init,
    notifyHappyMoment,
    showInterstitial,
    dispose,
  };
}

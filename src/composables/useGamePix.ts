import { ref } from 'vue';

export interface GamePixRewardResult {
  reward?: boolean;
  success?: boolean;
  shown?: boolean;
}

export type GamePixAdResult = boolean | void | GamePixRewardResult | Record<string, unknown>;

export interface GamePixSdkApi {
  gameLoading?: (progress: number) => void;
  loaded?: () => Promise<GamePixAdResult> | GamePixAdResult;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  updateScore?: (score: number) => void;
  updateLevel?: (level: number) => void;
  happyMoment?: (type?: string) => void;
  interstitialAd?: () => Promise<GamePixAdResult> | GamePixAdResult;
  rewardAd?: () => Promise<GamePixAdResult> | GamePixAdResult;
  events?: {
    on?: (event: 'pause' | 'resume', callback: () => void) => void;
    off?: (event: 'pause' | 'resume', callback: () => void) => void;
  };
}

declare global {
  interface Window {
    GamePix?: GamePixSdkApi;
    gpx?: () => GamePixSdkApi;
  }
}

export interface UseGamePixOptions {
  onPauseForAd?: () => void;
  onResumeAfterAd?: () => void;
  onAdMute?: (muted: boolean) => void;
  interstitialCooldownMs?: number;
  rewardedCooldownMs?: number;
  happyMomentCooldownMs?: number;
  adTimeoutMs?: number;
  debug?: boolean;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    Promise.resolve(promise)
      .then((value) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      });
  });
}

export function useGamePix(options: UseGamePixOptions = {}) {
  const isShowingAd = ref(false);
  const adNotice = ref<'not_ready' | 'cooldown' | null>(null);

  const interstitialCooldownMs = options.interstitialCooldownMs ?? 45_000;
  const rewardedCooldownMs = options.rewardedCooldownMs ?? 3_000;
  const happyMomentCooldownMs = options.happyMomentCooldownMs ?? 10_000;
  const adTimeoutMs = options.adTimeoutMs ?? 15_000;
  const debug = options.debug ?? false;

  let disposed = false;
  let loadedSent = false;
  let gameplayActive = false;
  let lastProgressSent = 100;
  let lastScore: number | null = null;
  let lastLevel: number | null = null;
  let lastInterstitialAt = 0;
  let lastRewardedAttemptAt = 0;
  let lastHappyMomentAt = 0;
  let activeAdPromise: Promise<GamePixAdResult | null> | null = null;
  let waitTimer: number | null = null;
  let boundSdkEvents: GamePixSdkApi['events'] | null = null;

  function log(msg: string, extra?: unknown): void {
    if (!debug || typeof console === 'undefined') return;
    if (extra !== undefined) console.debug(`[useGamePix] ${msg}`, extra);
    else console.debug(`[useGamePix] ${msg}`);
  }

  function sdk(): GamePixSdkApi | undefined {
    if (typeof window === 'undefined') return undefined;
    try {
      return typeof window.gpx === 'function' ? window.gpx() : window.GamePix;
    } catch {
      return undefined;
    }
  }

  function clearWaitTimer(): void {
    if (waitTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(waitTimer);
      waitTimer = null;
    }
  }

  const handleSdkPause = (): void => {
    if (disposed) return;
    options.onAdMute?.(true);
    options.onPauseForAd?.();
  };

  const handleSdkResume = (): void => {
    if (disposed) return;
    options.onResumeAfterAd?.();
    if (!isShowingAd.value && (typeof document === 'undefined' || !document.hidden)) {
      options.onAdMute?.(false);
    }
  };

  function bindSdkEvents(api: GamePixSdkApi): void {
    const events = api.events;
    if (!events?.on || boundSdkEvents === events) return;

    unbindSdkEvents();
    try {
      events.on('pause', handleSdkPause);
      events.on('resume', handleSdkResume);
      boundSdkEvents = events;
    } catch {
      // Ignora fora do host oficial
    }
  }

  function unbindSdkEvents(): void {
    if (!boundSdkEvents?.off) {
      boundSdkEvents = null;
      return;
    }
    try {
      boundSdkEvents.off('pause', handleSdkPause);
      boundSdkEvents.off('resume', handleSdkResume);
    } catch {
      // Ignora fora do host oficial
    } finally {
      boundSdkEvents = null;
    }
  }

  function flushPendingSdk(api: GamePixSdkApi): void {
    if (disposed) return;

    bindSdkEvents(api);

    try {
      api.gameLoading?.(lastProgressSent);

      if (!loadedSent) {
        loadedSent = true;
        if (api.loaded) {
          void Promise.resolve(api.loaded()).catch(() => {
            loadedSent = false;
          });
        }
      }

      if (gameplayActive) {
        api.gameplayStart?.();
      }

      if (lastLevel !== null) {
        api.updateLevel?.(lastLevel);
      }

      if (lastScore !== null) {
        api.updateScore?.(lastScore);
      }
    } catch {
      // Ignora fora do host oficial
    }
  }

  function init(progress = 100): void {
    disposed = false;
    const safeProgress = Number.isFinite(progress) ? progress : 100;
    const clamped = Math.max(0, Math.min(100, Math.round(safeProgress)));
    lastProgressSent = clamped;

    const api = sdk();
    if (api) {
      flushPendingSdk(api);
      return;
    }

    log('SDK não encontrado no init; aguardando injeção no iframe');
    if (typeof window !== 'undefined' && waitTimer === null) {
      let attempts = 0;
      waitTimer = window.setInterval(() => {
        attempts += 1;
        const found = sdk();
        if (found) {
          flushPendingSdk(found);
          clearWaitTimer();
          return;
        }
        if (attempts >= 40) {
          clearWaitTimer();
        }
      }, 250);
    }
  }

  function resetSession(): void {
    gameplayActive = false;
    lastScore = null;
    lastLevel = null;
    adNotice.value = null;
  }

  function setGameplayActive(active: boolean): void {
    const api = sdk();
    if (disposed || gameplayActive === active) return;
    gameplayActive = active;

    if (!api) return;

    try {
      if (active) {
        api.gameplayStart?.();
      } else {
        api.gameplayStop?.();
      }
    } catch {
      // Ignora fora do host oficial
    }
  }

  function syncProgress(level: number, score: number): void {
    const api = sdk();
    if (disposed) return;

    const cleanLevel = Math.floor(level);
    const cleanScore = Math.floor(score);

    const levelChanged = Number.isFinite(cleanLevel) && cleanLevel !== lastLevel;
    const scoreChanged = Number.isFinite(cleanScore) && cleanScore !== lastScore;

    if (levelChanged) lastLevel = cleanLevel;
    if (scoreChanged) lastScore = cleanScore;

    if (!api) return;

    try {
      if (levelChanged) {
        api.updateLevel?.(cleanLevel);
      }
      if (scoreChanged) {
        api.updateScore?.(cleanScore);
      }
    } catch {
      // Ignora fora do host oficial
    }
  }

  function happyMoment(type = 'level_complete'): void {
    const api = sdk();
    if (disposed || !api) return;

    const now = Date.now();
    if (now - lastHappyMomentAt < happyMomentCooldownMs) return;
    lastHappyMomentAt = now;

    try {
      api.happyMoment?.(type);
    } catch {
      // Ignora fora do host oficial
    }
  }

  async function runAdLifecycle<T>(
    runner: (api: GamePixSdkApi) => Promise<GamePixAdResult> | GamePixAdResult,
    onResult: (raw: GamePixAdResult | null) => T,
    concurrentFallback: T,
  ): Promise<T> {
    const api = sdk();
    if (disposed || !api) return onResult(null);

    if (activeAdPromise) {
      log('Anúncio já em curso; a ignorar chamada concorrente');
      return concurrentFallback;
    }

    isShowingAd.value = true;
    const wasGameplayActive = gameplayActive;
    setGameplayActive(false);
    options.onAdMute?.(true);
    options.onPauseForAd?.();

    const promise = withTimeout(
      Promise.resolve().then(() => runner(api)),
      adTimeoutMs,
    );
    activeAdPromise = promise;

    try {
      const raw = await promise;
      return onResult(raw);
    } finally {
      activeAdPromise = null;
      if (!disposed) {
        isShowingAd.value = false;
        options.onResumeAfterAd?.();
        if (typeof document === 'undefined' || !document.hidden) {
          options.onAdMute?.(false);
        }
        if (wasGameplayActive) {
          setGameplayActive(true);
        }
      } else {
        options.onAdMute?.(false);
      }
    }
  }

  async function showInterstitial(force = false): Promise<boolean> {
    const api = sdk();
    const adFn = api?.interstitialAd;
    if (disposed || !api || !adFn || isShowingAd.value) {
      log('Interstitial ignorado (sem SDK/método ou já exibindo)');
      return false;
    }

    const now = Date.now();
    if (!force && now - lastInterstitialAt < interstitialCooldownMs) {
      log('Interstitial em cooldown');
      return false;
    }

    const shown = await runAdLifecycle(
      (sdkApi) => sdkApi.interstitialAd?.(),
      (raw) => {
        log('Resultado interstitial:', raw);
        if (raw === null) return false;
        if (raw === undefined) return true;
        if (typeof raw === 'object') {
          const rec = raw as GamePixRewardResult;
          if (typeof rec.success === 'boolean') return rec.success;
          if (typeof rec.reward === 'boolean') return rec.reward;
          if (typeof rec.shown === 'boolean') return rec.shown;
          return true;
        }
        return Boolean(raw);
      },
      false,
    );

    if (shown) {
      lastInterstitialAt = Date.now();
    }
    return shown;
  }

  async function showRewarded(): Promise<boolean> {
    const api = sdk();
    const adFn = api?.rewardAd;
    if (disposed || !api || !adFn || isShowingAd.value) {
      log('Rewarded ignorado (sem SDK/método ou já exibindo)');
      adNotice.value = 'not_ready';
      return false;
    }

    const now = Date.now();
    if (now - lastRewardedAttemptAt < rewardedCooldownMs) {
      log('Rewarded em cooldown');
      adNotice.value = 'cooldown';
      return false;
    }
    lastRewardedAttemptAt = now;
    adNotice.value = null;

    const granted = await runAdLifecycle(
      (sdkApi) => sdkApi.rewardAd?.(),
      (raw) => {
        log('Resultado rewarded:', raw);
        if (raw === null || raw === undefined) return false;
        if (typeof raw === 'object') {
          const rec = raw as GamePixRewardResult;
          if (typeof rec.reward === 'boolean') return rec.reward;
          if (typeof rec.success === 'boolean') return rec.success;
          return false;
        }
        return Boolean(raw);
      },
      false,
    );

    if (!granted && !disposed) {
      adNotice.value = 'not_ready';
    }
    return granted;
  }

  function dispose(): void {
    disposed = true;
    clearWaitTimer();
    unbindSdkEvents();
    activeAdPromise = null;
    isShowingAd.value = false;
    adNotice.value = null;
    gameplayActive = false;
  }

  return {
    isShowingAd,
    adNotice,
    init,
    resetSession,
    setGameplayActive,
    syncProgress,
    happyMoment,
    showInterstitial,
    showRewarded,
    dispose,
  };
}

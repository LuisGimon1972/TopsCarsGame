import { ref } from 'vue';

export interface GamePixRewardResult {
  reward?: boolean;
  success?: boolean;
}

export interface GamePixSdkApi {
  gameLoading?: (progress: number) => void;
  loaded?: () => Promise<unknown> | unknown;
  gameReady?: () => void;
  gameAction?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  updateScore?: (score: number) => void;
  updateLevel?: (level: number) => void;
  happyMoment?: (type?: string) => void;
  interstitialAd?: () => Promise<unknown> | unknown;
  rewardAd?: () => Promise<unknown> | unknown;
  lifecycle?: {
    loading?: (progress: number) => void;
    loaded?: () => Promise<unknown> | unknown;
    gameStart?: () => void;
  };
  ads?: {
    interstitial?: () => Promise<unknown> | unknown;
    reward?: () => Promise<unknown> | unknown;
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
  let activeAdPromise: Promise<unknown> | null = null;
  let waitTimer: number | null = null;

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

  function flushPendingSdk(api: GamePixSdkApi): void {
    if (disposed) return;

    try {
      api.gameLoading?.(lastProgressSent);
      api.lifecycle?.loading?.(lastProgressSent);

      if (!loadedSent) {
        loadedSent = true;
        if (api.loaded) {
          void api.loaded();
        } else if (api.lifecycle?.loaded) {
          void api.lifecycle.loaded();
        } else {
          api.gameReady?.();
        }
      }

      if (gameplayActive) {
        api.gameplayStart?.();
        api.lifecycle?.gameStart?.();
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
    const clamped = Math.max(0, Math.min(100, Math.round(progress)));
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
        api.lifecycle?.gameStart?.();
        api.gameAction?.();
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
    runner: (api: GamePixSdkApi) => Promise<unknown> | unknown,
    onResult: (raw: unknown) => T,
  ): Promise<T> {
    const api = sdk();
    if (disposed || !api) return onResult(null);

    if (activeAdPromise) {
      const raw = await activeAdPromise;
      return onResult(raw);
    }

    isShowingAd.value = true;
    const wasGameplayActive = gameplayActive;
    setGameplayActive(false);
    options.onPauseForAd?.();
    options.onAdMute?.(true);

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
      options.onAdMute?.(false);
      if (!disposed) {
        options.onResumeAfterAd?.();
        isShowingAd.value = false;
        if (wasGameplayActive) {
          setGameplayActive(true);
        }
      }
    }
  }

  async function showInterstitial(force = false): Promise<boolean> {
    const api = sdk();
    const adFn = api?.interstitialAd ?? api?.ads?.interstitial;
    const adCtx = api?.interstitialAd ? api : api?.ads;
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
      () => adFn.call(adCtx),
      (raw) => {
        log('Resultado interstitial:', raw);
        if (raw === null) return false;
        if (raw === undefined) return true;
        if (typeof raw === 'object') {
          const rec = raw as GamePixRewardResult;
          if (typeof rec.success === 'boolean') return rec.success;
          if (typeof rec.reward === 'boolean') return rec.reward;
          return true;
        }
        return Boolean(raw);
      },
    );

    if (shown) {
      lastInterstitialAt = Date.now();
    }
    return shown;
  }

  async function showRewarded(): Promise<boolean> {
    const api = sdk();
    const adFn = api?.rewardAd ?? api?.ads?.reward;
    const adCtx = api?.rewardAd ? api : api?.ads;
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
      () => adFn.call(adCtx),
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
    );

    if (!granted && !disposed) {
      adNotice.value = 'not_ready';
    }
    return granted;
  }

  function dispose(): void {
    disposed = true;
    clearWaitTimer();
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

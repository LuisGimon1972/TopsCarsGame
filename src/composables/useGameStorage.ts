import { ref } from 'vue';
import type { CarId } from '../types/car.types';
import type { TestTrackResult } from '../types/testTrack.types';

const STORAGE_KEY = 'top_cars_evolution_progress_v1';

export interface StageProgress {
  passedQualification: boolean;
  bestTimeMs: number | null;
  bestCarId: CarId | null;
}

export type ProgressMap = Record<string, StageProgress>;

function createEmptyProgress(): StageProgress {
  return {
    passedQualification: false,
    bestTimeMs: null,
    bestCarId: null,
  };
}

function loadFromStorage(): ProgressMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as ProgressMap;
  } catch {
    return {};
  }
}

function saveToStorage(data: ProgressMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors or restricted private-browsing storage
  }
}

const progressMap = ref<ProgressMap>(loadFromStorage());

export function useGameStorage() {
  const isRaceUnlocked = (stageId: string): boolean => {
    return Boolean(progressMap.value[stageId]?.passedQualification);
  };

  const getStageProgress = (stageId: string): StageProgress => {
    const entry = progressMap.value[stageId];
    if (!entry) return createEmptyProgress();
    return {
      passedQualification: Boolean(entry.passedQualification),
      bestTimeMs: typeof entry.bestTimeMs === 'number' ? entry.bestTimeMs : null,
      bestCarId: entry.bestCarId ?? null,
    };
  };

  const recordTestTrackResult = (result: TestTrackResult): void => {
    const current = getStageProgress(result.stageId);
    const passedQualification = current.passedQualification || result.passed;

    let bestTimeMs = current.bestTimeMs;
    let bestCarId = current.bestCarId;

    if (result.passed && (bestTimeMs === null || result.elapsedTimeMs < bestTimeMs)) {
      bestTimeMs = result.elapsedTimeMs;
      bestCarId = result.carId;
    }

    progressMap.value = {
      ...progressMap.value,
      [result.stageId]: {
        passedQualification,
        bestTimeMs,
        bestCarId,
      },
    };

    saveToStorage(progressMap.value);
  };

  const resetProgress = (): void => {
    progressMap.value = {};
    saveToStorage({});
  };

  return {
    progressMap,
    isRaceUnlocked,
    getStageProgress,
    recordTestTrackResult,
    resetProgress,
  };
}

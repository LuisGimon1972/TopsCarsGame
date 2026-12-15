<template>
  <q-page class="bg-grey-9 text-white q-pa-md">
    <div class="q-mx-auto" style="max-width: 1120px">
      <div class="row items-center justify-between q-mb-md q-gutter-sm">
        <div>
          <div class="text-h5 text-weight-bold text-amber-4">
            Test Cars Evolution — {{ activeTrackConfig.title }}
          </div>
          <div class="text-caption text-grey-4">
            Nível {{ currentLevel }} (Teste Driver):
            <template v-if="currentLevel === 2">
              bata pelo menos 9 checkpoints e cruze a chegada dentro de
            </template>
            <template v-else> passe por todos os checkpoints e cruze a chegada dentro de </template>
            {{ (activeTrackConfig.targetTimeMs / 1000).toFixed(0) }}s (máx.
            {{ activeTrackConfig.maxCollisions }} colisões).
          </div>
        </div>

        <div class="row items-center q-gutter-sm">
          <q-btn-toggle
            v-model="currentLevel"
            unelevated
            dense
            toggle-color="amber-8"
            color="grey-8"
            text-color="white"
            :disable="testTrack.status.value === 'running' || loadingAtlases"
            :options="[
              { label: 'Nível 1', value: 1 },
              { label: 'Nível 2', value: 2 },
            ]"
            @update:model-value="handleSelectLevel"
          />

          <q-badge
            v-if="stageProgress.bestTimeMs !== null"
            color="amber-9"
            text-color="amber-2"
            class="q-pa-sm"
          >
            Recorde: {{ (stageProgress.bestTimeMs / 1000).toFixed(1) }}s
          </q-badge>
        </div>
      </div>

      <div class="q-mb-md">
        <CarSelectorBar
          :selected-car-id="selectedCarId"
          :disabled="testTrack.status.value === 'running'"
          @select="handleSelectCar"
        />
      </div>

      <div class="q-mb-md">
        <TestTrackHud
          :status="testTrack.status.value"
          :elapsed-time-ms="testTrack.elapsedTimeMs.value"
          :target-time-ms="activeTrackConfig.targetTimeMs"
          :collisions="testTrack.collisions.value"
          :max-collisions="activeTrackConfig.maxCollisions"
          :checkpoints-completed="testTrack.checkpointsCompleted.value"
          :checkpoints-total="currentLevel === 2 ? 9 : testTrack.checkpointsTotal.value"
          :muted="soundFX.muted.value"
          @start="handleStartTest"
          @restart="handleRestartTest"
          @toggle-mute="soundFX.toggleMute"
        />
      </div>

      <q-card flat bordered class="bg-black overflow-hidden">
        <q-banner v-if="loadError" class="bg-negative text-white">
          {{ loadError }}
        </q-banner>

        <div v-else class="relative-position flex flex-center">
          <canvas
            ref="canvasRef"
            width="960"
            height="540"
            style="width: 100%; max-width: 960px; height: auto; display: block"
          />

          <q-inner-loading :showing="loadingAtlases">
            <q-spinner-gears size="48px" color="amber-5" />
          </q-inner-loading>
        </div>

        <TouchControls @input-change="handleTouchInput" />
      </q-card>

      <TestTrackResultModal
        v-model="resultModalOpen"
        :result="testTrack.lastResult.value"
        @retry="handleRestartTest"
        @go-to-race="handleGoToNextLevel"
        @back-to-garage="handleBackToGarage"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import CarSelectorBar from '../components/CarSelectorBar.vue';
import TestTrackHud from '../components/TestTrackHud.vue';
import TestTrackResultModal from '../components/TestTrackResultModal.vue';
import TouchControls from '../components/TouchControls.vue';
import { useGameStorage } from '../composables/useGameStorage';
import { useSoundFX } from '../composables/useSoundFX';
import { useTestTrack } from '../composables/useTestTrack';
import { CARS_CONFIG } from '../config/cars.config';
import { TEST_TRACK_LEVELS } from '../config/testTrack.config';
import { loadGameAtlases, type LoadedAtlases } from '../engine/AtlasLoader';
import type { DrivingInput } from '../engine/PhysicsStep';
import { TestTrackLoop } from '../engine/TestTrackLoop';
import type { CarId } from '../types/car.types';

type LevelNumber = 1 | 2;

const allCars = Object.values(CARS_CONFIG);

function getDefaultPlayerCarId(): CarId {
  const firstCar = allCars[0];
  if (!firstCar) {
    throw new Error('CARS_CONFIG não possui carros configurados.');
  }
  return firstCar.id;
}

const currentLevel = ref<LevelNumber>(1);
const activeTrackConfig = computed(() => TEST_TRACK_LEVELS[currentLevel.value]);
const isLevel2 = computed(() => currentLevel.value === 2);

const canvasRef = ref<HTMLCanvasElement | null>(null);
const selectedCarId = ref<CarId>(getDefaultPlayerCarId());
const loadingAtlases = ref(true);
const loadError = ref<string | null>(null);
const resultModalOpen = ref(false);
const atlasesRef = ref<LoadedAtlases | null>(null);

let loopInstance: TestTrackLoop | null = null;

const { getStageProgress } = useGameStorage();
const soundFX = useSoundFX();
const testTrack = useTestTrack(activeTrackConfig.value, isLevel2.value);

const selectedCarDef = computed(() => CARS_CONFIG[selectedCarId.value]);
const stageProgress = computed(() => getStageProgress(activeTrackConfig.value.id));

const drivingInput = reactive<DrivingInput>({
  accelerate: false,
  brake: false,
  turnLeft: false,
  turnRight: false,
  boost: false,
});

function handleKeyChange(e: KeyboardEvent, pressed: boolean): void {
  const key = e.key.toLowerCase();
  if (key === 'arrowup' || key === 'w') {
    drivingInput.accelerate = pressed;
  } else if (key === 'arrowdown' || key === 's') {
    drivingInput.brake = pressed;
  } else if (key === 'arrowleft' || key === 'a') {
    drivingInput.turnLeft = pressed;
  } else if (key === 'arrowright' || key === 'd') {
    drivingInput.turnRight = pressed;
  } else if (key === 'shift' || key === ' ') {
    drivingInput.boost = pressed;
  }
}

const onKeyDown = (e: KeyboardEvent) => handleKeyChange(e, true);
const onKeyUp = (e: KeyboardEvent) => handleKeyChange(e, false);

function handleTouchInput(patch: Partial<DrivingInput>): void {
  Object.assign(drivingInput, patch);
}

function mountTrackLoop(): void {
  const canvas = canvasRef.value;
  const atlases = atlasesRef.value;
  if (!canvas || !atlases) return;

  loopInstance?.stop();
  loopInstance = null;

  const trackCfg = activeTrackConfig.value;
  const loop = new TestTrackLoop(canvas, atlases, trackCfg, {
    getStatus: () => testTrack.status.value,
    getInput: () => drivingInput,
    getCarDef: () => selectedCarDef.value,
    getCheckpoints: () => testTrack.checkpoints.value,
    getObstacles: () => testTrack.obstacles.value,
    getLevel: () => currentLevel.value,
    onTickTimer: (deltaMs) => {
      testTrack.tickTimer(deltaMs, selectedCarId.value);
      openResultIfFinished();
    },
    onCheckpointPass: (x, y) => {
      const prevCompleted = testTrack.checkpointsCompleted.value;
      testTrack.checkCheckpointProgress(x, y);
      if (testTrack.checkpointsCompleted.value > prevCompleted) {
        soundFX.playCheckpoint();
      }
    },
    onExtendedCheckpointCount: (passedCount) => {
      if (currentLevel.value === 2) {
        testTrack.setLevel2CheckpointProgress(passedCount);
      }
    },
    onCollision: (obstacleId) => {
      testTrack.registerCollision(obstacleId, selectedCarId.value);
      soundFX.playCollision();
      openResultIfFinished();
    },
    onCheckFinish: (x, y) => {
      if (currentLevel.value === 2 && testTrack.checkpointsCompleted.value < 9) {
        testTrack.setLevel2CheckpointProgress(9);
      }
      testTrack.checkFinishLine(x, y, selectedCarId.value);
      openResultIfFinished();
    },
    onBoostStart: () => soundFX.playBoost(),
    onDriftStart: () => soundFX.playDrift(),
    onEngineTelemetry: (telemetry) => soundFX.updateEngineSound(telemetry),
  });

  loopInstance = loop;
  loop.start();
}

function applyLevel(level: LevelNumber): void {
  currentLevel.value = level;
  testTrack.setLevel2Mode?.(level === 2);
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  testTrack.resetTrackState();
  mountTrackLoop();
}

function handleSelectLevel(level: LevelNumber | null): void {
  if (!level || testTrack.status.value === 'running') return;
  applyLevel(level);
}

function handleStartTest(): void {
  testTrack.setLevel2Mode?.(currentLevel.value === 2);
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.startTestTrack();
}

function handleRestartTest(): void {
  handleStartTest();
}

function handleSelectCar(carId: CarId): void {
  if (testTrack.status.value === 'running') return;
  selectedCarId.value = carId;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.resetTrackState();
}

function handleGoToNextLevel(): void {
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  const nextLevel: LevelNumber = currentLevel.value === 1 ? 2 : 1;
  applyLevel(nextLevel);
}

function handleBackToGarage(): void {
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.resetTrackState();
}

function openResultIfFinished(): void {
  if (
    (testTrack.status.value === 'passed' || testTrack.status.value === 'failed') &&
    testTrack.lastResult.value
  ) {
    soundFX.stopEngineSound();
    resultModalOpen.value = true;
  }
}

watch(
  () => allCars.length,
  (len) => {
    if (len === 0) {
      loadError.value = 'CARS_CONFIG não possui carros configurados.';
    }
  },
  { immediate: true },
);

watch(currentLevel, (lvl) => {
  testTrack.setLevel2Mode?.(lvl === 2);
});

onMounted(async () => {
  testTrack.setLevel2Mode?.(currentLevel.value === 2);
  testTrack.resetTrackState();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  try {
    const atlases = await loadGameAtlases('/images/AtlasCarros.png', '/images/AtlasPistas.png');
    atlasesRef.value = atlases;
    mountTrackLoop();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Erro ao carregar os atlas do jogo.';
  } finally {
    loadingAtlases.value = false;
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  loopInstance?.stop();
  loopInstance = null;
  soundFX.stopEngineSound();
  soundFX.dispose();
});
</script>

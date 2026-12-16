<template>
  <q-card flat bordered class="bg-grey-10 text-white q-pa-sm">
    <div class="row items-center justify-between q-col-gutter-sm">
      <div class="col-auto">
        <div class="row items-center q-gutter-xs">
          <span class="text-caption text-grey-4">TEMPO DA PROVA</span>
          <q-badge
            v-if="activeLevel === 3"
            color="indigo-9"
            text-color="light-blue-2"
            label="NÍVEL 3 · NOITE"
          />
          <q-badge
            v-else-if="activeLevel === 2"
            color="blue-grey-8"
            text-color="amber-3"
            label="NÍVEL 2"
          />
        </div>
        <div class="text-h6 text-weight-bold text-amber-4">
          {{ formattedElapsed }}
          <span class="text-caption text-grey-4">/ {{ formattedTarget }}</span>
        </div>
      </div>

      <div class="col-auto">
        <div class="text-caption text-grey-4">COLISÕES</div>
        <div
          class="text-h6 text-weight-bold"
          :class="collisions >= maxCollisions - 1 ? 'text-negative' : 'text-white'"
        >
          {{ collisions }} / {{ maxCollisions }}
        </div>
      </div>

      <div class="col-auto">
        <div class="text-caption text-grey-4">CHECKPOINTS</div>
        <div class="text-h6 text-weight-bold text-light-blue-3">
          {{ checkpointsCompleted }} / {{ checkpointsTotal }}
        </div>
      </div>

      <div class="col-auto row items-center q-gutter-xs">
        <q-btn
          class="action-btn"
          v-if="status === 'idle'"
          color="amber-8"
          text-color="grey-10"
          icon="play_arrow"
          label="Iniciar Prova"
          unelevated
          @click="emit('start')"
        />

        <q-btn
          v-else
          class="action-btn"
          :color="hasVictory ? 'positive' : 'grey-8'"
          text-color="white"
          :icon="hasVictory ? 'play_circle' : 'replay'"
          :label="hasVictory ? 'Jogar de novo' : 'Reiniciar'"
          unelevated
          @click="handleRestartClick"
        />

        <q-btn
          flat
          round
          color="grey-3"
          :icon="muted ? 'volume_off' : 'volume_up'"
          @click="emit('toggleMute')"
        >
          <q-tooltip>{{ muted ? 'Ativar som' : 'Silenciar' }}</q-tooltip>
        </q-btn>
      </div>
    </div>

    <q-linear-progress
      class="q-mt-sm"
      rounded
      size="8px"
      :value="timeProgress"
      :color="isTimeCritical ? 'negative' : 'amber-6'"
      track-color="grey-8"
    />
  </q-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TestTrackStatus } from '../types/testTrack.types';

const props = withDefaults(
  defineProps<{
    level?: 1 | 2 | 3;
    status: TestTrackStatus;
    isVictory?: boolean;
    elapsedTimeMs: number;
    targetTimeMs: number;
    collisions: number;
    maxCollisions: number;
    checkpointsCompleted: number;
    checkpointsTotal: number;
    muted: boolean;
  }>(),
  {
    level: 1,
    isVictory: false,
  },
);

const emit = defineEmits<{
  start: [];
  restart: [];
  restartFromLevel1: [];
  restartFullGame: [];
  toggleMute: [];
}>();

const isRestarting = ref(false);

const activeLevel = computed(() => props.level ?? 1);
const safeElapsedMs = computed(() => Math.max(0, props.elapsedTimeMs));
const safeTargetMs = computed(() => Math.max(0, props.targetTimeMs));

const formattedElapsed = computed(() => `${(safeElapsedMs.value / 1000).toFixed(1)}s`);
const formattedTarget = computed(() => `${(safeTargetMs.value / 1000).toFixed(0)}s`);

const hasVictory = computed(() => {
  const normalizedStatus = String(props.status).toLowerCase();
  const isVictoryStatus =
    normalizedStatus === 'victory' ||
    normalizedStatus === 'won' ||
    normalizedStatus === 'passed' ||
    normalizedStatus === 'completed' ||
    normalizedStatus === 'finished';

  return Boolean(props.isVictory) || (activeLevel.value === 3 && isVictoryStatus);
});

function handleRestartClick(): void {
  if (isRestarting.value) return;
  isRestarting.value = true;

  try {
    if (hasVictory.value) {
      emit('restartFullGame');
      emit('restartFromLevel1');
      return;
    }
    emit('restart');
  } finally {
    window.setTimeout(() => {
      isRestarting.value = false;
    }, 150);
  }
}

const timeProgress = computed(() => {
  if (safeTargetMs.value <= 0) return 0;
  return Math.min(1, safeElapsedMs.value / safeTargetMs.value);
});

const isTimeCritical = computed(() => timeProgress.value > 0.8);
</script>

<style scoped>
.action-btn {
  border-radius: 8px;
}
</style>

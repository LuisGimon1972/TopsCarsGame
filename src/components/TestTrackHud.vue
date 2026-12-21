<template>
  <q-card flat bordered class="hud-card bg-grey-10 text-white">
    <div class="hud-row">
      <div class="hud-metric hud-metric--time">
        <div class="row items-center q-gutter-xs no-wrap hud-label-row">
          <span class="hud-label text-grey-4">TEST TIME</span>
          <q-badge
            v-if="activeLevel === 3"
            color="indigo-9"
            text-color="light-blue-2"
            label="L3 · NIGHT"
            class="hud-badge"
          />
          <q-badge
            v-else-if="activeLevel === 2"
            color="blue-grey-8"
            text-color="amber-3"
            label="L2"
            class="hud-badge"
          />
        </div>
        <div class="hud-value text-weight-bold text-amber-4">
          {{ formattedElapsed }}
          <span class="hud-target text-grey-4">/ {{ formattedTarget }}</span>
        </div>
      </div>

      <div class="hud-metric">
        <div class="hud-label text-grey-4">COLLISIONS</div>
        <div
          class="hud-value text-weight-bold"
          :class="collisions >= maxCollisions - 1 ? 'text-negative' : 'text-white'"
        >
          {{ collisions }} / {{ maxCollisions }}
        </div>
      </div>

      <div class="hud-metric">
        <div class="hud-label text-grey-4">CHECKPOINTS</div>
        <div class="hud-value text-weight-bold text-light-blue-3">
          {{ checkpointsCompleted }} / {{ checkpointsTotal }}
        </div>
      </div>

      <div class="hud-actions">
        <q-btn
          v-if="status === 'idle'"
          dense
          class="action-btn"
          color="amber-8"
          text-color="grey-10"
          icon="play_arrow"
          label="Start Test"
          unelevated
          :disable="isAdPlaying"
          @click="emit('start')"
        />

        <q-btn
          v-else
          dense
          class="action-btn"
          :color="hasVictory ? 'positive' : 'grey-8'"
          text-color="white"
          :icon="hasVictory ? 'play_circle' : 'replay'"
          :label="hasVictory ? 'Play Again' : 'Restart'"
          unelevated
          :disable="isAdPlaying"
          @click="handleRestartClick"
        />

        <q-btn
          flat
          round
          dense
          class="mute-btn"
          color="grey-3"
          :icon="muted ? 'volume_off' : 'volume_up'"
          :disable="isAdPlaying"
          @click="emit('toggleMute')"
        >
          <q-tooltip>{{ muted ? 'Unmute' : 'Mute' }}</q-tooltip>
        </q-btn>
      </div>
    </div>

    <q-linear-progress
      class="hud-progress"
      rounded
      size="6px"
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
    isAdPlaying?: boolean;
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
    isAdPlaying: false,
  },
);

const emit = defineEmits<{
  start: [];
  restart: [];
  restartFromLevel1: [];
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
  if (props.isAdPlaying || isRestarting.value) return;
  isRestarting.value = true;

  try {
    if (hasVictory.value) {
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

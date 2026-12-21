<template>
  <q-dialog
    :model-value="modelValue"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card v-if="result" class="result-card bg-grey-10 text-white">
      <q-card-section class="modal-header row items-center no-wrap">
        <q-icon
          :name="result.passed ? 'verified' : 'cancel'"
          :color="result.passed ? 'positive' : 'negative'"
          class="modal-status-icon q-mr-sm"
        />
        <div class="modal-title text-weight-bold">
          {{ result.passed ? 'Test Passed!' : 'Test Failed' }}
        </div>
      </q-card-section>

      <q-separator dark />

      <q-card-section class="modal-body">
        <div v-if="result.passed" class="text-body2 text-positive text-weight-medium">
          Target met! You cleared the required checkpoints and crossed the finish line in time.
        </div>
        <div v-else class="text-body2 text-negative">
          {{ failureText }}
        </div>

        <q-list bordered dark separator class="rounded-borders result-list">
          <q-item class="result-item">
            <q-item-section>Recorded time</q-item-section>
            <q-item-section side class="text-amber-4 text-weight-bold">
              {{ formattedTime }}
            </q-item-section>
          </q-item>
          <q-item class="result-item">
            <q-item-section>Collisions</q-item-section>
            <q-item-section side class="text-white text-weight-bold">
              {{ result.collisions }}
            </q-item-section>
          </q-item>
          <q-item class="result-item">
            <q-item-section>Checkpoints</q-item-section>
            <q-item-section side class="text-light-blue-3 text-weight-bold">
              {{ result.checkpointsCompleted }} / {{ result.checkpointsTotal }}
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>

      <q-separator dark />

      <q-card-actions class="modal-actions">
        <q-btn
          flat
          color="grey-4"
          label="Garage / Car"
          class="modal-btn"
          :disable="isAdPlaying"
          @click="onBackToGarage"
        />

        <q-btn
          v-if="!result.passed"
          class="action-btn modal-btn"
          color="amber-8"
          text-color="grey-10"
          icon="replay"
          label="Try Again"
          unelevated
          :disable="isAdPlaying"
          @click="onRetry"
        />

        <q-btn
          v-if="showNextLevelButton"
          class="action-btn modal-btn"
          color="positive"
          text-color="white"
          icon="sports_score"
          label="Next Test"
          unelevated
          :disable="isAdPlaying"
          @click="onGoToRace"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { TestTrackResult } from '../types/testTrack.types';

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    result: TestTrackResult | null;
    isFinalLevel?: boolean;
    isAdPlaying?: boolean;
  }>(),
  {
    isFinalLevel: false,
    isAdPlaying: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
  retry: [];
  'go-to-race': [];
  'back-to-garage': [];
}>();

const showNextLevelButton = computed(() => {
  if (!props.result || props.isFinalLevel) return false;
  return props.result.passed || props.result.unlockedRace;
});

const formattedTime = computed(() => {
  if (!props.result) return '0.0s';
  return `${(props.result.elapsedTimeMs / 1000).toFixed(1)}s`;
});

const failureText = computed(() => {
  if (!props.result || props.result.passed) return '';
  if (props.result.reason === 'time-expired') {
    return 'The Test Stage time limit expired before crossing the finish line.';
  }
  if (props.result.reason === 'max-collisions') {
    return 'You reached the maximum collisions allowed for this test.';
  }
  return 'The test was not completed within the required criteria.';
});

function closeModal(): void {
  if (props.isAdPlaying) return;
  emit('update:modelValue', false);
}

function onBackToGarage(): void {
  if (props.isAdPlaying) return;
  closeModal();
  emit('back-to-garage');
}

function onRetry(): void {
  if (props.isAdPlaying) return;
  closeModal();
  emit('retry');
}

function onGoToRace(): void {
  if (props.isAdPlaying) return;
  closeModal();
  emit('go-to-race');
}
</script>

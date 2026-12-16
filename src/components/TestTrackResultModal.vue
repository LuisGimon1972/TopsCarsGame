<template>
  <q-dialog
    :model-value="modelValue"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card
      v-if="result"
      class="bg-grey-10 text-white"
      style="min-width: 320px; max-width: 460px; width: 100%"
    >
      <q-card-section class="row items-center justify-between">
        <div class="row items-center q-gutter-sm">
          <q-icon
            :name="result.passed ? 'verified' : 'cancel'"
            :color="result.passed ? 'positive' : 'negative'"
            size="32px"
          />
          <div class="text-h6 text-weight-bold">
            {{ result.passed ? 'Aprovado na Prova!' : 'Reprovado na Prova' }}
          </div>
        </div>
      </q-card-section>

      <q-separator dark />

      <q-card-section class="q-gutter-sm">
        <div v-if="result.passed" class="text-body2 text-positive text-weight-medium">
          Meta batida! Você concluiu os checkpoints necessários e cruzou a chegada dentro do tempo.
        </div>
        <div v-else class="text-body2 text-negative">
          {{ failureText }}
        </div>

        <q-list bordered dark separator class="rounded-borders q-mt-sm">
          <q-item>
            <q-item-section>Tempo registrado</q-item-section>
            <q-item-section side class="text-amber-4 text-weight-bold">
              {{ formattedTime }}
            </q-item-section>
          </q-item>
          <q-item>
            <q-item-section>Colisões</q-item-section>
            <q-item-section side class="text-white text-weight-bold">
              {{ result.collisions }}
            </q-item-section>
          </q-item>
          <q-item>
            <q-item-section>Checkpoints</q-item-section>
            <q-item-section side class="text-light-blue-3 text-weight-bold">
              {{ result.checkpointsCompleted }} / {{ result.checkpointsTotal }}
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>

      <q-card-actions align="right" class="q-pa-md q-gutter-xs">
        <q-btn flat color="grey-4" label="Garagem / Carro" @click="onBackToGarage" />

        <q-btn
          v-if="!result.passed"
          class="action-btn"
          color="amber-8"
          text-color="grey-10"
          icon="replay"
          label="Tentar Novamente"
          unelevated
          @click="onRetry"
        />

        <q-btn
          v-if="showNextLevelButton"
          class="action-btn"
          color="positive"
          text-color="white"
          icon="sports_score"
          label="Próxima Prova"
          unelevated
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
  }>(),
  {
    isFinalLevel: false,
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
  return Boolean(props.result.unlockedRace || props.result.passed);
});

const formattedTime = computed(() => {
  if (!props.result) return '0.0s';
  return `${(props.result.elapsedTimeMs / 1000).toFixed(1)}s`;
});

const failureText = computed(() => {
  if (!props.result || props.result.passed) return '';
  if (props.result.reason === 'time-expired') {
    return 'O tempo limite da Fase de Prova terminou antes da linha de chegada.';
  }
  if (props.result.reason === 'max-collisions') {
    return 'Você atingiu o limite máximo de colisões permitido na prova.';
  }
  return 'A prova não foi concluída dentro dos critérios.';
});

function closeModal(): void {
  emit('update:modelValue', false);
}

function onBackToGarage(): void {
  closeModal();
  emit('back-to-garage');
}

function onRetry(): void {
  closeModal();
  emit('retry');
}

function onGoToRace(): void {
  closeModal();
  emit('go-to-race');
}
</script>

<style scoped>
.action-btn {
  border-radius: 8px;
}
</style>

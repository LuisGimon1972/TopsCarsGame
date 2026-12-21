<template>
  <q-layout view="lHh Lpr lFf" class="game-layout">
    <q-header v-if="!isCompactIframe" elevated class="bg-primary text-white">
      <q-toolbar>
        <q-toolbar-title>Test Cars Evolution</q-toolbar-title>
        <div>Dev. Luis Manuel Gimón</div>
      </q-toolbar>
    </q-header>

    <q-page-container class="game-page-container">
      <router-view />
    </q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const isCompactIframe = ref(false);

function updateViewportMode(): void {
  isCompactIframe.value = window.innerHeight <= 500;
}

onMounted(() => {
  updateViewportMode();
  window.addEventListener('resize', updateViewportMode);
  window.addEventListener('orientationchange', updateViewportMode);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateViewportMode);
  window.removeEventListener('orientationchange', updateViewportMode);
});
</script>

<style scoped>
.game-layout,
.game-page-container {
  width: 100%;
  height: 100%;
  max-height: 100dvh;
  min-height: 0;
  overflow: hidden;
}
</style>

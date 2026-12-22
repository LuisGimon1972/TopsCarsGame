<template>
  <div class="fullscreen error-page bg-grey-10 text-white text-center q-pa-sm flex flex-center">
    <div>
      <div class="error-code text-weight-bold text-amber-4">404</div>

      <div class="text-h6 text-grey-3 q-mt-xs">Track not found.</div>

      <q-btn
        class="q-mt-md"
        color="amber-8"
        text-color="grey-10"
        unelevated
        to="/"
        label="Back to Test Track"
        icon="sports_score"
        no-caps
      />
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({
  name: 'ErrorNotFound',
});
</script>

<style scoped>
.error-page {
  overflow: hidden;
}

.error-code {
  font-size: clamp(3.5rem, 20vh, 9rem);
  line-height: 1;
  opacity: 0.85;
}
</style>

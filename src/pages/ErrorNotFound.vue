<template>
  <div class="fullscreen bg-grey-10 text-white text-center q-pa-md flex flex-center">
    <div>
      <div class="error-code text-weight-bold text-amber-4">404</div>

      <div class="text-h5 text-grey-3 q-mt-sm">Track not found.</div>

      <q-btn
        class="q-mt-lg"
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
.error-code {
  font-size: clamp(4rem, 22vh, 10rem);
  line-height: 1;
  opacity: 0.85;
}
</style>

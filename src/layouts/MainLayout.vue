<template>
  <q-layout view="lHh Lpr lFf">
    <q-header elevated class="bg-primary text-white">
      <q-toolbar>
        <q-toolbar-title>Tops Cars Game</q-toolbar-title>
        <div>Dev. Luis Manuel Gimón</div>
      </q-toolbar>
    </q-header>

    <q-page-container class="soccer-page-container">
      <router-view />
    </q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
// Clean layout without a side drawer
</script>

<style scoped>
.soccer-page-container {
  overflow-x: auto;
  min-height: calc(100vh - 50px);
}
</style>

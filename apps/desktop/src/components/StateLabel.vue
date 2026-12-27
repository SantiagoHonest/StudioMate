<script setup lang="ts">
defineProps<{ tone: 'ok' | 'warn' | 'danger' | 'neutral'; text: string }>();
</script>

<template>
  <span class="state" :class="tone">{{ text }}</span>
</template>

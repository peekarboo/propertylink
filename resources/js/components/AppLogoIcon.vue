<script setup lang="ts">
import type { HTMLAttributes } from 'vue';

defineOptions({ inheritAttrs: false });
defineProps<{ className?: HTMLAttributes['class'] }>();
</script>

<template>
    <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        :class="className"
        v-bind="$attrs"
        aria-hidden="true"
    >
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9v11h5v-5.5" />
        <path d="M19 9v11h-5" />
        <path d="M10 14.5a2 2 0 0 1 4 0v.5" />
    </svg>
</template>

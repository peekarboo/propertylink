<script setup lang="ts">
import type { Option } from '@/types';

defineProps<{ options: Option[]; placeholder?: string; id?: string; ariaLabel?: string }>();
const model = defineModel<string | number | null>();
</script>

<template>
    <select
        :id="id"
        v-model="model"
        :aria-label="ariaLabel"
        class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
    >
        <option v-if="placeholder !== undefined" value="">{{ placeholder }}</option>
        <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
</template>

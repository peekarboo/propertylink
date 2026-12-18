<script setup lang="ts">
import type { Option } from '@/types';

defineProps<{ options: Option[]; placeholder: string }>();
const model = defineModel<string | number | null | undefined>();
</script>

<template>
    <select
        v-model="model"
        :aria-label="placeholder"
        class="h-9 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :class="model ? 'border-primary/50 text-foreground' : 'text-muted-foreground'"
    >
        <option value="">{{ placeholder }}</option>
        <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
</template>

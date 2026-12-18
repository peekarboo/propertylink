<script setup lang="ts">
import Badge, { type BadgeTone } from './Badge.vue';

const props = defineProps<{ status: string; label: string }>();

const tone: Record<string, BadgeTone> = {
    valuation: 'neutral',
    for_sale: 'blue',
    under_offer: 'amber',
    sold_stc: 'violet',
    sold: 'green',
    to_let: 'teal',
    let_agreed: 'amber',
    let: 'green',
    withdrawn: 'red',
    pending: 'neutral',
    processing: 'blue',
    completed: 'green',
    completed_with_errors: 'amber',
    failed: 'red',
    created: 'green',
    updated: 'blue',
    rejected: 'red',
};
</script>

<template>
    <Badge :tone="tone[props.status] ?? 'neutral'">{{ label }}</Badge>
</template>

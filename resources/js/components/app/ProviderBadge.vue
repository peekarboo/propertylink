<script setup lang="ts">
import Badge from './Badge.vue';

defineProps<{ provider: string | null; label: string }>();
</script>

<template>
    <Badge :tone="provider === 'estateconnect' ? 'violet' : provider === 'propertyflow' ? 'teal' : provider === 'realtybase' ? 'amber' : 'neutral'">
        {{ label }}
    </Badge>
</template>

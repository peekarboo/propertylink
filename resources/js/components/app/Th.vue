<script setup lang="ts">
defineProps<{ align?: 'left' | 'right' }>();
</script>

<template>
    <th
        scope="col"
        class="px-4 py-3 text-xs font-medium uppercase tracking-wide text-muted-foreground"
        :class="align === 'right' ? 'text-right' : ''"
    >
        <slot />
    </th>
</template>

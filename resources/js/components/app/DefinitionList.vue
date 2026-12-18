<script setup lang="ts">
defineProps<{ items: { label: string; value: string | number | null | undefined }[] }>();
</script>

<template>
    <dl class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <div v-for="item in items" :key="item.label">
            <dt class="text-xs font-medium uppercase tracking-wide text-muted-foreground">{{ item.label }}</dt>
            <dd class="mt-1 text-sm">{{ item.value === null || item.value === undefined || item.value === '' ? '—' : item.value }}</dd>
        </div>
    </dl>
</template>

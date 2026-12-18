<script setup lang="ts">
defineProps<{ title?: string; description?: string; flush?: boolean }>();
</script>

<template>
    <section class="rounded-xl border bg-card text-card-foreground shadow-sm">
        <header v-if="title || $slots.actions" class="flex items-start justify-between gap-4 border-b px-5 py-4">
            <div>
                <h2 v-if="title" class="text-sm font-semibold">{{ title }}</h2>
                <p v-if="description" class="mt-0.5 text-xs text-muted-foreground">{{ description }}</p>
            </div>
            <div v-if="$slots.actions" class="flex items-center gap-2"><slot name="actions" /></div>
        </header>
        <div :class="flush ? '' : 'p-5'"><slot /></div>
    </section>
</template>

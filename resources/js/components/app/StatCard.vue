<script setup lang="ts">
import { number } from '@/lib/format';
import { Link } from '@inertiajs/vue3';
import type { Component } from 'vue';

defineProps<{ label: string; value: number | string; hint?: string; href?: string; icon?: Component }>();
</script>

<template>
    <component
        :is="href ? Link : 'div'"
        :href="href"
        class="group rounded-xl border bg-card p-4 shadow-sm transition-colors"
        :class="href ? 'hover:border-primary/40 hover:bg-accent/40' : ''"
    >
        <div class="flex items-center justify-between text-sm text-muted-foreground">
            <span>{{ label }}</span>
            <component :is="icon" v-if="icon" class="size-4" />
        </div>
        <p class="mt-2 text-2xl font-semibold tracking-tight">{{ typeof value === 'number' ? number(value) : value }}</p>
        <p v-if="hint" class="mt-1 text-xs text-muted-foreground">{{ hint }}</p>
    </component>
</template>

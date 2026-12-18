<script setup lang="ts">
import { LoaderCircle } from 'lucide-vue-next';

defineProps<{ loading?: boolean }>();
</script>

<template>
    <div class="relative overflow-hidden rounded-xl border bg-card shadow-sm">
        <div v-if="$slots.toolbar" class="flex flex-col gap-3 border-b p-4 lg:flex-row lg:flex-wrap lg:items-center">
            <slot name="toolbar" />
        </div>
        <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
                <slot />
            </table>
        </div>
        <slot name="footer" />
        <div
            v-if="loading"
            class="absolute inset-0 top-[1px] flex items-start justify-center bg-background/60 pt-24 backdrop-blur-[1px]"
            role="status"
            aria-live="polite"
        >
            <span class="flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-xs shadow-sm">
                <LoaderCircle class="size-4 animate-spin" /> Loading…
            </span>
        </div>
    </div>
</template>

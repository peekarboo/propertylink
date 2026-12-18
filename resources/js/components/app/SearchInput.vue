<script setup lang="ts">
import { Search, X } from 'lucide-vue-next';

defineProps<{ placeholder?: string }>();
const model = defineModel<string | null>();
</script>

<template>
    <div class="relative w-full lg:w-72">
        <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
            v-model="model"
            type="search"
            :placeholder="placeholder ?? 'Search…'"
            :aria-label="placeholder ?? 'Search'"
            class="flex h-9 w-full rounded-md border border-input bg-background pl-9 pr-8 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
        />
        <button
            v-if="model"
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Clear search"
            @click="model = ''"
        >
            <X class="size-4" />
        </button>
    </div>
</template>

<script setup lang="ts">
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-vue-next';

const props = defineProps<{ label: string; column: string; sort: string; direction: 'asc' | 'desc'; align?: 'left' | 'right' }>();
defineEmits<{ (e: 'sort', column: string): void }>();
</script>

<template>
    <th
        scope="col"
        class="px-4 py-3 text-xs font-medium uppercase tracking-wide text-muted-foreground"
        :class="props.align === 'right' ? 'text-right' : ''"
        :aria-sort="sort === column ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'"
    >
        <button
            type="button"
            class="inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="$emit('sort', column)"
        >
            {{ label }}
            <ArrowUp v-if="sort === column && direction === 'asc'" class="size-3.5" />
            <ArrowDown v-else-if="sort === column" class="size-3.5" />
            <ArrowUpDown v-else class="size-3.5 opacity-40" />
        </button>
    </th>
</template>

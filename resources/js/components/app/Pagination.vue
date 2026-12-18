<script setup lang="ts">
import { number } from '@/lib/format';
import type { Paginated } from '@/types';
import { Link } from '@inertiajs/vue3';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';

defineProps<{ paginator: Paginated<unknown>; perPageOptions?: number[] }>();
const perPage = defineModel<number>('perPage');
</script>

<template>
    <div class="flex flex-col gap-3 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-3 text-muted-foreground">
            <span v-if="paginator.total > 0">
                Showing <strong class="font-medium text-foreground">{{ number(paginator.from) }}</strong
                >–<strong class="font-medium text-foreground">{{ number(paginator.to) }}</strong> of
                <strong class="font-medium text-foreground">{{ number(paginator.total) }}</strong>
            </span>
            <label v-if="perPage !== undefined" class="flex items-center gap-1.5">
                <span class="sr-only sm:not-sr-only">Rows</span>
                <select v-model.number="perPage" class="h-8 rounded-md border border-input bg-background px-2 text-sm">
                    <option v-for="option in perPageOptions ?? [10, 25, 50, 100]" :key="option" :value="option">{{ option }}</option>
                </select>
            </label>
        </div>
        <nav v-if="paginator.last_page > 1" class="flex items-center gap-1" aria-label="Pagination">
            <template v-for="(link, index) in paginator.links" :key="index">
                <Link
                    v-if="link.url"
                    :href="link.url"
                    preserve-scroll
                    preserve-state
                    class="inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-sm transition-colors hover:bg-accent"
                    :class="link.active ? 'border-primary bg-primary text-primary-foreground hover:bg-primary' : 'border-transparent'"
                    :aria-current="link.active ? 'page' : undefined"
                >
                    <ChevronLeft v-if="index === 0" class="size-4" aria-label="Previous" />
                    <ChevronRight v-else-if="index === paginator.links.length - 1" class="size-4" aria-label="Next" />
                    <span v-else>{{ link.label }}</span>
                </Link>
                <span
                    v-else
                    class="inline-flex h-8 min-w-8 items-center justify-center px-2 text-muted-foreground"
                    :class="index === 0 || index === paginator.links.length - 1 ? 'opacity-40' : ''"
                >
                    <ChevronLeft v-if="index === 0" class="size-4" />
                    <ChevronRight v-else-if="index === paginator.links.length - 1" class="size-4" />
                    <span v-else>{{ link.label }}</span>
                </span>
            </template>
        </nav>
    </div>
</template>

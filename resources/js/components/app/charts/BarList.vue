<script setup lang="ts">
import { number } from '@/lib/format';
import { computed, ref } from 'vue';

/**
 * Horizontal bars for one series of counts. Single series, so one hue and no legend;
 * the row label names each bar and its value sits at the bar's tip.
 */
const props = defineProps<{ items: { label: string; count: number; href?: string }[]; title: string }>();
const max = computed(() => Math.max(1, ...props.items.map((i) => i.count)));
const total = computed(() => props.items.reduce((sum, i) => sum + i.count, 0));
const showTable = ref(false);
</script>

<template>
    <div>
        <div class="mb-3 flex justify-end">
            <button
                type="button"
                class="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                @click="showTable = !showTable"
            >
                {{ showTable ? 'Show chart' : 'Show table' }}
            </button>
        </div>
        <ul v-if="!showTable" class="space-y-2.5" :aria-label="title">
            <li v-for="item in items" :key="item.label" class="group grid grid-cols-[7.5rem_1fr] items-center gap-3 text-sm">
                <component :is="item.href ? 'a' : 'span'" :href="item.href" class="truncate text-muted-foreground group-hover:text-foreground">{{
                    item.label
                }}</component>
                <div
                    class="relative flex h-5 items-center"
                    tabindex="0"
                    :aria-label="`${item.label}: ${number(item.count)} (${total ? Math.round((item.count / total) * 100) : 0}%)`"
                >
                    <div
                        class="h-3 rounded-r-[4px] transition-opacity group-hover:opacity-80"
                        :style="{
                            width: `max(${item.count > 0 ? 2 : 0}px, calc((100% - 3.5rem) * ${item.count / max}))`,
                            background: 'var(--chart-series-1)',
                        }"
                    />
                    <span class="ml-2 text-xs tabular-nums text-foreground">{{ number(item.count) }}</span>
                    <span
                        role="tooltip"
                        class="pointer-events-none absolute -top-8 left-0 z-10 hidden whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md group-focus-within:block group-hover:block"
                    >
                        {{ item.label }} · {{ number(item.count) }} · {{ total ? Math.round((item.count / total) * 100) : 0 }}%
                    </span>
                </div>
            </li>
        </ul>
        <table v-else class="w-full text-sm">
            <thead>
                <tr class="text-left text-xs text-muted-foreground">
                    <th class="py-1 font-medium">{{ title }}</th>
                    <th class="py-1 text-right font-medium">Count</th>
                    <th class="py-1 text-right font-medium">Share</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="item in items" :key="item.label" class="border-t">
                    <td class="py-1.5">{{ item.label }}</td>
                    <td class="py-1.5 text-right tabular-nums">{{ number(item.count) }}</td>
                    <td class="py-1.5 text-right tabular-nums">{{ total ? Math.round((item.count / total) * 100) : 0 }}%</td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

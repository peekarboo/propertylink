<script setup lang="ts">
import { number } from '@/lib/format';
import { computed, ref } from 'vue';

/**
 * Vertical columns for one series over time (e.g. listings per month).
 * Thin columns grow from one baseline with a rounded data end; hover or focus shows the value.
 */
const props = defineProps<{ items: { label: string; count: number }[]; title: string; valueLabel: string }>();
const showTable = ref(false);

const niceMax = computed(() => {
    const max = Math.max(1, ...props.items.map((i) => i.count));
    const magnitude = 10 ** Math.floor(Math.log10(max));
    const step = [1, 2, 2.5, 5, 10].map((s) => s * magnitude).find((s) => max / s <= 4) ?? magnitude * 10;
    return Math.ceil(max / step) * step;
});
const ticks = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(niceMax.value * f)));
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
        <div v-if="!showTable" class="flex gap-2" role="img" :aria-label="title">
            <div class="flex h-44 flex-col-reverse justify-between pb-5 text-right text-[11px] tabular-nums text-muted-foreground">
                <span v-for="tick in ticks" :key="tick" class="leading-none">{{ number(tick) }}</span>
            </div>
            <div class="relative flex-1">
                <div class="pointer-events-none absolute inset-x-0 top-0 h-[calc(100%-1.25rem)]">
                    <div
                        v-for="tick in ticks"
                        :key="tick"
                        class="absolute inset-x-0 border-t"
                        :style="{ bottom: `${(tick / niceMax) * 100}%`, borderColor: 'var(--chart-grid)' }"
                    />
                </div>
                <div class="relative flex h-44 items-end justify-between gap-1">
                    <div
                        v-for="item in items"
                        :key="item.label"
                        class="group relative flex h-full flex-1 flex-col items-center justify-end"
                        tabindex="0"
                        :aria-label="`${item.label}: ${number(item.count)} ${valueLabel}`"
                    >
                        <div class="flex h-[calc(100%-1.25rem)] w-full items-end justify-center">
                            <div
                                class="w-full max-w-[24px] rounded-t-[4px] transition-opacity group-hover:opacity-80"
                                :style="{
                                    height: `${(item.count / niceMax) * 100}%`,
                                    minHeight: item.count ? '2px' : '0',
                                    background: 'var(--chart-series-1)',
                                }"
                            />
                        </div>
                        <span class="mt-1 h-4 text-[11px] leading-4 text-muted-foreground">{{ item.label.split(' ')[0] }}</span>
                        <span
                            role="tooltip"
                            class="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md group-hover:block group-focus:block"
                        >
                            {{ item.label }} · {{ number(item.count) }} {{ valueLabel }}
                        </span>
                    </div>
                </div>
            </div>
        </div>
        <table v-else class="w-full text-sm">
            <thead>
                <tr class="text-left text-xs text-muted-foreground">
                    <th class="py-1 font-medium">Month</th>
                    <th class="py-1 text-right font-medium">{{ valueLabel }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="item in items" :key="item.label" class="border-t">
                    <td class="py-1.5">{{ item.label }}</td>
                    <td class="py-1.5 text-right tabular-nums">{{ number(item.count) }}</td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

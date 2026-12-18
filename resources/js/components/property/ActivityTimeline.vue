<script setup lang="ts">
import Badge from '@/components/app/Badge.vue';
import { dateTime, money } from '@/lib/format';
import type { Activity } from '@/types';
import { ArrowRightLeft, BadgePoundSterling, CircleDot, Flag, Handshake, KeyRound, PlusCircle, Tag, UserPlus, XCircle } from 'lucide-vue-next';
import type { Component } from 'vue';

defineProps<{ activities: Activity[] }>();

const icons: Record<string, Component> = {
    property_created: PlusCircle,
    listed_for_sale: Tag,
    listed_for_rent: KeyRound,
    asking_price_changed: BadgePoundSterling,
    status_changed: ArrowRightLeft,
    vendor_associated: UserPlus,
    landlord_associated: UserPlus,
    property_sold: Handshake,
    property_let: Flag,
    property_withdrawn: XCircle,
};

function detail(activity: Activity): string | null {
    const m = activity.metadata as Record<string, unknown>;
    if (activity.event_type === 'asking_price_changed' && m.from !== undefined) return `${money(m.from as number)} → ${money(m.to as number)}`;
    if (activity.event_type === 'listed_for_sale' && m.asking_price) return `Asking ${money(m.asking_price as number)}`;
    if (activity.event_type === 'listed_for_rent' && m.rental_price) return `Rent ${money(m.rental_price as number)}`;
    return null;
}
</script>

<template>
    <ol class="relative space-y-5 border-l pl-6">
        <li v-for="activity in activities" :key="activity.id" class="relative">
            <span class="absolute -left-[33px] top-0.5 flex size-[18px] items-center justify-center rounded-full border bg-background">
                <component :is="icons[activity.event_type] ?? CircleDot" class="size-3 text-primary" />
            </span>
            <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p class="text-sm font-medium">{{ activity.description ?? activity.event_label }}</p>
                <time class="text-xs text-muted-foreground" :datetime="activity.event_date">{{ dateTime(activity.event_date) }}</time>
            </div>
            <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge>{{ activity.event_label }}</Badge>
                <span>Source: {{ activity.source_label }}</span>
                <span v-if="activity.user">· by {{ activity.user.name }}</span>
                <span v-if="detail(activity)">· {{ detail(activity) }}</span>
            </div>
        </li>
    </ol>
</template>

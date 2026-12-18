<script setup lang="ts">
import Badge from '@/components/app/Badge.vue';
import EmptyState from '@/components/app/EmptyState.vue';
import FilterSelect from '@/components/app/FilterSelect.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Pagination from '@/components/app/Pagination.vue';
import SortableHeader from '@/components/app/SortableHeader.vue';
import TableShell from '@/components/app/TableShell.vue';
import Th from '@/components/app/Th.vue';
import { Button } from '@/components/ui/button';
import { useTableFilters } from '@/composables/useTableFilters';
import AppLayout from '@/layouts/AppLayout.vue';
import { dateTime } from '@/lib/format';
import type { Activity, Options, Paginated, Sorting } from '@/types';
import { Head, Link } from '@inertiajs/vue3';
import { Activity as ActivityIcon } from 'lucide-vue-next';

const props = defineProps<{ activities: Paginated<Activity>; filters: Record<string, string>; sorting: Sorting; options: Options }>();

const { filters, sort, direction, perPage, loading, sortBy, reset, hasFilters } = useTableFilters(
    () => route('activity.index'),
    { event_type: props.filters.event_type ?? '', source: props.filters.source ?? '', from: props.filters.from ?? '', to: props.filters.to ?? '' },
    props.sorting,
);
</script>

<template>
    <Head title="Property activity" />
    <AppLayout :breadcrumbs="[{ title: 'Property activity', href: route('activity.index') }]">
        <PageHeader title="Property activity" description="Events across every property, from CRM imports and changes made here." />

        <TableShell :loading="loading">
            <template #toolbar>
                <div class="flex flex-wrap items-center gap-2">
                    <FilterSelect v-model="filters.event_type" :options="options.activity_types" placeholder="All events" />
                    <FilterSelect
                        v-model="filters.source"
                        :options="[...options.providers, { value: 'manual', label: 'Manual' }]"
                        placeholder="All sources"
                    />
                    <label class="flex items-center gap-1.5 text-sm text-muted-foreground"
                        >From
                        <input
                            v-model="filters.from"
                            type="date"
                            class="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                    /></label>
                    <label class="flex items-center gap-1.5 text-sm text-muted-foreground"
                        >To
                        <input v-model="filters.to" type="date" class="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                    /></label>
                    <Button v-if="hasFilters()" variant="ghost" size="sm" class="h-9" @click="reset">Clear filters</Button>
                </div>
            </template>
            <thead class="border-b bg-muted/40">
                <tr>
                    <SortableHeader label="Date" column="event_date" :sort="sort" :direction="direction" @sort="sortBy" />
                    <SortableHeader label="Event" column="event_type" :sort="sort" :direction="direction" @sort="sortBy" />
                    <Th>Property</Th>
                    <Th>Source</Th>
                </tr>
            </thead>
            <tbody class="divide-y">
                <tr v-for="activity in activities.data" :key="activity.id" class="hover:bg-muted/40">
                    <td class="whitespace-nowrap px-4 py-3 text-muted-foreground">{{ dateTime(activity.event_date) }}</td>
                    <td class="px-4 py-3">
                        <p class="font-medium">{{ activity.description ?? activity.event_label }}</p>
                        <Badge class="mt-1">{{ activity.event_label }}</Badge>
                    </td>
                    <td class="max-w-xs px-4 py-3">
                        <Link v-if="activity.property" :href="route('properties.show', activity.property.id)" class="hover:underline">{{
                            activity.property.address
                        }}</Link>
                    </td>
                    <td class="px-4 py-3 text-muted-foreground">
                        {{ activity.source_label }}<span v-if="activity.user"> · {{ activity.user.name }}</span>
                    </td>
                </tr>
            </tbody>
            <tbody v-if="!activities.data.length">
                <tr>
                    <td colspan="4">
                        <EmptyState :icon="ActivityIcon" :title="hasFilters() ? 'No activity matches these filters' : 'No activity yet'" />
                    </td>
                </tr>
            </tbody>
            <template #footer><Pagination v-model:per-page="perPage" :paginator="activities" /></template>
        </TableShell>
    </AppLayout>
</template>

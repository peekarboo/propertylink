<script setup lang="ts">
import EmptyState from '@/components/app/EmptyState.vue';
import FilterSelect from '@/components/app/FilterSelect.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Pagination from '@/components/app/Pagination.vue';
import SearchInput from '@/components/app/SearchInput.vue';
import SortableHeader from '@/components/app/SortableHeader.vue';
import StatusBadge from '@/components/app/StatusBadge.vue';
import TableShell from '@/components/app/TableShell.vue';
import Th from '@/components/app/Th.vue';
import { Button } from '@/components/ui/button';
import { useTableFilters } from '@/composables/useTableFilters';
import AppLayout from '@/layouts/AppLayout.vue';
import { dateTime, number } from '@/lib/format';
import type { DataImport, Options, Paginated, Sorting } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { FileUp, Plus } from 'lucide-vue-next';
import { onBeforeUnmount, onMounted } from 'vue';

const props = defineProps<{ imports: Paginated<DataImport>; filters: Record<string, string>; sorting: Sorting; options: Options }>();

const { filters, sort, direction, perPage, loading, sortBy, reset, hasFilters } = useTableFilters(
    () => route('imports.index'),
    {
        search: props.filters.search ?? '',
        provider: props.filters.provider ?? '',
        source_type: props.filters.source_type ?? '',
        status: props.filters.status ?? '',
    },
    props.sorting,
);

// Refresh while any import on the page is still running.
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
    timer = setInterval(() => {
        if (props.imports.data.some((i) => !i.is_finished)) router.reload({ only: ['imports'] });
    }, 3000);
});
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
    <Head title="Data imports" />
    <AppLayout :breadcrumbs="[{ title: 'Data imports', href: route('imports.index') }]">
        <PageHeader title="Data imports" description="CSV, JSON and CRM API imports, with the records created, updated and rejected by each.">
            <template #actions
                ><Button as-child
                    ><Link :href="route('imports.create')"><Plus /> New import</Link></Button
                ></template
            >
        </PageHeader>

        <TableShell :loading="loading">
            <template #toolbar>
                <SearchInput v-model="filters.search" placeholder="Search file name" />
                <div class="flex flex-wrap gap-2">
                    <FilterSelect v-model="filters.provider" :options="options.providers" placeholder="All CRMs" />
                    <FilterSelect v-model="filters.source_type" :options="options.import_source_types" placeholder="All sources" />
                    <FilterSelect v-model="filters.status" :options="options.import_statuses" placeholder="All statuses" />
                    <Button v-if="hasFilters()" variant="ghost" size="sm" class="h-9" @click="reset">Clear filters</Button>
                </div>
            </template>
            <thead class="border-b bg-muted/40">
                <tr>
                    <SortableHeader label="Started" column="created_at" :sort="sort" :direction="direction" @sort="sortBy" />
                    <Th>Source</Th>
                    <Th>Status</Th>
                    <SortableHeader label="Records" column="total_records" :sort="sort" :direction="direction" align="right" @sort="sortBy" />
                    <Th align="right">Created</Th>
                    <Th align="right">Updated</Th>
                    <SortableHeader label="Rejected" column="rejected_count" :sort="sort" :direction="direction" align="right" @sort="sortBy" />
                </tr>
            </thead>
            <tbody class="divide-y">
                <tr
                    v-for="item in imports.data"
                    :key="item.id"
                    class="cursor-pointer hover:bg-muted/40"
                    @click="router.visit(route('imports.show', item.id))"
                >
                    <td class="whitespace-nowrap px-4 py-3">
                        <Link :href="route('imports.show', item.id)" class="font-medium hover:underline" @click.stop>{{
                            dateTime(item.created_at)
                        }}</Link>
                        <p class="text-xs text-muted-foreground">{{ item.user?.name ?? 'System' }}</p>
                    </td>
                    <td class="px-4 py-3">
                        <p>{{ item.original_filename ?? 'CRM API' }}</p>
                        <p class="text-xs text-muted-foreground">{{ item.provider_label }} · {{ item.source_type_label }}</p>
                    </td>
                    <td class="px-4 py-3"><StatusBadge :status="item.status" :label="item.status_label" /></td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ number(item.total_records) }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ number(item.created_count) }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ number(item.updated_count) }}</td>
                    <td class="px-4 py-3 text-right tabular-nums" :class="item.rejected_count ? 'font-medium text-red-600' : ''">
                        {{ number(item.rejected_count) }}
                    </td>
                </tr>
            </tbody>
            <tbody v-if="!imports.data.length">
                <tr>
                    <td colspan="7">
                        <EmptyState
                            :icon="FileUp"
                            :title="hasFilters() ? 'No imports match these filters' : 'No imports yet'"
                            description="Upload a CRM export or import from the active CRM connection."
                        >
                            <Button as-child><Link :href="route('imports.create')">New import</Link></Button>
                        </EmptyState>
                    </td>
                </tr>
            </tbody>
            <template #footer><Pagination v-model:per-page="perPage" :paginator="imports" /></template>
        </TableShell>
    </AppLayout>
</template>

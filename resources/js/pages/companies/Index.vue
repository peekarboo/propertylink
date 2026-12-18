<script setup lang="ts">
import Badge from '@/components/app/Badge.vue';
import EmptyState from '@/components/app/EmptyState.vue';
import FilterSelect from '@/components/app/FilterSelect.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Pagination from '@/components/app/Pagination.vue';
import SearchInput from '@/components/app/SearchInput.vue';
import SortableHeader from '@/components/app/SortableHeader.vue';
import TableShell from '@/components/app/TableShell.vue';
import Th from '@/components/app/Th.vue';
import { Button } from '@/components/ui/button';
import { useTableFilters } from '@/composables/useTableFilters';
import AppLayout from '@/layouts/AppLayout.vue';
import { number } from '@/lib/format';
import type { Company, Paginated, Sorting } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { Building2, Plus } from 'lucide-vue-next';

const props = defineProps<{ companies: Paginated<Company>; filters: Record<string, string>; sorting: Sorting; canCreate: boolean }>();

const { filters, sort, direction, perPage, loading, sortBy, reset, hasFilters } = useTableFilters(
    () => route('companies.index'),
    { search: props.filters.search ?? '', status: props.filters.status ?? '' },
    props.sorting,
);
</script>

<template>
    <Head title="Companies" />
    <AppLayout :breadcrumbs="[{ title: 'Companies', href: route('companies.index') }]">
        <PageHeader title="Companies" description="Each company is an independent tenant with its own users, CRM connection and data.">
            <template #actions
                ><Button v-if="canCreate" as-child
                    ><Link :href="route('companies.create')"><Plus /> New company</Link></Button
                ></template
            >
        </PageHeader>

        <TableShell :loading="loading">
            <template #toolbar>
                <SearchInput v-model="filters.search" placeholder="Search name, email or town" />
                <FilterSelect
                    v-model="filters.status"
                    :options="[
                        { value: 'active', label: 'Active' },
                        { value: 'inactive', label: 'Inactive' },
                    ]"
                    placeholder="Any status"
                />
                <Button v-if="hasFilters()" variant="ghost" size="sm" class="h-9" @click="reset">Clear filters</Button>
            </template>
            <thead class="border-b bg-muted/40">
                <tr>
                    <SortableHeader label="Company" column="name" :sort="sort" :direction="direction" @sort="sortBy" />
                    <Th>Active CRM</Th>
                    <Th align="right">Users</Th>
                    <SortableHeader label="Properties" column="properties" :sort="sort" :direction="direction" align="right" @sort="sortBy" />
                    <Th align="right">Owners</Th>
                    <Th>Status</Th>
                </tr>
            </thead>
            <tbody class="divide-y">
                <tr
                    v-for="company in companies.data"
                    :key="company.id"
                    class="cursor-pointer hover:bg-muted/40"
                    @click="router.visit(route('companies.show', company.id))"
                >
                    <td class="px-4 py-3">
                        <Link :href="route('companies.show', company.id)" class="font-medium hover:underline" @click.stop>{{ company.name }}</Link>
                        <p class="text-xs text-muted-foreground">{{ [company.town, company.email].filter(Boolean).join(' · ') }}</p>
                    </td>
                    <td class="px-4 py-3">{{ company.active_connection?.provider_label ?? '—' }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ number(company.users_count) }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ number(company.properties_count) }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ number(company.owners_count) }}</td>
                    <td class="px-4 py-3">
                        <Badge :tone="company.is_active ? 'green' : 'neutral'">{{ company.is_active ? 'Active' : 'Inactive' }}</Badge>
                    </td>
                </tr>
            </tbody>
            <tbody v-if="!companies.data.length">
                <tr>
                    <td colspan="6"><EmptyState :icon="Building2" title="No companies found" /></td>
                </tr>
            </tbody>
            <template #footer><Pagination v-model:per-page="perPage" :paginator="companies" /></template>
        </TableShell>
    </AppLayout>
</template>

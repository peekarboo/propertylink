<script setup lang="ts">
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
import type { Address, Paginated, Sorting } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { MapPin, Plus } from 'lucide-vue-next';

const props = defineProps<{ addresses: Paginated<Address>; filters: Record<string, string>; sorting: Sorting; towns: string[] }>();

const { filters, sort, direction, perPage, loading, sortBy, reset, hasFilters } = useTableFilters(
    () => route('addresses.index'),
    {
        search: props.filters.search ?? '',
        town: props.filters.town ?? '',
        has_uprn: props.filters.has_uprn ?? '',
        listings: props.filters.listings ?? '',
    },
    props.sorting,
);
</script>

<template>
    <Head title="Addresses" />
    <AppLayout :breadcrumbs="[{ title: 'Addresses', href: route('addresses.index') }]">
        <PageHeader title="Addresses" description="Physical addresses, kept separate from listings so one place can be marketed many times.">
            <template #actions
                ><Button as-child
                    ><Link :href="route('addresses.create')"><Plus /> New address</Link></Button
                ></template
            >
        </PageHeader>

        <TableShell :loading="loading">
            <template #toolbar>
                <SearchInput v-model="filters.search" placeholder="Search street, building, postcode or UPRN" />
                <div class="flex flex-wrap gap-2">
                    <FilterSelect v-model="filters.town" :options="towns.map((t) => ({ value: t, label: t }))" placeholder="All towns" />
                    <FilterSelect
                        v-model="filters.has_uprn"
                        :options="[
                            { value: 'yes', label: 'Has UPRN' },
                            { value: 'no', label: 'No UPRN' },
                        ]"
                        placeholder="UPRN: any"
                    />
                    <FilterSelect
                        v-model="filters.listings"
                        :options="[{ value: 'multiple', label: 'Listed more than once' }]"
                        placeholder="Any listings"
                    />
                    <Button v-if="hasFilters()" variant="ghost" size="sm" class="h-9" @click="reset">Clear filters</Button>
                </div>
            </template>
            <thead class="border-b bg-muted/40">
                <tr>
                    <SortableHeader label="Address" column="street" :sort="sort" :direction="direction" @sort="sortBy" />
                    <SortableHeader label="Town" column="town" :sort="sort" :direction="direction" @sort="sortBy" />
                    <SortableHeader label="Postcode" column="postcode" :sort="sort" :direction="direction" @sort="sortBy" />
                    <Th>UPRN</Th>
                    <SortableHeader label="Listings" column="listings" :sort="sort" :direction="direction" align="right" @sort="sortBy" />
                </tr>
            </thead>
            <tbody class="divide-y">
                <tr
                    v-for="address in addresses.data"
                    :key="address.id"
                    class="cursor-pointer hover:bg-muted/40"
                    @click="router.visit(route('addresses.show', address.id))"
                >
                    <td class="px-4 py-3">
                        <Link :href="route('addresses.show', address.id)" class="font-medium hover:underline" @click.stop>{{
                            address.lines.slice(0, -3).join(', ') || address.lines[0]
                        }}</Link>
                        <p v-if="address.county" class="text-xs text-muted-foreground">{{ address.county }}</p>
                    </td>
                    <td class="px-4 py-3">{{ address.town ?? '—' }}</td>
                    <td class="whitespace-nowrap px-4 py-3">{{ address.postcode }}</td>
                    <td class="px-4 py-3 tabular-nums text-muted-foreground">{{ address.uprn ?? '—' }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ address.properties_count }}</td>
                </tr>
            </tbody>
            <tbody v-if="!addresses.data.length">
                <tr>
                    <td colspan="5"><EmptyState :icon="MapPin" :title="hasFilters() ? 'No addresses match these filters' : 'No addresses yet'" /></td>
                </tr>
            </tbody>
            <template #footer><Pagination v-model:per-page="perPage" :paginator="addresses" /></template>
        </TableShell>
    </AppLayout>
</template>

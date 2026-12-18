<script setup lang="ts">
import EmptyState from '@/components/app/EmptyState.vue';
import FilterSelect from '@/components/app/FilterSelect.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Pagination from '@/components/app/Pagination.vue';
import ProviderBadge from '@/components/app/ProviderBadge.vue';
import SearchInput from '@/components/app/SearchInput.vue';
import SortableHeader from '@/components/app/SortableHeader.vue';
import StatusBadge from '@/components/app/StatusBadge.vue';
import TableShell from '@/components/app/TableShell.vue';
import Th from '@/components/app/Th.vue';
import { Button } from '@/components/ui/button';
import { useTableFilters } from '@/composables/useTableFilters';
import AppLayout from '@/layouts/AppLayout.vue';
import { listingPrice } from '@/lib/format';
import type { Options, Paginated, Property, Sorting } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { Home, Plus } from 'lucide-vue-next';

const props = defineProps<{ properties: Paginated<Property>; filters: Record<string, string>; sorting: Sorting; options: Options }>();

const { filters, sort, direction, perPage, loading, sortBy, reset, hasFilters } = useTableFilters(
    () => route('properties.index'),
    {
        search: props.filters.search ?? '',
        status: props.filters.status ?? '',
        property_type: props.filters.property_type ?? '',
        tenure: props.filters.tenure ?? '',
        market: props.filters.market ?? '',
        source_provider: props.filters.source_provider ?? '',
        min_bedrooms: props.filters.min_bedrooms ?? '',
    },
    props.sorting,
);

const bedroomOptions = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n}+ bedrooms` }));
const markets = [
    { value: 'sales', label: 'Sales' },
    { value: 'lettings', label: 'Lettings' },
];
const sources = [...props.options.providers, { value: 'manual', label: 'Manual' }];
</script>

<template>
    <Head title="Properties" />
    <AppLayout :breadcrumbs="[{ title: 'Properties', href: route('properties.index') }]">
        <PageHeader title="Properties" description="Every property listing, whether imported from a CRM or created here.">
            <template #actions>
                <Button as-child
                    ><Link :href="route('properties.create')"><Plus /> New property</Link></Button
                >
            </template>
        </PageHeader>

        <TableShell :loading="loading">
            <template #toolbar>
                <SearchInput v-model="filters.search" placeholder="Search address, postcode, UPRN or reference" />
                <div class="flex flex-wrap gap-2">
                    <FilterSelect v-model="filters.status" :options="options.statuses" placeholder="All statuses" />
                    <FilterSelect v-model="filters.market" :options="markets" placeholder="Sales & lettings" />
                    <FilterSelect v-model="filters.property_type" :options="options.property_types" placeholder="All types" />
                    <FilterSelect v-model="filters.min_bedrooms" :options="bedroomOptions" placeholder="Any bedrooms" />
                    <FilterSelect v-model="filters.tenure" :options="options.tenures" placeholder="Any tenure" />
                    <FilterSelect v-model="filters.source_provider" :options="sources" placeholder="All sources" />
                    <Button v-if="hasFilters()" variant="ghost" size="sm" class="h-9" @click="reset">Clear filters</Button>
                </div>
            </template>

            <thead class="border-b bg-muted/40">
                <tr>
                    <SortableHeader label="Address" column="postcode" :sort="sort" :direction="direction" @sort="sortBy" />
                    <Th>Type</Th>
                    <SortableHeader label="Beds" column="bedrooms" :sort="sort" :direction="direction" @sort="sortBy" />
                    <SortableHeader label="Price" column="asking_price" :sort="sort" :direction="direction" align="right" @sort="sortBy" />
                    <SortableHeader label="Status" column="status" :sort="sort" :direction="direction" @sort="sortBy" />
                    <Th>Source</Th>
                    <SortableHeader label="Added" column="created_at" :sort="sort" :direction="direction" @sort="sortBy" />
                </tr>
            </thead>
            <tbody class="divide-y">
                <tr
                    v-for="property in properties.data"
                    :key="property.id"
                    class="cursor-pointer hover:bg-muted/40"
                    @click="router.visit(route('properties.show', property.id))"
                >
                    <td class="max-w-xs px-4 py-3">
                        <Link :href="route('properties.show', property.id)" class="font-medium hover:underline" @click.stop>
                            {{ property.address?.lines.slice(0, -1).join(', ') }}
                        </Link>
                        <p class="text-xs text-muted-foreground">
                            {{ property.address?.postcode }} <span v-if="property.external_reference">· {{ property.external_reference }}</span>
                        </p>
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-muted-foreground">{{ property.property_type_label ?? '—' }}</td>
                    <td class="px-4 py-3 tabular-nums">{{ property.bedrooms ?? '—' }}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">{{ listingPrice(property) }}</td>
                    <td class="px-4 py-3"><StatusBadge :status="property.status" :label="property.status_label" /></td>
                    <td class="px-4 py-3"><ProviderBadge :provider="property.source_provider" :label="property.source_provider_label" /></td>
                    <td class="whitespace-nowrap px-4 py-3 text-muted-foreground">{{ new Date(property.created_at).toLocaleDateString('en-GB') }}</td>
                </tr>
            </tbody>
            <tbody v-if="!properties.data.length">
                <tr>
                    <td colspan="7">
                        <EmptyState
                            :icon="Home"
                            :title="hasFilters() ? 'No properties match these filters' : 'No properties yet'"
                            :description="
                                hasFilters()
                                    ? 'Try removing a filter or searching for something else.'
                                    : 'Import from a CRM or add a property manually.'
                            "
                        >
                            <Button v-if="hasFilters()" variant="outline" size="sm" @click="reset">Clear filters</Button>
                        </EmptyState>
                    </td>
                </tr>
            </tbody>
            <template #footer>
                <Pagination v-model:per-page="perPage" :paginator="properties" />
            </template>
        </TableShell>
    </AppLayout>
</template>

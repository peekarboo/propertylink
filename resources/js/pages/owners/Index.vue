<script setup lang="ts">
import EmptyState from '@/components/app/EmptyState.vue';
import FilterSelect from '@/components/app/FilterSelect.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Pagination from '@/components/app/Pagination.vue';
import ProviderBadge from '@/components/app/ProviderBadge.vue';
import RoleBadges from '@/components/app/RoleBadges.vue';
import SearchInput from '@/components/app/SearchInput.vue';
import SortableHeader from '@/components/app/SortableHeader.vue';
import TableShell from '@/components/app/TableShell.vue';
import Th from '@/components/app/Th.vue';
import { Button } from '@/components/ui/button';
import { useTableFilters } from '@/composables/useTableFilters';
import AppLayout from '@/layouts/AppLayout.vue';
import type { Options, Owner, Paginated, Sorting } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { Plus, Users } from 'lucide-vue-next';
import { computed } from 'vue';

const props = defineProps<{
    owners: Paginated<Owner>;
    filters: Record<string, string>;
    sorting: Sorting;
    role: 'vendor' | 'landlord' | null;
    options: Options;
}>();

const page = computed(() => {
    if (props.role === 'vendor')
        return { title: 'Vendors', route: 'vendors.index', description: 'Owners selling at least one property. Roles are recorded per property.' };
    if (props.role === 'landlord')
        return {
            title: 'Landlords',
            route: 'landlords.index',
            description: 'Owners letting at least one property. Roles are recorded per property.',
        };
    return { title: 'Owners', route: 'owners.index', description: 'Individuals and organisations associated with one or more properties.' };
});

const { filters, sort, direction, perPage, loading, sortBy, reset, hasFilters } = useTableFilters(
    () => route(page.value.route),
    {
        search: props.filters.search ?? '',
        owner_type: props.filters.owner_type ?? '',
        source_provider: props.filters.source_provider ?? '',
        ...(props.role ? {} : { role: props.filters.role ?? '' }),
    },
    props.sorting,
);

const roleOptions = [
    { value: 'vendor', label: 'Vendors' },
    { value: 'landlord', label: 'Landlords' },
    { value: 'both', label: 'Vendor and landlord' },
];
</script>

<template>
    <Head :title="page.title" />
    <AppLayout :breadcrumbs="[{ title: page.title, href: route(page.route) }]">
        <PageHeader :title="page.title" :description="page.description">
            <template #actions
                ><Button as-child
                    ><Link :href="route('owners.create')"><Plus /> New owner</Link></Button
                ></template
            >
        </PageHeader>

        <TableShell :loading="loading">
            <template #toolbar>
                <SearchInput v-model="filters.search" placeholder="Search name, email, phone or reference" />
                <div class="flex flex-wrap gap-2">
                    <FilterSelect v-if="!role" v-model="filters.role" :options="roleOptions" placeholder="Any role" />
                    <FilterSelect v-model="filters.owner_type" :options="options.owner_types" placeholder="Individuals & organisations" />
                    <FilterSelect
                        v-model="filters.source_provider"
                        :options="[...options.providers, { value: 'manual', label: 'Manual' }]"
                        placeholder="All sources"
                    />
                    <Button v-if="hasFilters()" variant="ghost" size="sm" class="h-9" @click="reset">Clear filters</Button>
                </div>
            </template>
            <thead class="border-b bg-muted/40">
                <tr>
                    <SortableHeader label="Name" column="display_name" :sort="sort" :direction="direction" @sort="sortBy" />
                    <SortableHeader label="Contact" column="email" :sort="sort" :direction="direction" @sort="sortBy" />
                    <Th>Roles</Th>
                    <SortableHeader label="Properties" column="properties" :sort="sort" :direction="direction" align="right" @sort="sortBy" />
                    <Th>Source</Th>
                </tr>
            </thead>
            <tbody class="divide-y">
                <tr
                    v-for="owner in owners.data"
                    :key="owner.id"
                    class="cursor-pointer hover:bg-muted/40"
                    @click="router.visit(route('owners.show', owner.id))"
                >
                    <td class="px-4 py-3">
                        <Link :href="route('owners.show', owner.id)" class="font-medium hover:underline" @click.stop>{{ owner.display_name }}</Link>
                        <p class="text-xs capitalize text-muted-foreground">{{ owner.owner_type }}</p>
                    </td>
                    <td class="px-4 py-3">
                        <p>{{ owner.email ?? '—' }}</p>
                        <p class="text-xs text-muted-foreground">{{ owner.mobile ?? owner.phone ?? '' }}</p>
                    </td>
                    <td class="px-4 py-3">
                        <RoleBadges :vendor="(owner.vendor_count ?? 0) > 0" :landlord="(owner.landlord_count ?? 0) > 0" />
                        <p class="mt-1 text-xs text-muted-foreground">
                            <span v-if="owner.vendor_count">Selling {{ owner.vendor_count }}</span>
                            <span v-if="owner.vendor_count && owner.landlord_count"> · </span>
                            <span v-if="owner.landlord_count">Letting {{ owner.landlord_count }}</span>
                        </p>
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ owner.properties_count }}</td>
                    <td class="px-4 py-3"><ProviderBadge :provider="owner.source_provider" :label="owner.source_provider_label" /></td>
                </tr>
            </tbody>
            <tbody v-if="!owners.data.length">
                <tr>
                    <td colspan="5">
                        <EmptyState
                            :icon="Users"
                            :title="hasFilters() ? `No ${page.title.toLowerCase()} match these filters` : `No ${page.title.toLowerCase()} yet`"
                        />
                    </td>
                </tr>
            </tbody>
            <template #footer><Pagination v-model:per-page="perPage" :paginator="owners" /></template>
        </TableShell>
    </AppLayout>
</template>

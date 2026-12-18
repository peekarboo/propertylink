<script setup lang="ts">
import EmptyState from '@/components/app/EmptyState.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import StatCard from '@/components/app/StatCard.vue';
import StatusBadge from '@/components/app/StatusBadge.vue';
import BarList from '@/components/app/charts/BarList.vue';
import ColumnChart from '@/components/app/charts/ColumnChart.vue';
import { Button } from '@/components/ui/button';
import AppLayout from '@/layouts/AppLayout.vue';
import { dateTime, money, number } from '@/lib/format';
import type { Activity, DataImport, SharedData } from '@/types';
import { Head, Link, usePage } from '@inertiajs/vue3';
import { Activity as ActivityIcon, FileUp, Home, KeyRound, MapPin, PlugZap, Tag, Users } from 'lucide-vue-next';
import { computed } from 'vue';

interface Stats {
    totals: Record<string, number>;
    statuses: { value: string; label: string; count: number }[];
    types: { value: string; label: string; count: number }[];
    houses_vs_flats: { houses: number; flats: number };
    averages: { asking_price: number; monthly_rent: number };
    listings_by_month: { month: string; label: string; count: number }[];
}

const props = defineProps<{ stats: Stats; recentActivity: Activity[]; recentImports: DataImport[] }>();
const page = usePage<SharedData>();
const company = computed(() => page.props.currentCompany);

const statusItems = computed(() =>
    props.stats.statuses.map((s) => ({ label: s.label, count: s.count, href: route('properties.index', { status: s.value }) })),
);
const typeItems = computed(() =>
    [...props.stats.types]
        .sort((a, b) => b.count - a.count)
        .map((t) => ({ label: t.label, count: t.count, href: route('properties.index', { property_type: t.value }) })),
);
const isEmpty = computed(() => props.stats.totals.properties === 0);
</script>

<template>
    <Head title="Dashboard" />

    <AppLayout :breadcrumbs="[{ title: 'Dashboard', href: route('dashboard') }]">
        <PageHeader
            :title="company?.name ?? 'Dashboard'"
            description="Live overview of the properties, owners, vendors and landlords held for this company."
        >
            <template #actions>
                <Button variant="outline" as-child
                    ><Link :href="route('imports.create')"><FileUp /> Import data</Link></Button
                >
                <Button as-child
                    ><Link :href="route('properties.create')"><Home /> New property</Link></Button
                >
            </template>
        </PageHeader>

        <div
            v-if="!company?.active_connection"
            class="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between"
        >
            <span
                ><strong class="font-medium">No active CRM connection.</strong> Connect a CRM to import properties from its API, or upload a CSV/JSON
                export.</span
            >
            <Button size="sm" variant="outline" as-child
                ><Link :href="route('crm-connections.index')"><PlugZap /> Set up a connection</Link></Button
            >
        </div>

        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
                label="Properties"
                :value="stats.totals.properties"
                :icon="Home"
                :href="route('properties.index')"
                :hint="`${number(stats.houses_vs_flats.houses)} houses · ${number(stats.houses_vs_flats.flats)} flats`"
            />
            <StatCard
                label="Owners"
                :value="stats.totals.owners"
                :icon="Users"
                :href="route('owners.index')"
                :hint="`${number(stats.totals.multi_property_owners)} own more than one property`"
            />
            <StatCard
                label="Vendors"
                :value="stats.totals.vendors"
                :icon="Tag"
                :href="route('vendors.index')"
                :hint="`Average asking price ${money(stats.averages.asking_price || null)}`"
            />
            <StatCard
                label="Landlords"
                :value="stats.totals.landlords"
                :icon="KeyRound"
                :href="route('landlords.index')"
                :hint="`${number(stats.totals.vendor_and_landlord)} are also vendors`"
            />
        </div>
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
                label="Addresses"
                :value="stats.totals.addresses"
                :icon="MapPin"
                :href="route('addresses.index')"
                hint="Physical places, each with one or more listings"
            />
            <StatCard
                label="Average rent (to let)"
                :value="stats.averages.monthly_rent ? money(stats.averages.monthly_rent) : '—'"
                hint="Per calendar month"
            />
            <StatCard label="Activity (30 days)" :value="stats.totals.activities_30_days" :icon="ActivityIcon" :href="route('activity.index')" />
            <StatCard label="Imports" :value="stats.totals.imports" :icon="FileUp" :href="route('imports.index')" />
        </div>

        <EmptyState
            v-if="isEmpty"
            title="No properties yet"
            description="Import data from a CRM export or the CRM API, or add a property manually."
            class="rounded-xl border bg-card"
        >
            <div class="flex gap-2">
                <Button variant="outline" as-child><Link :href="route('imports.create')">Import data</Link></Button>
                <Button as-child><Link :href="route('properties.create')">Add a property</Link></Button>
            </div>
        </EmptyState>

        <template v-else>
            <div class="grid gap-4 lg:grid-cols-2">
                <Panel title="Properties by status" description="Select a status to see those properties">
                    <BarList :items="statusItems" title="Status" />
                </Panel>
                <Panel title="Properties by type">
                    <BarList :items="typeItems" title="Property type" />
                </Panel>
            </div>
            <Panel title="New listings per month" description="Listings created in the last 12 months">
                <ColumnChart :items="stats.listings_by_month" title="New listings per month" value-label="listings" />
            </Panel>
        </template>

        <div class="grid gap-4 lg:grid-cols-5">
            <Panel title="Recent activity" class="lg:col-span-3" flush>
                <template #actions><Link :href="route('activity.index')" class="text-xs text-primary hover:underline">View all</Link></template>
                <ul v-if="recentActivity.length" class="divide-y">
                    <li v-for="activity in recentActivity" :key="activity.id" class="flex items-start justify-between gap-4 px-5 py-3 text-sm">
                        <div class="min-w-0">
                            <p class="font-medium">{{ activity.description ?? activity.event_label }}</p>
                            <Link
                                v-if="activity.property"
                                :href="route('properties.show', activity.property.id)"
                                class="block truncate text-xs text-muted-foreground hover:text-foreground"
                            >
                                {{ activity.property.address }}
                            </Link>
                        </div>
                        <div class="shrink-0 text-right text-xs text-muted-foreground">
                            <p>{{ dateTime(activity.event_date) }}</p>
                            <p>{{ activity.source_label }}</p>
                        </div>
                    </li>
                </ul>
                <EmptyState v-else title="No activity yet" />
            </Panel>
            <Panel title="Recent imports" class="lg:col-span-2" flush>
                <template #actions><Link :href="route('imports.index')" class="text-xs text-primary hover:underline">View all</Link></template>
                <ul v-if="recentImports.length" class="divide-y">
                    <li v-for="item in recentImports" :key="item.id">
                        <Link
                            :href="route('imports.show', item.id)"
                            class="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-accent/50"
                        >
                            <div class="min-w-0">
                                <p class="truncate font-medium">{{ item.original_filename ?? `${item.provider_label} API` }}</p>
                                <p class="text-xs text-muted-foreground">
                                    {{ number(item.created_count) }} created · {{ number(item.updated_count) }} updated ·
                                    {{ number(item.rejected_count) }} rejected
                                </p>
                            </div>
                            <StatusBadge :status="item.status" :label="item.status_label" />
                        </Link>
                    </li>
                </ul>
                <EmptyState v-else title="No imports yet" description="Upload a CSV or JSON file, or import from the CRM API." />
            </Panel>
        </div>
    </AppLayout>
</template>

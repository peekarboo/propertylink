<script setup lang="ts">
import DefinitionList from '@/components/app/DefinitionList.vue';
import EmptyState from '@/components/app/EmptyState.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import ProviderBadge from '@/components/app/ProviderBadge.vue';
import RoleBadges from '@/components/app/RoleBadges.vue';
import StatusBadge from '@/components/app/StatusBadge.vue';
import Th from '@/components/app/Th.vue';
import { Button } from '@/components/ui/button';
import AppLayout from '@/layouts/AppLayout.vue';
import { date, listingPrice } from '@/lib/format';
import type { Owner, OwnershipSummary } from '@/types';
import { Head, Link } from '@inertiajs/vue3';
import { Home, Pencil } from 'lucide-vue-next';

defineProps<{ owner: Owner; ownerships: OwnershipSummary[]; roleSummary: { vendor: number; landlord: number } }>();
</script>

<template>
    <Head :title="owner.display_name" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Owners', href: route('owners.index') },
            { title: owner.display_name, href: route('owners.show', owner.id) },
        ]"
    >
        <PageHeader :title="owner.display_name" :description="owner.owner_type === 'organisation' ? 'Organisation' : 'Individual'">
            <template #meta>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                    <RoleBadges :vendor="roleSummary.vendor > 0" :landlord="roleSummary.landlord > 0" />
                    <ProviderBadge :provider="owner.source_provider" :label="owner.source_provider_label" />
                </div>
            </template>
            <template #actions
                ><Button as-child
                    ><Link :href="route('owners.edit', owner.id)"><Pencil /> Edit</Link></Button
                ></template
            >
        </PageHeader>

        <div class="grid gap-6 lg:grid-cols-3">
            <Panel title="Contact details">
                <DefinitionList
                    class="!grid-cols-1"
                    :items="[
                        { label: 'Email', value: owner.email },
                        { label: 'Phone', value: owner.phone },
                        { label: 'Mobile', value: owner.mobile },
                        {
                            label: 'Correspondence address',
                            value: [owner.correspondence_address, owner.correspondence_postcode].filter(Boolean).join(', '),
                        },
                        { label: 'External reference', value: owner.external_reference },
                        { label: 'Source', value: owner.source_provider_label },
                        { label: 'Internal ID', value: owner.id },
                    ]"
                />
                <p v-if="owner.notes" class="mt-4 whitespace-pre-line border-t pt-4 text-sm text-muted-foreground">{{ owner.notes }}</p>
            </Panel>

            <Panel
                title="Properties and roles"
                :description="`Vendor for ${roleSummary.vendor}, landlord for ${roleSummary.landlord} of ${ownerships.length} propert${ownerships.length === 1 ? 'y' : 'ies'}`"
                class="lg:col-span-2"
                flush
            >
                <table v-if="ownerships.length" class="w-full text-sm">
                    <thead class="border-b bg-muted/40">
                        <tr>
                            <Th>Property</Th
                            ><Th>Role here</Th
                            ><Th>Status</Th
                            ><Th align="right">Price</Th
                            ><Th>Since</Th>
                        </tr>
                    </thead>
                    <tbody class="divide-y">
                        <tr v-for="ownership in ownerships" :key="ownership.id" class="hover:bg-muted/40">
                            <td class="px-4 py-3">
                                <Link :href="route('properties.show', ownership.property!.id)" class="font-medium hover:underline">{{
                                    ownership.property!.address
                                }}</Link>
                                <p class="text-xs text-muted-foreground">{{ ownership.property!.property_type_label ?? '' }}</p>
                            </td>
                            <td class="px-4 py-3"><RoleBadges :vendor="ownership.is_vendor" :landlord="ownership.is_landlord" /></td>
                            <td class="px-4 py-3"><StatusBadge :status="ownership.property!.status" :label="ownership.property!.status_label" /></td>
                            <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">{{ listingPrice(ownership.property!) }}</td>
                            <td class="whitespace-nowrap px-4 py-3 text-muted-foreground">{{ date(ownership.started_at) }}</td>
                        </tr>
                    </tbody>
                </table>
                <EmptyState
                    v-else
                    :icon="Home"
                    title="Not associated with any properties"
                    description="Associate this owner from a property's page."
                />
            </Panel>
        </div>
    </AppLayout>
</template>

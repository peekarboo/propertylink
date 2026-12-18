<script setup lang="ts">
import DefinitionList from '@/components/app/DefinitionList.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import ProviderBadge from '@/components/app/ProviderBadge.vue';
import StatusBadge from '@/components/app/StatusBadge.vue';
import Th from '@/components/app/Th.vue';
import { Button } from '@/components/ui/button';
import AppLayout from '@/layouts/AppLayout.vue';
import { date, listingPrice } from '@/lib/format';
import type { Address, Property } from '@/types';
import { Head, Link } from '@inertiajs/vue3';
import { Pencil, Plus } from 'lucide-vue-next';

const props = defineProps<{ address: Address; listings: Property[] }>();
const title = props.address.lines.slice(0, 2).join(', ');
</script>

<template>
    <Head :title="title" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Addresses', href: route('addresses.index') },
            { title, href: route('addresses.show', address.id) },
        ]"
    >
        <PageHeader :title="title" :description="address.single_line">
            <template #actions>
                <Button variant="outline" as-child
                    ><Link :href="route('properties.create', { address: address.id })"><Plus /> New listing here</Link></Button
                >
                <Button as-child
                    ><Link :href="route('addresses.edit', address.id)"><Pencil /> Edit</Link></Button
                >
            </template>
        </PageHeader>

        <div class="grid gap-6 lg:grid-cols-3">
            <Panel title="Address details">
                <DefinitionList
                    class="!grid-cols-1"
                    :items="[
                        { label: 'Flat / unit', value: address.flat_number },
                        { label: 'Building name', value: address.building_name },
                        { label: 'Building number', value: address.building_number },
                        { label: 'Street', value: address.street },
                        { label: 'Locality', value: address.locality },
                        { label: 'Town / city', value: address.town },
                        { label: 'County', value: address.county },
                        { label: 'Postcode', value: address.postcode },
                        { label: 'UPRN', value: address.uprn },
                        { label: 'Internal ID', value: address.id },
                    ]"
                />
            </Panel>
            <Panel
                title="Listing history"
                :description="`${listings.length} listing${listings.length === 1 ? '' : 's'} for this address`"
                class="lg:col-span-2"
                flush
            >
                <table v-if="listings.length" class="w-full text-sm">
                    <thead class="border-b bg-muted/40">
                        <tr>
                            <Th>Added</Th
                            ><Th>Status</Th
                            ><Th align="right">Price</Th
                            ><Th>Source</Th
                            ><Th>Reference</Th>
                        </tr>
                    </thead>
                    <tbody class="divide-y">
                        <tr v-for="listing in listings" :key="listing.id" class="hover:bg-muted/40">
                            <td class="px-4 py-3">
                                <Link :href="route('properties.show', listing.id)" class="font-medium hover:underline">{{
                                    date(listing.created_at)
                                }}</Link>
                            </td>
                            <td class="px-4 py-3"><StatusBadge :status="listing.status" :label="listing.status_label" /></td>
                            <td class="px-4 py-3 text-right tabular-nums">{{ listingPrice(listing) }}</td>
                            <td class="px-4 py-3"><ProviderBadge :provider="listing.source_provider" :label="listing.source_provider_label" /></td>
                            <td class="px-4 py-3 text-xs text-muted-foreground">{{ listing.external_reference ?? '—' }}</td>
                        </tr>
                    </tbody>
                </table>
                <p v-else class="px-5 py-6 text-sm text-muted-foreground">This address has not been listed yet.</p>
            </Panel>
        </div>
    </AppLayout>
</template>

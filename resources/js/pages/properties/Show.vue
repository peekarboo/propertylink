<script setup lang="ts">
import ConfirmDialog from '@/components/app/ConfirmDialog.vue';
import DefinitionList from '@/components/app/DefinitionList.vue';
import EmptyState from '@/components/app/EmptyState.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import ProviderBadge from '@/components/app/ProviderBadge.vue';
import RoleBadges from '@/components/app/RoleBadges.vue';
import StatusBadge from '@/components/app/StatusBadge.vue';
import ActivityTimeline from '@/components/property/ActivityTimeline.vue';
import AddOwnerDialog from '@/components/property/AddOwnerDialog.vue';
import RecordActivityDialog from '@/components/property/RecordActivityDialog.vue';
import { Button } from '@/components/ui/button';
import AppLayout from '@/layouts/AppLayout.vue';
import { date, dateTime, listingPrice, money, rent } from '@/lib/format';
import type { Activity, Options, OwnershipSummary, Property } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { Pencil, Plus, Trash2, Users } from 'lucide-vue-next';
import { computed, ref } from 'vue';

const props = defineProps<{
    property: Property;
    activities: Activity[];
    otherListings: Property[];
    sourceData: Record<string, unknown> | null;
    options: Options;
}>();

const addOwnerOpen = ref(false);
const activityOpen = ref(false);
const removing = ref<OwnershipSummary | null>(null);
const confirmOpen = ref(false);
const showSource = ref(false);
const title = computed(() => props.property.address?.lines.slice(0, 2).join(', ') ?? 'Property');

function toggleRole(ownership: OwnershipSummary, role: 'is_vendor' | 'is_landlord') {
    router.patch(route('ownerships.update', ownership.id), { [role]: !ownership[role] }, { preserveScroll: true });
}

function confirmRemove(ownership: OwnershipSummary) {
    removing.value = ownership;
    confirmOpen.value = true;
}

function remove() {
    if (!removing.value) return;
    router.delete(route('ownerships.destroy', removing.value.id), { preserveScroll: true, onFinish: () => (confirmOpen.value = false) });
}
</script>

<template>
    <Head :title="title" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Properties', href: route('properties.index') },
            { title, href: route('properties.show', property.id) },
        ]"
    >
        <PageHeader :title="title" :description="property.address?.single_line">
            <template #meta>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                    <StatusBadge :status="property.status" :label="property.status_label" />
                    <ProviderBadge :provider="property.source_provider" :label="property.source_provider_label" />
                    <span class="text-sm font-semibold">{{ listingPrice(property) }}</span>
                </div>
            </template>
            <template #actions>
                <Button variant="outline" @click="activityOpen = true"><Plus /> Record activity</Button>
                <Button as-child
                    ><Link :href="route('properties.edit', property.id)"><Pencil /> Edit</Link></Button
                >
            </template>
        </PageHeader>

        <div class="grid gap-6 lg:grid-cols-3">
            <div class="space-y-6 lg:col-span-2">
                <Panel title="Listing details">
                    <DefinitionList
                        :items="[
                            { label: 'Property type', value: property.property_type_label },
                            { label: 'Tenure', value: property.tenure_label },
                            { label: 'Bedrooms', value: property.bedrooms },
                            { label: 'Bathrooms', value: property.bathrooms },
                            { label: 'Asking price', value: money(property.asking_price) },
                            { label: 'Rent', value: rent(property.rental_price, property.rent_frequency) },
                            { label: 'Listed on', value: date(property.listed_at) },
                            { label: 'Internal ID', value: property.id },
                        ]"
                    />
                    <p v-if="property.summary" class="mt-5 border-t pt-4 text-sm text-muted-foreground">{{ property.summary }}</p>
                </Panel>

                <Panel title="Owners" description="Vendor and landlord roles apply to this property only." flush>
                    <template #actions
                        ><Button size="sm" variant="outline" @click="addOwnerOpen = true"><Plus /> Associate owner</Button></template
                    >
                    <ul v-if="property.owners?.length" class="divide-y">
                        <li
                            v-for="ownership in property.owners"
                            :key="ownership.id"
                            class="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                            <div class="min-w-0">
                                <Link :href="route('owners.show', ownership.owner!.id)" class="font-medium hover:underline">{{
                                    ownership.owner!.display_name
                                }}</Link>
                                <span v-if="ownership.is_primary_contact" class="ml-2 text-xs text-muted-foreground">Primary contact</span>
                                <p class="text-xs text-muted-foreground">
                                    {{ ownership.owner!.email ?? 'No email' }} · {{ ownership.owner!.phone ?? 'No phone' }}
                                    <span v-if="ownership.ownership_share !== null"> · {{ ownership.ownership_share }}% share</span>
                                </p>
                            </div>
                            <div class="flex items-center gap-2">
                                <RoleBadges :vendor="ownership.is_vendor" :landlord="ownership.is_landlord" />
                                <Button size="sm" variant="ghost" :aria-pressed="ownership.is_vendor" @click="toggleRole(ownership, 'is_vendor')">{{
                                    ownership.is_vendor ? 'Remove vendor' : 'Make vendor'
                                }}</Button>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    :aria-pressed="ownership.is_landlord"
                                    @click="toggleRole(ownership, 'is_landlord')"
                                    >{{ ownership.is_landlord ? 'Remove landlord' : 'Make landlord' }}</Button
                                >
                                <Button size="icon" variant="ghost" aria-label="Remove owner" @click="confirmRemove(ownership)"
                                    ><Trash2 class="text-muted-foreground"
                                /></Button>
                            </div>
                        </li>
                    </ul>
                    <EmptyState v-else :icon="Users" title="No owners associated" description="Associate the vendor or landlord for this property.">
                        <Button size="sm" @click="addOwnerOpen = true"><Plus /> Associate owner</Button>
                    </EmptyState>
                </Panel>

                <Panel title="Activity timeline" :description="`${activities.length} event${activities.length === 1 ? '' : 's'}, newest first`">
                    <ActivityTimeline v-if="activities.length" :activities="activities" />
                    <EmptyState v-else title="No activity recorded" />
                </Panel>
            </div>

            <div class="space-y-6">
                <Panel title="Address">
                    <address class="text-sm not-italic leading-6">
                        <span v-for="line in property.address?.lines" :key="line" class="block">{{ line }}</span>
                    </address>
                    <p class="mt-3 text-xs text-muted-foreground">UPRN: {{ property.address?.uprn ?? 'not recorded' }}</p>
                    <Link :href="route('addresses.show', property.address!.id)" class="mt-3 inline-block text-sm text-primary hover:underline"
                        >View address and listing history</Link
                    >
                </Panel>

                <Panel title="Other listings at this address" flush>
                    <ul v-if="otherListings.length" class="divide-y">
                        <li v-for="listing in otherListings" :key="listing.id">
                            <Link
                                :href="route('properties.show', listing.id)"
                                class="flex items-center justify-between gap-2 px-5 py-3 text-sm hover:bg-accent/50"
                            >
                                <span>
                                    <span class="block font-medium">{{ listingPrice(listing) }}</span>
                                    <span class="text-xs text-muted-foreground"
                                        >{{ listing.source_provider_label }} · added {{ date(listing.created_at) }}</span
                                    >
                                </span>
                                <StatusBadge :status="listing.status" :label="listing.status_label" />
                            </Link>
                        </li>
                    </ul>
                    <p v-else class="px-5 py-4 text-sm text-muted-foreground">This is the only listing for this address.</p>
                </Panel>

                <Panel title="Source">
                    <DefinitionList
                        class="!grid-cols-1"
                        :items="[
                            { label: 'CRM', value: property.source_provider_label },
                            { label: 'External reference', value: property.external_reference },
                            { label: 'CRM status value', value: property.external_status },
                            { label: 'Connection', value: property.crm_connection?.name },
                            { label: 'Created in CRM', value: dateTime(property.external_created_at) },
                            { label: 'Updated in CRM', value: dateTime(property.external_updated_at) },
                            { label: 'Created here', value: dateTime(property.created_at) },
                            { label: 'Updated here', value: dateTime(property.updated_at) },
                        ]"
                    />
                    <p v-if="property.source_import" class="mt-4 text-sm">
                        Last imported by
                        <Link :href="route('imports.show', property.source_import.id)" class="text-primary hover:underline">
                            {{ property.source_import.original_filename ?? 'CRM API import' }}
                        </Link>
                    </p>
                    <div v-if="sourceData" class="mt-4 border-t pt-4">
                        <button
                            type="button"
                            class="text-sm text-primary hover:underline"
                            :aria-expanded="showSource"
                            @click="showSource = !showSource"
                        >
                            {{ showSource ? 'Hide' : 'Show' }} original CRM record
                        </button>
                        <pre v-if="showSource" class="mt-2 max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs">{{
                            JSON.stringify(sourceData, null, 2)
                        }}</pre>
                    </div>
                </Panel>
            </div>
        </div>

        <AddOwnerDialog v-model:open="addOwnerOpen" :property-id="property.id" />
        <RecordActivityDialog v-model:open="activityOpen" :property-id="property.id" :types="options.activity_types" />
        <ConfirmDialog
            v-model:open="confirmOpen"
            title="Remove owner from property?"
            :description="`${removing?.owner?.display_name} will no longer be associated with this property. The owner record itself is kept.`"
            confirm-label="Remove"
            destructive
            @confirm="remove"
        />
    </AppLayout>
</template>

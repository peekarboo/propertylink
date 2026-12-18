<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import SelectInput from '@/components/app/SelectInput.vue';
import TextArea from '@/components/app/TextArea.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppLayout from '@/layouts/AppLayout.vue';
import type { Address, Options, Property } from '@/types';
import { Head, Link, useForm } from '@inertiajs/vue3';
import { useDebounceFn } from '@vueuse/core';
import { LoaderCircle } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';

const props = defineProps<{ property: Property | null; address: Address | null; options: Options }>();
const editing = computed(() => props.property !== null);

const addressFields = [
    'flat_number',
    'building_name',
    'building_number',
    'street',
    'address_line_1',
    'locality',
    'town',
    'county',
    'postcode',
    'uprn',
] as const;
const blankAddress = Object.fromEntries(addressFields.map((f) => [f, (props.address?.[f] as string | null) ?? ''])) as Record<
    (typeof addressFields)[number],
    string
>;

const addressMode = ref<'existing' | 'new'>(!editing.value && props.address ? 'existing' : 'new');
const selectedAddress = ref<{ id: string; single_line: string } | null>(
    !editing.value && props.address ? { id: props.address.id, single_line: props.address.single_line } : null,
);

const form = useForm({
    address_id: '' as string,
    address: { ...blankAddress },
    property_type: props.property?.property_type ?? '',
    bedrooms: props.property?.bedrooms ?? ('' as number | ''),
    bathrooms: props.property?.bathrooms ?? ('' as number | ''),
    tenure: props.property?.tenure ?? '',
    status: props.property?.status ?? 'for_sale',
    asking_price: props.property?.asking_price ?? ('' as number | ''),
    rental_price: props.property?.rental_price ?? ('' as number | ''),
    rent_frequency: props.property?.rent_frequency ?? 'pcm',
    summary: props.property?.summary ?? '',
    listed_at: props.property?.listed_at?.slice(0, 10) ?? '',
    source_provider: props.property?.source_provider ?? '',
    external_reference: props.property?.external_reference ?? '',
});

const isLettings = computed(() => ['to_let', 'let_agreed', 'let'].includes(form.status));

// Existing-address search.
const addressSearch = ref('');
const addressResults = ref<{ id: string; single_line: string; uprn: string | null }[]>([]);
const searching = ref(false);
const searchAddresses = useDebounceFn(async () => {
    if (addressSearch.value.trim().length < 2) {
        addressResults.value = [];
        return;
    }
    searching.value = true;
    try {
        const response = await fetch(route('addresses.options', { search: addressSearch.value }), { headers: { Accept: 'application/json' } });
        addressResults.value = (await response.json()).data;
    } finally {
        searching.value = false;
    }
}, 300);
watch(addressSearch, searchAddresses);

function submit() {
    form.transform((data) => {
        const payload: Record<string, unknown> = { ...data };
        if (!editing.value && addressMode.value === 'existing') {
            payload.address_id = selectedAddress.value?.id ?? '';
            delete payload.address;
        } else {
            delete payload.address_id;
        }
        if (!isLettings.value) payload.rent_frequency = payload.rental_price === '' ? '' : payload.rent_frequency;
        return payload;
    });

    if (editing.value) form.patch(route('properties.update', props.property!.id), { preserveScroll: true });
    else form.post(route('properties.store'), { preserveScroll: true });
}

const err = (key: string) => (form.errors as Record<string, string>)[key];
</script>

<template>
    <Head :title="editing ? 'Edit property' : 'New property'" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Properties', href: route('properties.index') },
            ...(editing ? [{ title: property!.address?.lines[0] ?? 'Property', href: route('properties.show', property!.id) }] : []),
            { title: editing ? 'Edit' : 'New', href: '#' },
        ]"
    >
        <PageHeader
            :title="editing ? 'Edit property' : 'New property'"
            description="A property listing belongs to a physical address. The same address can be listed many times over its life."
        />

        <form class="grid gap-6 lg:grid-cols-3" novalidate @submit.prevent="submit">
            <div class="space-y-6 lg:col-span-2">
                <Panel title="Address">
                    <div v-if="!editing" class="mb-4 inline-flex rounded-lg border p-1 text-sm" role="tablist">
                        <button
                            type="button"
                            role="tab"
                            :aria-selected="addressMode === 'new'"
                            class="rounded-md px-3 py-1.5"
                            :class="addressMode === 'new' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'"
                            @click="addressMode = 'new'"
                        >
                            New address
                        </button>
                        <button
                            type="button"
                            role="tab"
                            :aria-selected="addressMode === 'existing'"
                            class="rounded-md px-3 py-1.5"
                            :class="addressMode === 'existing' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'"
                            @click="addressMode = 'existing'"
                        >
                            Existing address
                        </button>
                    </div>

                    <div v-if="addressMode === 'existing' && !editing" class="space-y-3">
                        <div v-if="selectedAddress" class="flex items-center justify-between rounded-lg border bg-muted/40 p-3 text-sm">
                            <span>{{ selectedAddress.single_line }}</span>
                            <Button type="button" variant="ghost" size="sm" @click="selectedAddress = null">Change</Button>
                        </div>
                        <template v-else>
                            <FormField id="address-search" label="Find an address" hint="Search by street, postcode, building name or UPRN">
                                <div class="relative">
                                    <Input id="address-search" v-model="addressSearch" placeholder="e.g. Mill Lane or LS1 4AB" autocomplete="off" />
                                    <LoaderCircle v-if="searching" class="absolute right-3 top-3 size-4 animate-spin text-muted-foreground" />
                                </div>
                            </FormField>
                            <ul v-if="addressResults.length" class="max-h-64 divide-y overflow-auto rounded-lg border">
                                <li v-for="result in addressResults" :key="result.id">
                                    <button
                                        type="button"
                                        class="w-full px-3 py-2 text-left text-sm hover:bg-accent"
                                        @click="selectedAddress = result"
                                    >
                                        {{ result.single_line }}
                                        <span v-if="result.uprn" class="text-xs text-muted-foreground">· UPRN {{ result.uprn }}</span>
                                    </button>
                                </li>
                            </ul>
                            <p v-else-if="addressSearch.length > 1 && !searching" class="text-sm text-muted-foreground">No matching addresses.</p>
                        </template>
                        <p v-if="err('address_id') || err('address')" class="text-sm text-red-600">{{ err('address_id') || err('address') }}</p>
                    </div>

                    <div v-else class="grid gap-4 sm:grid-cols-2">
                        <FormField id="flat_number" label="Flat / unit" :error="err('address.flat_number')"
                            ><Input id="flat_number" v-model="form.address.flat_number"
                        /></FormField>
                        <FormField id="building_name" label="Building name" :error="err('address.building_name')"
                            ><Input id="building_name" v-model="form.address.building_name"
                        /></FormField>
                        <FormField id="building_number" label="Building number" :error="err('address.building_number')"
                            ><Input id="building_number" v-model="form.address.building_number"
                        /></FormField>
                        <FormField id="street" label="Street" :error="err('address.street')"
                            ><Input id="street" v-model="form.address.street"
                        /></FormField>
                        <FormField id="locality" label="Locality" :error="err('address.locality')"
                            ><Input id="locality" v-model="form.address.locality"
                        /></FormField>
                        <FormField id="town" label="Town / city" required :error="err('address.town')"
                            ><Input id="town" v-model="form.address.town"
                        /></FormField>
                        <FormField id="county" label="County" :error="err('address.county')"
                            ><Input id="county" v-model="form.address.county"
                        /></FormField>
                        <FormField id="postcode" label="Postcode" required :error="err('address.postcode')"
                            ><Input id="postcode" v-model="form.address.postcode" class="uppercase"
                        /></FormField>
                        <FormField id="uprn" label="UPRN" hint="Unique Property Reference Number, if known" :error="err('address.uprn')"
                            ><Input id="uprn" v-model="form.address.uprn" inputmode="numeric"
                        /></FormField>
                        <p v-if="editing" class="text-xs text-muted-foreground sm:col-span-2">
                            Changes here update the physical address, including for other listings at the same address.
                        </p>
                    </div>
                </Panel>

                <Panel title="Listing details">
                    <div class="grid gap-4 sm:grid-cols-2">
                        <FormField id="status" label="Status" required :error="err('status')"
                            ><SelectInput id="status" v-model="form.status" :options="options.statuses"
                        /></FormField>
                        <FormField id="property_type" label="Property type" :error="err('property_type')"
                            ><SelectInput
                                id="property_type"
                                v-model="form.property_type"
                                :options="options.property_types"
                                placeholder="Not specified"
                        /></FormField>
                        <FormField id="bedrooms" label="Bedrooms" :error="err('bedrooms')"
                            ><Input id="bedrooms" v-model="form.bedrooms" type="number" min="0" max="30"
                        /></FormField>
                        <FormField id="bathrooms" label="Bathrooms" :error="err('bathrooms')"
                            ><Input id="bathrooms" v-model="form.bathrooms" type="number" min="0" max="20"
                        /></FormField>
                        <FormField id="tenure" label="Tenure" :error="err('tenure')"
                            ><SelectInput id="tenure" v-model="form.tenure" :options="options.tenures" placeholder="Not specified"
                        /></FormField>
                        <FormField id="listed_at" label="Listed on" :error="err('listed_at')"
                            ><Input id="listed_at" v-model="form.listed_at" type="date"
                        /></FormField>
                        <FormField id="asking_price" label="Asking price (£)" :error="err('asking_price')"
                            ><Input id="asking_price" v-model="form.asking_price" type="number" min="1" step="1000"
                        /></FormField>
                        <div class="grid grid-cols-[1fr_auto] gap-2">
                            <FormField id="rental_price" label="Rent (£)" :error="err('rental_price') || err('rent_frequency')"
                                ><Input id="rental_price" v-model="form.rental_price" type="number" min="1"
                            /></FormField>
                            <FormField id="rent_frequency" label="Per"
                                ><SelectInput
                                    id="rent_frequency"
                                    v-model="form.rent_frequency"
                                    :options="[
                                        { value: 'pcm', label: 'Month' },
                                        { value: 'pw', label: 'Week' },
                                    ]"
                            /></FormField>
                        </div>
                        <FormField id="summary" label="Summary" class="sm:col-span-2" :error="err('summary')"
                            ><TextArea id="summary" v-model="form.summary" :rows="3"
                        /></FormField>
                    </div>
                </Panel>
            </div>

            <div class="space-y-6">
                <Panel
                    title="CRM reference"
                    description="Optional. Links this listing to a record in a CRM; references are unique per CRM within your company."
                >
                    <div class="grid gap-4">
                        <FormField id="source_provider" label="CRM" :error="err('source_provider')"
                            ><SelectInput
                                id="source_provider"
                                v-model="form.source_provider"
                                :options="options.providers"
                                placeholder="None (manual)"
                        /></FormField>
                        <FormField id="external_reference" label="External reference" :error="err('external_reference')"
                            ><Input id="external_reference" v-model="form.external_reference"
                        /></FormField>
                    </div>
                </Panel>
                <div class="flex gap-2">
                    <Button type="submit" :disabled="form.processing"
                        ><LoaderCircle v-if="form.processing" class="animate-spin" /> {{ editing ? 'Save changes' : 'Create property' }}</Button
                    >
                    <Button variant="outline" as-child
                        ><Link :href="editing ? route('properties.show', property!.id) : route('properties.index')">Cancel</Link></Button
                    >
                </div>
                <p v-if="Object.keys(form.errors).length" class="text-sm text-red-600" role="alert">Please correct the highlighted fields.</p>
            </div>
        </form>
    </AppLayout>
</template>

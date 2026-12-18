<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import SelectInput from '@/components/app/SelectInput.vue';
import TextArea from '@/components/app/TextArea.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppLayout from '@/layouts/AppLayout.vue';
import type { Options, Owner } from '@/types';
import { Head, Link, useForm } from '@inertiajs/vue3';
import { LoaderCircle } from 'lucide-vue-next';

const props = defineProps<{ owner: Owner | null; options: Options }>();

const form = useForm({
    owner_type: props.owner?.owner_type ?? 'individual',
    title: props.owner?.title ?? '',
    first_name: props.owner?.first_name ?? '',
    last_name: props.owner?.last_name ?? '',
    organisation_name: props.owner?.organisation_name ?? '',
    email: props.owner?.email ?? '',
    phone: props.owner?.phone ?? '',
    mobile: props.owner?.mobile ?? '',
    correspondence_address: props.owner?.correspondence_address ?? '',
    correspondence_postcode: props.owner?.correspondence_postcode ?? '',
    notes: props.owner?.notes ?? '',
    source_provider: props.owner?.source_provider ?? '',
    external_reference: props.owner?.external_reference ?? '',
});

function submit() {
    if (props.owner) form.patch(route('owners.update', props.owner.id));
    else form.post(route('owners.store'));
}
</script>

<template>
    <Head :title="owner ? 'Edit owner' : 'New owner'" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Owners', href: route('owners.index') },
            { title: owner ? 'Edit' : 'New', href: '#' },
        ]"
    >
        <PageHeader
            :title="owner ? `Edit ${owner.display_name}` : 'New owner'"
            description="Vendor and landlord roles are set when the owner is associated with a property."
        />
        <form class="grid max-w-4xl gap-6" novalidate @submit.prevent="submit">
            <Panel title="Owner">
                <div class="grid gap-4 sm:grid-cols-2">
                    <FormField id="owner_type" label="Owner type" required :error="form.errors.owner_type"
                        ><SelectInput id="owner_type" v-model="form.owner_type" :options="options.owner_types"
                    /></FormField>
                    <div class="hidden sm:block" />
                    <template v-if="form.owner_type === 'individual'">
                        <FormField id="title" label="Title" :error="form.errors.title"
                            ><Input id="title" v-model="form.title" placeholder="e.g. Mrs"
                        /></FormField>
                        <FormField id="first_name" label="First name" :error="form.errors.first_name"
                            ><Input id="first_name" v-model="form.first_name"
                        /></FormField>
                        <FormField id="last_name" label="Last name" required :error="form.errors.last_name"
                            ><Input id="last_name" v-model="form.last_name"
                        /></FormField>
                    </template>
                    <FormField
                        v-else
                        id="organisation_name"
                        label="Organisation name"
                        required
                        class="sm:col-span-2"
                        :error="form.errors.organisation_name"
                    >
                        <Input id="organisation_name" v-model="form.organisation_name" />
                    </FormField>
                </div>
            </Panel>
            <Panel title="Contact">
                <div class="grid gap-4 sm:grid-cols-2">
                    <FormField id="email" label="Email" :error="form.errors.email"><Input id="email" v-model="form.email" type="email" /></FormField>
                    <FormField id="phone" label="Phone" :error="form.errors.phone"><Input id="phone" v-model="form.phone" type="tel" /></FormField>
                    <FormField id="mobile" label="Mobile" :error="form.errors.mobile"
                        ><Input id="mobile" v-model="form.mobile" type="tel"
                    /></FormField>
                    <div class="hidden sm:block" />
                    <FormField id="correspondence_address" label="Correspondence address" :error="form.errors.correspondence_address"
                        ><Input id="correspondence_address" v-model="form.correspondence_address"
                    /></FormField>
                    <FormField id="correspondence_postcode" label="Correspondence postcode" :error="form.errors.correspondence_postcode"
                        ><Input id="correspondence_postcode" v-model="form.correspondence_postcode"
                    /></FormField>
                    <FormField id="notes" label="Notes" class="sm:col-span-2" :error="form.errors.notes"
                        ><TextArea id="notes" v-model="form.notes"
                    /></FormField>
                </div>
            </Panel>
            <Panel title="CRM reference" description="Optional. External references are unique per CRM within your company.">
                <div class="grid gap-4 sm:grid-cols-2">
                    <FormField id="source_provider" label="CRM" :error="form.errors.source_provider"
                        ><SelectInput id="source_provider" v-model="form.source_provider" :options="options.providers" placeholder="None (manual)"
                    /></FormField>
                    <FormField id="external_reference" label="External reference" :error="form.errors.external_reference"
                        ><Input id="external_reference" v-model="form.external_reference"
                    /></FormField>
                </div>
            </Panel>
            <div class="flex gap-2">
                <Button type="submit" :disabled="form.processing"
                    ><LoaderCircle v-if="form.processing" class="animate-spin" /> {{ owner ? 'Save changes' : 'Create owner' }}</Button
                >
                <Button variant="outline" as-child><Link :href="owner ? route('owners.show', owner.id) : route('owners.index')">Cancel</Link></Button>
            </div>
        </form>
    </AppLayout>
</template>

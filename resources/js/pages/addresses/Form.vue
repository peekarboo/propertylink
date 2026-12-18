<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppLayout from '@/layouts/AppLayout.vue';
import type { Address } from '@/types';
import { Head, Link, useForm } from '@inertiajs/vue3';
import { LoaderCircle } from 'lucide-vue-next';

const props = defineProps<{ address: Address | null }>();
const fields = [
    ['flat_number', 'Flat / unit'],
    ['building_name', 'Building name'],
    ['building_number', 'Building number'],
    ['street', 'Street'],
    ['address_line_1', 'Address line 1'],
    ['address_line_2', 'Address line 2'],
    ['locality', 'Locality'],
    ['town', 'Town / city'],
    ['county', 'County'],
    ['postcode', 'Postcode'],
    ['uprn', 'UPRN'],
] as const;

const form = useForm(Object.fromEntries(fields.map(([key]) => [key, (props.address?.[key] as string | null) ?? ''])) as Record<string, string>);

function submit() {
    if (props.address) form.patch(route('addresses.update', props.address.id));
    else form.post(route('addresses.store'));
}
</script>

<template>
    <Head :title="address ? 'Edit address' : 'New address'" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Addresses', href: route('addresses.index') },
            { title: address ? 'Edit' : 'New', href: '#' },
        ]"
    >
        <PageHeader :title="address ? 'Edit address' : 'New address'" />
        <form class="max-w-3xl space-y-6" novalidate @submit.prevent="submit">
            <Panel>
                <div class="grid gap-4 sm:grid-cols-2">
                    <FormField
                        v-for="[key, label] in fields"
                        :id="key"
                        :key="key"
                        :label="label"
                        :required="key === 'town' || key === 'postcode'"
                        :error="form.errors[key]"
                    >
                        <Input :id="key" v-model="form[key]" />
                    </FormField>
                </div>
            </Panel>
            <div class="flex gap-2">
                <Button type="submit" :disabled="form.processing"
                    ><LoaderCircle v-if="form.processing" class="animate-spin" /> {{ address ? 'Save changes' : 'Create address' }}</Button
                >
                <Button variant="outline" as-child
                    ><Link :href="address ? route('addresses.show', address.id) : route('addresses.index')">Cancel</Link></Button
                >
            </div>
        </form>
    </AppLayout>
</template>

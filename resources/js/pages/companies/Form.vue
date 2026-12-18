<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout.vue';
import type { Company, SharedData } from '@/types';
import { Head, Link, useForm, usePage } from '@inertiajs/vue3';
import { LoaderCircle } from 'lucide-vue-next';

const props = defineProps<{ company: Company | null }>();
const page = usePage<SharedData>();

const fields = [
    ['name', 'Company name'],
    ['contact_name', 'Contact name'],
    ['email', 'Email'],
    ['phone', 'Phone'],
    ['website', 'Website'],
    ['address_line_1', 'Address line 1'],
    ['address_line_2', 'Address line 2'],
    ['town', 'Town / city'],
    ['postcode', 'Postcode'],
] as const;

const form = useForm<Record<string, any>>({
    ...Object.fromEntries(fields.map(([key]) => [key, (props.company?.[key] as string | null) ?? ''])),
    ...(page.props.auth.user.is_platform_admin ? { is_active: props.company?.is_active ?? true } : {}),
});

function submit() {
    if (props.company) form.patch(route('companies.update', props.company.id));
    else form.post(route('companies.store'));
}
</script>

<template>
    <Head :title="company ? 'Edit company' : 'New company'" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Companies', href: route('companies.index') },
            { title: company ? 'Edit' : 'New', href: '#' },
        ]"
    >
        <PageHeader :title="company ? `Edit ${company.name}` : 'New company'" />
        <form class="max-w-3xl space-y-6" novalidate @submit.prevent="submit">
            <Panel>
                <div class="grid gap-4 sm:grid-cols-2">
                    <FormField
                        v-for="[key, label] in fields"
                        :id="key"
                        :key="key"
                        :label="label"
                        :required="key === 'name'"
                        :error="form.errors[key]"
                    >
                        <Input :id="key" v-model="form[key]" :type="key === 'email' ? 'email' : key === 'website' ? 'url' : 'text'" />
                    </FormField>
                </div>
                <Label v-if="page.props.auth.user.is_platform_admin" class="mt-5 flex items-center gap-2 font-normal">
                    <Checkbox v-model:checked="form.is_active" /> Company is active (inactive companies' users cannot sign in to their data)
                </Label>
            </Panel>
            <div class="flex gap-2">
                <Button type="submit" :disabled="form.processing"
                    ><LoaderCircle v-if="form.processing" class="animate-spin" /> {{ company ? 'Save changes' : 'Create company' }}</Button
                >
                <Button variant="outline" as-child
                    ><Link :href="company ? route('companies.show', company.id) : route('companies.index')">Cancel</Link></Button
                >
            </div>
        </form>
    </AppLayout>
</template>

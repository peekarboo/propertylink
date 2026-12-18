<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout.vue';
import type { CrmConnection, Provider } from '@/types';
import { Head, Link, useForm } from '@inertiajs/vue3';
import { LoaderCircle } from 'lucide-vue-next';
import { computed, watch } from 'vue';

const props = defineProps<{ connection: CrmConnection | null; providers: Provider[] }>();

const form = useForm({
    provider: props.connection?.provider ?? props.providers[0]?.value ?? '',
    name: props.connection?.name ?? '',
    base_url: props.connection?.base_url ?? '',
    account_reference: props.connection?.account_reference ?? '',
    credentials: {} as Record<string, string>,
    activate: props.connection?.is_active ?? true,
});

const provider = computed(() => props.providers.find((p) => p.value === form.provider));

watch(
    () => form.provider,
    () => {
        form.credentials = {};
        if (!props.connection && !form.name) form.name = `${provider.value?.label} connection`;
    },
    { immediate: true },
);

function submit() {
    if (props.connection) form.patch(route('crm-connections.update', props.connection.id));
    else form.post(route('crm-connections.store'));
}

const err = (key: string) => (form.errors as Record<string, string>)[key];
</script>

<template>
    <Head :title="connection ? 'Edit connection' : 'New connection'" />
    <AppLayout
        :breadcrumbs="[
            { title: 'CRM connections', href: route('crm-connections.index') },
            { title: connection ? 'Edit' : 'New', href: '#' },
        ]"
    >
        <PageHeader
            :title="connection ? `Edit ${connection.name}` : 'New CRM connection'"
            description="Credentials are encrypted at rest and never shown again in full."
        />

        <form class="grid max-w-3xl gap-6" novalidate @submit.prevent="submit">
            <Panel title="Provider">
                <div class="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="CRM provider">
                    <label
                        v-for="option in providers"
                        :key="option.value"
                        class="cursor-pointer rounded-lg border p-3 text-sm transition-colors"
                        :class="form.provider === option.value ? 'border-primary bg-primary/5 ring-1 ring-primary/40' : 'hover:bg-accent/50'"
                    >
                        <input v-model="form.provider" type="radio" :value="option.value" class="sr-only" />
                        <span class="font-medium">{{ option.label }}</span>
                        <span class="mt-1 block text-xs text-muted-foreground">{{ option.description }}</span>
                    </label>
                </div>
                <p v-if="err('provider')" class="mt-2 text-sm text-red-600">{{ err('provider') }}</p>
            </Panel>

            <Panel title="Connection details">
                <div class="grid gap-4 sm:grid-cols-2">
                    <FormField id="name" label="Connection name" required :error="err('name')"><Input id="name" v-model="form.name" /></FormField>
                    <FormField id="account_reference" label="Account reference" hint="Optional, for your records" :error="err('account_reference')"
                        ><Input id="account_reference" v-model="form.account_reference"
                    /></FormField>
                    <FormField
                        id="base_url"
                        label="API base URL"
                        class="sm:col-span-2"
                        :hint="`Leave blank to use the local simulator: ${provider?.default_base_url}`"
                        :error="err('base_url')"
                    >
                        <Input id="base_url" v-model="form.base_url" type="url" :placeholder="provider?.default_base_url" />
                    </FormField>
                </div>
            </Panel>

            <Panel title="API credentials" :description="connection ? 'Leave a field blank to keep the stored value.' : undefined">
                <div class="grid gap-4 sm:grid-cols-2">
                    <FormField
                        v-for="field in provider?.credential_fields ?? []"
                        :id="`credential-${field.key}`"
                        :key="field.key"
                        :label="field.label"
                        :required="!connection"
                        :hint="
                            connection?.credentials[field.key] && connection.provider === form.provider
                                ? `Stored: ${connection.credentials[field.key]}`
                                : field.help
                        "
                        :error="err(`credentials.${field.key}`)"
                    >
                        <Input
                            :id="`credential-${field.key}`"
                            v-model="form.credentials[field.key]"
                            :type="field.secret ? 'password' : 'text'"
                            autocomplete="off"
                        />
                    </FormField>
                </div>
            </Panel>

            <Label class="flex items-center gap-2 font-normal">
                <Checkbox v-model:checked="form.activate" /> Make this the active connection (any other active connection is deactivated)
            </Label>

            <div class="flex gap-2">
                <Button type="submit" :disabled="form.processing"
                    ><LoaderCircle v-if="form.processing" class="animate-spin" /> {{ connection ? 'Save changes' : 'Save connection' }}</Button
                >
                <Button variant="outline" as-child><Link :href="route('crm-connections.index')">Cancel</Link></Button>
            </div>
        </form>
    </AppLayout>
</template>

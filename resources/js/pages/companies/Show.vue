<script setup lang="ts">
import Badge from '@/components/app/Badge.vue';
import DefinitionList from '@/components/app/DefinitionList.vue';
import FormField from '@/components/app/FormField.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import SelectInput from '@/components/app/SelectInput.vue';
import StatCard from '@/components/app/StatCard.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppLayout from '@/layouts/AppLayout.vue';
import { dateTime } from '@/lib/format';
import type { Company, CrmConnection } from '@/types';
import { Head, Link, router, useForm } from '@inertiajs/vue3';
import { ArrowRightLeft, LoaderCircle, Pencil, PlugZap, Trash2, UserPlus } from 'lucide-vue-next';

const props = defineProps<{
    company: Company;
    connections: CrmConnection[];
    users: { id: number; name: string; email: string; role: string | null }[];
    canUpdate: boolean;
    canSwitch: boolean;
}>();

const userForm = useForm({ name: '', email: '', role: 'member', password: '' });

function addUser() {
    userForm.post(route('companies.users.store', props.company.id), { preserveScroll: true, onSuccess: () => userForm.reset() });
}

function removeUser(id: number) {
    router.delete(route('companies.users.destroy', [props.company.id, id]), { preserveScroll: true });
}

function switchTo(redirect?: string) {
    router.post(route('companies.switch', props.company.id), redirect ? { redirect } : {});
}
</script>

<template>
    <Head :title="company.name" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Companies', href: route('companies.index') },
            { title: company.name, href: route('companies.show', company.id) },
        ]"
    >
        <PageHeader :title="company.name" :description="`Internal ID ${company.id}`">
            <template #meta
                ><div class="mt-2">
                    <Badge :tone="company.is_active ? 'green' : 'neutral'">{{ company.is_active ? 'Active' : 'Inactive' }}</Badge>
                </div></template
            >
            <template #actions>
                <Button v-if="canSwitch" variant="outline" @click="switchTo()"><ArrowRightLeft /> Work in this company</Button>
                <Button v-if="canUpdate" as-child
                    ><Link :href="route('companies.edit', company.id)"><Pencil /> Edit</Link></Button
                >
            </template>
        </PageHeader>

        <div class="grid grid-cols-3 gap-4">
            <StatCard label="Users" :value="company.users_count ?? 0" />
            <StatCard label="Properties" :value="company.properties_count ?? 0" />
            <StatCard label="Owners" :value="company.owners_count ?? 0" />
        </div>

        <div class="grid gap-6 lg:grid-cols-2">
            <Panel title="Contact information">
                <DefinitionList
                    :items="[
                        { label: 'Contact', value: company.contact_name },
                        { label: 'Email', value: company.email },
                        { label: 'Phone', value: company.phone },
                        { label: 'Website', value: company.website },
                        {
                            label: 'Address',
                            value: [company.address_line_1, company.address_line_2, company.town, company.postcode].filter(Boolean).join(', '),
                        },
                        { label: 'Created', value: dateTime(company.created_at) },
                    ]"
                />
            </Panel>

            <Panel title="CRM connections" description="Only one connection can be active at a time." flush>
                <template #actions>
                    <Button v-if="canSwitch" size="sm" variant="outline" @click="switchTo('connections')"><PlugZap /> Manage</Button>
                    <Button v-else-if="canUpdate" size="sm" variant="outline" as-child
                        ><Link :href="route('crm-connections.index')"><PlugZap /> Manage</Link></Button
                    >
                </template>
                <ul v-if="connections.length" class="divide-y">
                    <li v-for="connection in connections" :key="connection.id" class="flex items-center justify-between px-5 py-3 text-sm">
                        <div>
                            <p class="font-medium">{{ connection.name }}</p>
                            <p class="text-xs text-muted-foreground">
                                {{ connection.provider_label }} · last import
                                {{ connection.last_synced_at ? dateTime(connection.last_synced_at) : 'never' }}
                            </p>
                        </div>
                        <Badge :tone="connection.is_active ? 'green' : 'neutral'">{{ connection.is_active ? 'Active' : 'Inactive' }}</Badge>
                    </li>
                </ul>
                <p v-else class="px-5 py-4 text-sm text-muted-foreground">No CRM connections yet.</p>
            </Panel>
        </div>

        <Panel title="Members" :description="`${users.length} user${users.length === 1 ? '' : 's'} can access this company's data`" flush>
            <ul class="divide-y">
                <li v-for="user in users" :key="user.id" class="flex items-center justify-between px-5 py-3 text-sm">
                    <div>
                        <p class="font-medium">{{ user.name }}</p>
                        <p class="text-xs text-muted-foreground">{{ user.email }}</p>
                    </div>
                    <div class="flex items-center gap-2">
                        <Badge>{{ user.role }}</Badge>
                        <Button v-if="canUpdate" size="icon" variant="ghost" :aria-label="`Remove ${user.name}`" @click="removeUser(user.id)"
                            ><Trash2 class="text-muted-foreground"
                        /></Button>
                    </div>
                </li>
            </ul>
            <form v-if="canUpdate" class="grid gap-4 border-t p-5 md:grid-cols-5 md:items-end" novalidate @submit.prevent="addUser">
                <FormField id="user-name" label="Name" :error="userForm.errors.name"><Input id="user-name" v-model="userForm.name" /></FormField>
                <FormField id="user-email" label="Email" :error="userForm.errors.email"
                    ><Input id="user-email" v-model="userForm.email" type="email"
                /></FormField>
                <FormField id="user-role" label="Role" :error="userForm.errors.role">
                    <SelectInput
                        id="user-role"
                        v-model="userForm.role"
                        :options="[
                            { value: 'member', label: 'Member' },
                            { value: 'admin', label: 'Company admin' },
                        ]"
                    />
                </FormField>
                <FormField id="user-password" label="Initial password" :error="userForm.errors.password"
                    ><Input id="user-password" v-model="userForm.password" type="password" autocomplete="new-password"
                /></FormField>
                <Button type="submit" :disabled="userForm.processing"
                    ><LoaderCircle v-if="userForm.processing" class="animate-spin" /><UserPlus v-else /> Add user</Button
                >
            </form>
        </Panel>
    </AppLayout>
</template>

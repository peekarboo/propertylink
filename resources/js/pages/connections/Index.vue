<script setup lang="ts">
import Badge from '@/components/app/Badge.vue';
import ConfirmDialog from '@/components/app/ConfirmDialog.vue';
import EmptyState from '@/components/app/EmptyState.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import { Button } from '@/components/ui/button';
import AppLayout from '@/layouts/AppLayout.vue';
import { dateTime } from '@/lib/format';
import type { CrmConnection, Provider } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { CircleCheck, CircleX, FileUp, LoaderCircle, Pencil, PlugZap, Plus, Power, Trash2 } from 'lucide-vue-next';
import { ref } from 'vue';

defineProps<{ connections: CrmConnection[]; providers: Provider[]; canManage: boolean }>();

const busy = ref<string | null>(null);
const deleting = ref<CrmConnection | null>(null);
const confirmOpen = ref(false);

function post(name: string, connection: CrmConnection) {
    busy.value = `${name}:${connection.id}`;
    router.post(route(name, connection.id), {}, { preserveScroll: true, onFinish: () => (busy.value = null) });
}

function importNow() {
    router.post(route('imports.api'));
}

function destroy() {
    if (!deleting.value) return;
    router.delete(route('crm-connections.destroy', deleting.value.id), { onFinish: () => (confirmOpen.value = false) });
}
</script>

<template>
    <Head title="CRM connections" />
    <AppLayout :breadcrumbs="[{ title: 'CRM connections', href: route('crm-connections.index') }]">
        <PageHeader title="CRM connections" description="A company has one active CRM connection at a time. API imports use the active connection.">
            <template #actions>
                <Button v-if="connections.some((c) => c.is_active)" variant="outline" @click="importNow"><FileUp /> Import from active CRM</Button>
                <Button v-if="canManage" as-child
                    ><Link :href="route('crm-connections.create')"><Plus /> New connection</Link></Button
                >
            </template>
        </PageHeader>

        <div v-if="connections.length" class="grid gap-4 lg:grid-cols-2">
            <article
                v-for="connection in connections"
                :key="connection.id"
                class="flex flex-col rounded-xl border bg-card p-5 shadow-sm"
                :class="connection.is_active ? 'border-primary/50 ring-1 ring-primary/30' : ''"
            >
                <div class="flex items-start justify-between gap-3">
                    <div>
                        <h2 class="font-semibold">{{ connection.name }}</h2>
                        <p class="text-sm text-muted-foreground">{{ connection.provider_label }}</p>
                    </div>
                    <Badge :tone="connection.is_active ? 'green' : 'neutral'">{{ connection.is_active ? 'Active' : 'Inactive' }}</Badge>
                </div>
                <dl class="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div class="col-span-2">
                        <dt class="text-xs text-muted-foreground">API base URL</dt>
                        <dd class="truncate">
                            {{ connection.base_url ?? providers.find((p) => p.value === connection.provider)?.default_base_url }}
                        </dd>
                    </div>
                    <div v-for="(value, key) in connection.credentials" :key="key">
                        <dt class="text-xs text-muted-foreground">
                            {{ providers.find((p) => p.value === connection.provider)?.credential_fields.find((f) => f.key === key)?.label ?? key }}
                        </dt>
                        <dd class="font-mono text-xs">{{ value }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs text-muted-foreground">Last test</dt>
                        <dd class="flex items-center gap-1">
                            <CircleCheck v-if="connection.last_test_status === 'success'" class="size-4 text-emerald-600" />
                            <CircleX v-else-if="connection.last_test_status === 'failed'" class="size-4 text-red-600" />
                            {{ connection.last_tested_at ? dateTime(connection.last_tested_at) : 'Never tested' }}
                        </dd>
                    </div>
                    <div>
                        <dt class="text-xs text-muted-foreground">Last API import</dt>
                        <dd>{{ connection.last_synced_at ? dateTime(connection.last_synced_at) : 'Never' }}</dd>
                    </div>
                </dl>
                <p v-if="connection.last_test_message" class="mt-3 text-xs text-muted-foreground">{{ connection.last_test_message }}</p>
                <div v-if="canManage" class="mt-4 flex flex-wrap gap-2 border-t pt-4">
                    <Button size="sm" variant="outline" :disabled="busy !== null" @click="post('crm-connections.test', connection)">
                        <LoaderCircle v-if="busy === `crm-connections.test:${connection.id}`" class="animate-spin" /><PlugZap v-else /> Test
                        connection
                    </Button>
                    <Button
                        v-if="!connection.is_active"
                        size="sm"
                        variant="outline"
                        :disabled="busy !== null"
                        @click="post('crm-connections.activate', connection)"
                        ><Power /> Make active</Button
                    >
                    <Button v-else size="sm" variant="ghost" :disabled="busy !== null" @click="post('crm-connections.deactivate', connection)"
                        >Deactivate</Button
                    >
                    <Button size="sm" variant="ghost" as-child
                        ><Link :href="route('crm-connections.edit', connection.id)"><Pencil /> Edit</Link></Button
                    >
                    <Button size="sm" variant="ghost" aria-label="Delete connection" @click="((deleting = connection), (confirmOpen = true))"
                        ><Trash2 class="text-muted-foreground"
                    /></Button>
                </div>
            </article>
        </div>
        <Panel v-else>
            <EmptyState
                :icon="PlugZap"
                title="No CRM connections"
                description="Connect EstateConnect, PropertyFlow or RealtyBase to import properties from their API."
            >
                <Button v-if="canManage" as-child
                    ><Link :href="route('crm-connections.create')"><Plus /> New connection</Link></Button
                >
            </EmptyState>
        </Panel>

        <Panel
            title="Supported CRM providers"
            description="Each provider uses its own data structure, identifier format, address format and status convention."
        >
            <div class="grid gap-4 md:grid-cols-3">
                <div v-for="provider in providers" :key="provider.value" class="rounded-lg border p-4">
                    <h3 class="font-medium">{{ provider.label }}</h3>
                    <p class="mt-1 text-xs text-muted-foreground">{{ provider.description }}</p>
                    <p class="mt-3 text-xs">
                        Reference format: <code class="rounded bg-muted px-1">{{ provider.example_reference }}</code>
                    </p>
                    <details class="mt-3 text-xs">
                        <summary class="cursor-pointer text-primary">Status mapping</summary>
                        <table class="mt-2 w-full">
                            <tr v-for="status in provider.statuses" :key="status.external" class="border-t">
                                <td class="py-1 font-mono">{{ status.external }}</td>
                                <td class="py-1 text-right">{{ status.label }}</td>
                            </tr>
                        </table>
                    </details>
                </div>
            </div>
        </Panel>

        <ConfirmDialog
            v-model:open="confirmOpen"
            title="Delete connection?"
            :description="`${deleting?.name} and its stored credentials will be deleted. Properties and owners already imported are kept.`"
            confirm-label="Delete"
            destructive
            @confirm="destroy"
        />
    </AppLayout>
</template>

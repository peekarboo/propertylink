<script setup lang="ts">
import EmptyState from '@/components/app/EmptyState.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Pagination from '@/components/app/Pagination.vue';
import Panel from '@/components/app/Panel.vue';
import StatCard from '@/components/app/StatCard.vue';
import StatusBadge from '@/components/app/StatusBadge.vue';
import Th from '@/components/app/Th.vue';
import AppLayout from '@/layouts/AppLayout.vue';
import { dateTime, number } from '@/lib/format';
import type { DataImport, DataImportRow, Paginated } from '@/types';
import { Head, Link, router } from '@inertiajs/vue3';
import { CircleAlert, LoaderCircle } from 'lucide-vue-next';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps<{ import: DataImport; rows: Paginated<DataImportRow>; outcome: string | null }>();
const item = computed(() => props.import);
const expanded = ref<number | null>(null);

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
    timer = setInterval(() => {
        if (!item.value.is_finished) router.reload({ only: ['import', 'rows'] });
        else clearInterval(timer);
    }, 2000);
});
onBeforeUnmount(() => clearInterval(timer));

const tabs = [
    { value: null, label: 'All' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'created', label: 'Created' },
    { value: 'updated', label: 'Updated' },
];
const summaryLabels: Record<string, string> = {
    addresses_created: 'Addresses created',
    addresses_matched: 'Addresses matched to existing',
    owners_created: 'Owners created',
    owners_updated: 'Owners updated',
    ownerships_created: 'Ownership links created',
    ownerships_removed: 'Ownership links removed',
};
</script>

<template>
    <Head title="Import results" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Data imports', href: route('imports.index') },
            { title: 'Import results', href: route('imports.show', item.id) },
        ]"
    >
        <PageHeader
            :title="item.original_filename ?? `${item.provider_label} API import`"
            :description="`${item.provider_label} · ${item.source_type_label} · started ${dateTime(item.created_at)} by ${item.user?.name ?? 'system'}`"
        >
            <template #meta>
                <div class="mt-3 flex items-center gap-2">
                    <StatusBadge :status="item.status" :label="item.status_label" />
                    <span v-if="!item.is_finished" class="flex items-center gap-1 text-sm text-muted-foreground"
                        ><LoaderCircle class="size-4 animate-spin" /> Processing…</span
                    >
                    <span v-else-if="item.finished_at" class="text-sm text-muted-foreground">Finished {{ dateTime(item.finished_at) }}</span>
                </div>
            </template>
        </PageHeader>

        <div
            v-if="item.error_message"
            class="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
            role="alert"
        >
            <CircleAlert class="size-5 shrink-0" /> {{ item.error_message }}
        </div>

        <div class="grid grid-cols-2 gap-4 md:grid-cols-5">
            <StatCard label="Records read" :value="item.total_records" />
            <StatCard label="Created" :value="item.created_count" />
            <StatCard label="Updated" :value="item.updated_count" />
            <StatCard label="Unchanged" :value="item.unchanged_count" />
            <StatCard label="Rejected" :value="item.rejected_count" />
        </div>

        <Panel v-if="Object.keys(summaryLabels).some((k) => item.summary[k])" title="Related records">
            <dl class="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
                <div v-for="(text, key) in summaryLabels" v-show="item.summary[key]" :key="key">
                    <dt class="text-xs text-muted-foreground">{{ text }}</dt>
                    <dd class="font-medium tabular-nums">{{ number(item.summary[key] ?? 0) }}</dd>
                </div>
            </dl>
        </Panel>

        <Panel title="Record results" description="Unchanged records are counted above but not listed." flush>
            <template #actions>
                <nav class="flex gap-1 text-sm" aria-label="Filter results">
                    <Link
                        v-for="tab in tabs"
                        :key="tab.label"
                        :href="route('imports.show', { import: item.id, ...(tab.value ? { outcome: tab.value } : {}) })"
                        preserve-scroll
                        class="rounded-md px-2.5 py-1"
                        :class="outcome === tab.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'"
                    >
                        {{ tab.label }}
                    </Link>
                </nav>
            </template>
            <table v-if="rows.data.length" class="w-full text-sm">
                <thead class="border-b bg-muted/40">
                    <tr>
                        <Th>Row</Th
                        ><Th>External reference</Th
                        ><Th>Outcome</Th
                        ><Th>Details</Th>
                    </tr>
                </thead>
                <tbody class="divide-y">
                    <template v-for="row in rows.data" :key="row.row_number">
                        <tr class="align-top">
                            <td class="px-4 py-3 tabular-nums text-muted-foreground">{{ row.row_number }}</td>
                            <td class="px-4 py-3 font-mono text-xs">{{ row.external_reference ?? '—' }}</td>
                            <td class="px-4 py-3">
                                <StatusBadge :status="row.outcome" :label="row.outcome.charAt(0).toUpperCase() + row.outcome.slice(1)" />
                            </td>
                            <td class="px-4 py-3">
                                <ul v-if="row.errors.length" class="list-disc space-y-0.5 pl-4 text-red-700 dark:text-red-300">
                                    <li v-for="error in row.errors" :key="error">{{ error }}</li>
                                </ul>
                                <Link v-if="row.property_id" :href="route('properties.show', row.property_id)" class="text-primary hover:underline"
                                    >View property</Link
                                >
                                <button
                                    v-if="row.payload"
                                    type="button"
                                    class="mt-1 block text-xs text-muted-foreground hover:text-foreground"
                                    :aria-expanded="expanded === row.row_number"
                                    @click="expanded = expanded === row.row_number ? null : row.row_number"
                                >
                                    {{ expanded === row.row_number ? 'Hide' : 'Show' }} source record
                                </button>
                            </td>
                        </tr>
                        <tr v-if="expanded === row.row_number && row.payload">
                            <td colspan="4" class="bg-muted/40 px-4 py-3">
                                <pre class="max-h-80 overflow-auto text-xs">{{ JSON.stringify(row.payload, null, 2) }}</pre>
                            </td>
                        </tr>
                    </template>
                </tbody>
            </table>
            <EmptyState v-else :title="item.is_finished ? 'No records to show' : 'Waiting for results…'" />
            <Pagination v-if="rows.total > rows.per_page" :paginator="rows" />
        </Panel>
    </AppLayout>
</template>

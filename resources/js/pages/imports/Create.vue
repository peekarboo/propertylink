<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import PageHeader from '@/components/app/PageHeader.vue';
import Panel from '@/components/app/Panel.vue';
import SelectInput from '@/components/app/SelectInput.vue';
import { Button } from '@/components/ui/button';
import AppLayout from '@/layouts/AppLayout.vue';
import { fileSize } from '@/lib/format';
import type { Provider, SampleFile, SharedData } from '@/types';
import { Head, Link, router, useForm, usePage } from '@inertiajs/vue3';
import { CloudDownload, Download, FileJson, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-vue-next';
import { computed, ref } from 'vue';

const props = defineProps<{ providers: Provider[]; samples: SampleFile[]; maxUploadKb: number }>();
const page = usePage<SharedData>();
const active = computed(() => page.props.currentCompany?.active_connection);

const form = useForm({ provider: active.value?.provider ?? props.providers[0]?.value ?? '', source_type: '', file: null as File | null });
const dragging = ref(false);
const apiStarting = ref(false);

function pick(event: Event) {
    form.file = (event.target as HTMLInputElement).files?.[0] ?? null;
}

function drop(event: DragEvent) {
    dragging.value = false;
    form.file = event.dataTransfer?.files?.[0] ?? null;
}

function submit() {
    form.post(route('imports.store'), { forceFormData: true });
}

function importFromApi() {
    apiStarting.value = true;
    router.post(route('imports.api'), {}, { onFinish: () => (apiStarting.value = false) });
}

const grouped = computed(() => {
    const groups: Record<string, SampleFile[]> = {};
    props.samples.forEach((s) => (groups[s.file.split('/')[0]] ??= []).push(s));
    return groups;
});
</script>

<template>
    <Head title="New import" />
    <AppLayout
        :breadcrumbs="[
            { title: 'Data imports', href: route('imports.index') },
            { title: 'New import', href: route('imports.create') },
        ]"
    >
        <PageHeader
            title="New import"
            description="Records are matched on the CRM's own identifiers: new ones are created, known ones updated, invalid ones rejected with reasons."
        />

        <div class="grid gap-6 lg:grid-cols-2">
            <Panel title="Upload a CRM export" description="CSV or JSON in the selected CRM's native format.">
                <form class="space-y-4" novalidate @submit.prevent="submit">
                    <FormField id="provider" label="CRM format" required :error="form.errors.provider">
                        <SelectInput id="provider" v-model="form.provider" :options="providers.map((p) => ({ value: p.value, label: p.label }))" />
                    </FormField>
                    <FormField
                        id="source_type"
                        label="File type"
                        hint="Detected from the file extension unless chosen here"
                        :error="form.errors.source_type"
                    >
                        <SelectInput
                            id="source_type"
                            v-model="form.source_type"
                            :options="[
                                { value: 'csv', label: 'CSV' },
                                { value: 'json', label: 'JSON' },
                            ]"
                            placeholder="Detect automatically"
                        />
                    </FormField>
                    <div>
                        <label
                            for="file"
                            class="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors"
                            :class="dragging ? 'border-primary bg-primary/5' : 'hover:bg-accent/40'"
                            @dragover.prevent="dragging = true"
                            @dragleave.prevent="dragging = false"
                            @drop.prevent="drop"
                        >
                            <Upload class="mb-2 size-6 text-muted-foreground" />
                            <span v-if="form.file" class="text-sm font-medium"
                                >{{ form.file.name }} <span class="text-muted-foreground">({{ fileSize(form.file.size) }})</span></span
                            >
                            <span v-else class="text-sm"><span class="font-medium text-primary">Choose a file</span> or drag it here</span>
                            <span class="mt-1 text-xs text-muted-foreground">.csv or .json, up to {{ Math.round(maxUploadKb / 1024) }} MB</span>
                        </label>
                        <input id="file" type="file" accept=".csv,.json,.txt,text/csv,application/json" class="sr-only" @change="pick" />
                        <p v-if="form.errors.file" class="mt-2 text-sm text-red-600">{{ form.errors.file }}</p>
                    </div>
                    <div v-if="form.progress" class="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div class="h-full bg-primary transition-all" :style="{ width: `${form.progress.percentage}%` }" />
                    </div>
                    <Button type="submit" :disabled="form.processing || !form.file"
                        ><LoaderCircle v-if="form.processing" class="animate-spin" /> Upload and import</Button
                    >
                </form>
            </Panel>

            <Panel title="Import from the CRM API" description="Fetches every page of properties from the active connection.">
                <div v-if="active" class="space-y-4">
                    <div class="rounded-lg border bg-muted/40 p-4 text-sm">
                        <p class="font-medium">{{ active.name }}</p>
                        <p class="text-muted-foreground">{{ active.provider_label }}</p>
                    </div>
                    <Button :disabled="apiStarting" @click="importFromApi"
                        ><LoaderCircle v-if="apiStarting" class="animate-spin" /><CloudDownload v-else /> Start API import</Button
                    >
                </div>
                <div v-else class="space-y-3 text-sm">
                    <p class="text-muted-foreground">There is no active CRM connection for this company.</p>
                    <Button variant="outline" as-child><Link :href="route('crm-connections.index')">Set up a connection</Link></Button>
                </div>
            </Panel>
        </div>

        <Panel
            title="Sample datasets"
            description="Synthetic files in each CRM's format. Each export includes a few deliberately invalid records so rejections can be seen."
            flush
        >
            <div v-if="samples.length" class="divide-y">
                <div v-for="(files, group) in grouped" :key="group" class="px-5 py-4">
                    <h3 class="mb-2 text-sm font-semibold capitalize">
                        {{ group === 'overlap' ? 'Overlapping properties across CRMs' : (providers.find((p) => p.value === group)?.label ?? group) }}
                    </h3>
                    <ul class="space-y-2">
                        <li v-for="sample in files" :key="sample.file" class="flex items-start justify-between gap-4 text-sm">
                            <div class="flex min-w-0 items-start gap-2">
                                <FileJson v-if="sample.format === 'json'" class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                <FileSpreadsheet v-else class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                <div class="min-w-0">
                                    <p class="font-medium">
                                        {{ sample.file.split('/')[1] }}
                                        <span class="font-normal text-muted-foreground"
                                            >· {{ sample.records }} records · {{ fileSize(sample.size) }}</span
                                        >
                                    </p>
                                    <p class="text-xs text-muted-foreground">{{ sample.description }}</p>
                                </div>
                            </div>
                            <Button size="sm" variant="outline" as-child>
                                <a :href="route('sample-data.download', sample.file)" download><Download /> Download</a>
                            </Button>
                        </li>
                    </ul>
                </div>
            </div>
            <p v-else class="px-5 py-4 text-sm text-muted-foreground">No sample files found. Run <code>php artisan sample-data:generate</code>.</p>
        </Panel>
    </AppLayout>
</template>

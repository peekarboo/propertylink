<script setup lang="ts">
import type { SharedData } from '@/types';
import { router, usePage } from '@inertiajs/vue3';
import { Building2 } from 'lucide-vue-next';
import { computed } from 'vue';

const page = usePage<SharedData>();
const current = computed(() => page.props.currentCompany);
const companies = computed(() => page.props.switchableCompanies ?? []);
const isAdmin = computed(() => page.props.auth.user?.is_platform_admin);

function switchTo(event: Event) {
    const id = (event.target as HTMLSelectElement).value;
    if (id && id !== current.value?.id) router.post(route('companies.switch', id));
}
</script>

<template>
    <div class="px-2 group-data-[collapsible=icon]:hidden">
        <label v-if="isAdmin && companies.length" class="block">
            <span class="mb-1 block px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Acting for company</span>
            <select
                :value="current?.id ?? ''"
                class="h-9 w-full rounded-md border border-sidebar-border bg-background px-2 text-sm"
                aria-label="Switch company"
                @change="switchTo"
            >
                <option v-if="!current" value="">Select a company…</option>
                <option v-for="company in companies" :key="company.id" :value="company.id">{{ company.name }}</option>
            </select>
        </label>
        <div v-else-if="current" class="flex items-center gap-2 rounded-md border border-sidebar-border bg-background px-2.5 py-2 text-sm">
            <Building2 class="size-4 shrink-0 text-muted-foreground" />
            <span class="truncate font-medium">{{ current.name }}</span>
        </div>
        <p v-if="current" class="mt-1.5 truncate px-1 text-xs text-muted-foreground">
            CRM: {{ current.active_connection ? current.active_connection.provider_label : 'not connected' }}
        </p>
    </div>
</template>

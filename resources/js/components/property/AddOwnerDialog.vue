<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Owner } from '@/types';
import { Link, useForm } from '@inertiajs/vue3';
import { useDebounceFn } from '@vueuse/core';
import { LoaderCircle } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';

const props = defineProps<{ propertyId: string }>();
const open = defineModel<boolean>('open', { default: false });

const search = ref('');
const results = ref<Owner[]>([]);
const loading = ref(false);
const selected = ref<Owner | null>(null);

const form = useForm({
    property_id: props.propertyId,
    owner_id: '',
    is_vendor: true,
    is_landlord: false,
    is_primary_contact: false,
    ownership_share: '' as string | number,
});

const rolesError = computed(() => (form.errors as Record<string, string>).roles);

const find = useDebounceFn(async () => {
    loading.value = true;
    try {
        const response = await fetch(route('properties.owner-options', { search: search.value }), { headers: { Accept: 'application/json' } });
        results.value = (await response.json()).data;
    } finally {
        loading.value = false;
    }
}, 300);
watch(search, find);
watch(open, (isOpen) => {
    if (isOpen) {
        selected.value = null;
        search.value = '';
        form.reset();
        form.clearErrors();
        find();
    }
});

function submit() {
    form.owner_id = selected.value?.id ?? '';
    form.post(route('ownerships.store'), { preserveScroll: true, onSuccess: () => (open.value = false) });
}
</script>

<template>
    <Dialog v-model:open="open">
        <DialogContent class="sm:max-w-lg">
            <DialogHeader>
                <DialogTitle>Associate an owner</DialogTitle>
                <DialogDescription>Choose an existing owner and their role for this property. Roles are recorded per property.</DialogDescription>
            </DialogHeader>

            <div class="space-y-4">
                <div v-if="selected" class="flex items-center justify-between rounded-lg border bg-muted/40 p-3 text-sm">
                    <div>
                        <p class="font-medium">{{ selected.display_name }}</p>
                        <p class="text-xs text-muted-foreground">{{ selected.email ?? selected.phone ?? selected.mobile }}</p>
                    </div>
                    <Button variant="ghost" size="sm" @click="selected = null">Change</Button>
                </div>
                <template v-else>
                    <FormField id="owner-search" label="Owner" :error="form.errors.owner_id">
                        <div class="relative">
                            <Input id="owner-search" v-model="search" placeholder="Search by name, email or phone" autocomplete="off" />
                            <LoaderCircle v-if="loading" class="absolute right-3 top-3 size-4 animate-spin text-muted-foreground" />
                        </div>
                    </FormField>
                    <ul v-if="results.length" class="max-h-56 divide-y overflow-auto rounded-lg border">
                        <li v-for="owner in results" :key="owner.id">
                            <button type="button" class="w-full px-3 py-2 text-left text-sm hover:bg-accent" @click="selected = owner">
                                <span class="font-medium">{{ owner.display_name }}</span>
                                <span class="ml-2 text-xs text-muted-foreground">{{ owner.email }}</span>
                            </button>
                        </li>
                    </ul>
                    <p v-else-if="!loading" class="text-sm text-muted-foreground">
                        No owners found. <Link :href="route('owners.create')" class="text-primary hover:underline">Create a new owner</Link>.
                    </p>
                </template>

                <fieldset class="space-y-2">
                    <legend class="text-sm font-medium">Role for this property</legend>
                    <div class="flex gap-6">
                        <Label class="flex items-center gap-2 font-normal"><Checkbox v-model:checked="form.is_vendor" /> Vendor (selling)</Label>
                        <Label class="flex items-center gap-2 font-normal"><Checkbox v-model:checked="form.is_landlord" /> Landlord (letting)</Label>
                    </div>
                    <p v-if="rolesError" class="text-sm text-red-600">{{ rolesError }}</p>
                </fieldset>
                <div class="grid grid-cols-2 gap-4">
                    <Label class="flex items-center gap-2 font-normal"><Checkbox v-model:checked="form.is_primary_contact" /> Primary contact</Label>
                    <FormField id="share" label="Ownership share (%)" :error="form.errors.ownership_share"
                        ><Input id="share" v-model="form.ownership_share" type="number" min="0" max="100"
                    /></FormField>
                </div>
            </div>

            <DialogFooter class="gap-2">
                <Button variant="outline" @click="open = false">Cancel</Button>
                <Button :disabled="form.processing || !selected" @click="submit"
                    ><LoaderCircle v-if="form.processing" class="animate-spin" /> Associate owner</Button
                >
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>

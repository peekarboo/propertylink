<script setup lang="ts">
import FormField from '@/components/app/FormField.vue';
import SelectInput from '@/components/app/SelectInput.vue';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { Option } from '@/types';
import { useForm } from '@inertiajs/vue3';
import { LoaderCircle } from 'lucide-vue-next';

const props = defineProps<{ propertyId: string; types: Option[] }>();
const open = defineModel<boolean>('open', { default: false });

const form = useForm({ event_type: '', event_date: new Date().toISOString().slice(0, 16), description: '' });

function submit() {
    form.post(route('properties.activities.store', props.propertyId), {
        preserveScroll: true,
        onSuccess: () => {
            open.value = false;
            form.reset();
        },
    });
}
</script>

<template>
    <Dialog v-model:open="open">
        <DialogContent class="sm:max-w-md">
            <DialogHeader>
                <DialogTitle>Record activity</DialogTitle>
                <DialogDescription
                    >Add an event to this property's timeline. Status and price changes made by editing the property are recorded
                    automatically.</DialogDescription
                >
            </DialogHeader>
            <div class="grid gap-4">
                <FormField id="event_type" label="Event" required :error="form.errors.event_type"
                    ><SelectInput id="event_type" v-model="form.event_type" :options="types" placeholder="Choose an event"
                /></FormField>
                <FormField id="event_date" label="Date" :error="form.errors.event_date"
                    ><Input id="event_date" v-model="form.event_date" type="datetime-local"
                /></FormField>
                <FormField id="description" label="Note" :error="form.errors.description"
                    ><Input id="description" v-model="form.description" maxlength="191"
                /></FormField>
            </div>
            <DialogFooter class="gap-2">
                <Button variant="outline" @click="open = false">Cancel</Button>
                <Button :disabled="form.processing" @click="submit"><LoaderCircle v-if="form.processing" class="animate-spin" /> Record</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>

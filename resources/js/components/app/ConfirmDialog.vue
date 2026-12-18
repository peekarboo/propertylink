<script setup lang="ts">
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

defineProps<{ title: string; description: string; confirmLabel?: string; destructive?: boolean; processing?: boolean }>();
const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ (e: 'confirm'): void }>();
</script>

<template>
    <Dialog v-model:open="open">
        <DialogContent>
            <DialogHeader>
                <DialogTitle>{{ title }}</DialogTitle>
                <DialogDescription>{{ description }}</DialogDescription>
            </DialogHeader>
            <DialogFooter class="gap-2">
                <Button variant="outline" @click="open = false">Cancel</Button>
                <Button :variant="destructive ? 'destructive' : 'default'" :disabled="processing" @click="emit('confirm')">
                    {{ confirmLabel ?? 'Confirm' }}
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>

<script setup lang="ts">
import type { SharedData } from '@/types';
import { router, usePage } from '@inertiajs/vue3';
import { CircleAlert, CircleCheck, X } from 'lucide-vue-next';
import { onBeforeUnmount, ref, watch } from 'vue';

interface Toast {
    id: number;
    type: 'success' | 'error';
    message: string;
}

const page = usePage<SharedData>();
const toasts = ref<Toast[]>([]);
let next = 1;

function push(type: Toast['type'], message: string | null | undefined) {
    if (!message) return;
    const id = next++;
    toasts.value.push({ id, type, message });
    setTimeout(() => dismiss(id), type === 'error' ? 9000 : 5000);
}

function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id);
}

watch(
    () => page.props.flash,
    (flash) => {
        push('success', flash?.success);
        push('error', flash?.error);
    },
    { immediate: true, deep: true },
);

// Surface server and network failures that are not validation errors.
const removeInvalid = router.on('invalid', (event) => {
    const status = event.detail.response?.status;
    if (status && status >= 400) {
        event.preventDefault();
        push(
            'error',
            status === 403
                ? 'You do not have permission to do that.'
                : status === 404
                  ? 'That record could not be found.'
                  : 'Something went wrong. Please try again.',
        );
    }
});
const removeException = router.on('exception', () => push('error', 'The request could not be completed. Check your connection and try again.'));
onBeforeUnmount(() => {
    removeInvalid();
    removeException();
});
</script>

<template>
    <div class="pointer-events-none fixed right-4 top-4 z-[100] flex w-full max-w-sm flex-col gap-2" aria-live="polite">
        <TransitionGroup
            enter-active-class="transition duration-200 ease-out"
            enter-from-class="translate-y-1 opacity-0"
            leave-active-class="transition duration-150 ease-in"
            leave-to-class="opacity-0"
        >
            <div
                v-for="toast in toasts"
                :key="toast.id"
                class="pointer-events-auto flex items-start gap-3 rounded-lg border bg-background p-3 text-sm shadow-lg"
                :class="toast.type === 'error' ? 'border-red-200 dark:border-red-900' : 'border-emerald-200 dark:border-emerald-900'"
                :role="toast.type === 'error' ? 'alert' : 'status'"
            >
                <CircleCheck v-if="toast.type === 'success'" class="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <CircleAlert v-else class="mt-0.5 size-4 shrink-0 text-red-600" />
                <p class="flex-1">{{ toast.message }}</p>
                <button
                    type="button"
                    class="rounded p-0.5 text-muted-foreground hover:text-foreground"
                    aria-label="Dismiss"
                    @click="dismiss(toast.id)"
                >
                    <X class="size-4" />
                </button>
            </div>
        </TransitionGroup>
    </div>
</template>

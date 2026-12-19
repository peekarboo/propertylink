<script setup lang="ts">
import { Button } from '@/components/ui/button';
import { Head, Link } from '@inertiajs/vue3';
import { computed } from 'vue';

const props = defineProps<{ status: number; message: string }>();

const title = computed(
    () =>
        ({
            403: 'Access denied',
            404: 'Page not found',
            419: 'Page expired',
            429: 'Too many requests',
            500: 'Something went wrong',
        })[props.status] ?? 'Error',
);
</script>

<template>
    <Head :title="title" />
    <div class="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
        <div class="max-w-md text-center">
            <p class="text-sm font-semibold text-muted-foreground">{{ status }}</p>
            <h1 class="mt-2 text-2xl font-semibold">{{ title }}</h1>
            <p class="mt-3 text-muted-foreground">{{ message }}</p>
            <Button as-child class="mt-6">
                <Link href="/">Back to PropertyLink</Link>
            </Button>
        </div>
    </div>
</template>

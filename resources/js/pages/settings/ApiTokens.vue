<script setup lang="ts">
import HeadingSmall from '@/components/HeadingSmall.vue';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout.vue';
import SettingsLayout from '@/layouts/settings/Layout.vue';
import { dateTime } from '@/lib/format';
import { Head, router, useForm } from '@inertiajs/vue3';
import { Check, Copy, Trash2 } from 'lucide-vue-next';
import { ref } from 'vue';

defineProps<{ tokens: { id: number; name: string; last_used_at: string | null; created_at: string }[]; newToken: string | null }>();

const form = useForm({ name: '' });
const copied = ref(false);

function create() {
    form.post(route('api-tokens.store'), { preserveScroll: true, onSuccess: () => form.reset() });
}

async function copy(token: string) {
    await navigator.clipboard.writeText(token);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
}

function revoke(id: number) {
    router.delete(route('api-tokens.destroy', id), { preserveScroll: true });
}
</script>

<template>
    <AppLayout :breadcrumbs="[{ title: 'API tokens', href: route('api-tokens.index') }]">
        <Head title="API tokens" />
        <SettingsLayout>
            <div class="space-y-6">
                <HeadingSmall
                    title="API tokens"
                    description="Personal access tokens for the PropertyLink JSON API (see docs/API.md). Requests are limited to your company's data."
                />

                <div
                    v-if="newToken"
                    class="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/40"
                >
                    <p class="font-medium">Copy your new token now. It will not be shown again.</p>
                    <div class="flex items-center gap-2">
                        <code class="flex-1 break-all rounded bg-background px-2 py-1.5 text-xs">{{ newToken }}</code>
                        <Button size="sm" variant="outline" @click="copy(newToken)"
                            ><Check v-if="copied" /><Copy v-else /> {{ copied ? 'Copied' : 'Copy' }}</Button
                        >
                    </div>
                </div>

                <form class="flex items-end gap-2" @submit.prevent="create">
                    <div class="grid flex-1 gap-2">
                        <Label for="token-name">Token name</Label>
                        <Input id="token-name" v-model="form.name" placeholder="e.g. Reporting script" />
                        <InputError :message="form.errors.name" />
                    </div>
                    <Button type="submit" :disabled="form.processing">Create token</Button>
                </form>

                <ul v-if="tokens.length" class="divide-y rounded-lg border">
                    <li v-for="token in tokens" :key="token.id" class="flex items-center justify-between px-4 py-3 text-sm">
                        <div>
                            <p class="font-medium">{{ token.name }}</p>
                            <p class="text-xs text-muted-foreground">
                                Created {{ dateTime(token.created_at) }} ·
                                {{ token.last_used_at ? `last used ${dateTime(token.last_used_at)}` : 'never used' }}
                            </p>
                        </div>
                        <Button size="icon" variant="ghost" :aria-label="`Revoke ${token.name}`" @click="revoke(token.id)"
                            ><Trash2 class="text-muted-foreground"
                        /></Button>
                    </li>
                </ul>
                <p v-else class="text-sm text-muted-foreground">You have no API tokens.</p>
            </div>
        </SettingsLayout>
    </AppLayout>
</template>

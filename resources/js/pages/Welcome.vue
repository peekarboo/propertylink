<script setup lang="ts">
import AppLogoIcon from '@/components/AppLogoIcon.vue';
import { Button } from '@/components/ui/button';
import { Head, Link } from '@inertiajs/vue3';
import { Building2, FileUp, History, PlugZap, ShieldCheck, Users } from 'lucide-vue-next';

const features = [
    {
        icon: PlugZap,
        title: 'Three CRM integrations',
        text: 'EstateConnect, PropertyFlow and RealtyBase, each with its own format, identifiers and status conventions.',
    },
    {
        icon: FileUp,
        title: 'CSV, JSON and API imports',
        text: 'Validated imports that create and update records by CRM identifier and report every rejection.',
    },
    {
        icon: Building2,
        title: 'Addresses and listings',
        text: 'Physical addresses are kept apart from listings, so one property can be marketed many times.',
    },
    {
        icon: Users,
        title: 'Owners, vendors and landlords',
        text: 'Roles belong to each property relationship: one owner can sell one property and let another.',
    },
    { icon: History, title: 'Property activity', text: 'A chronological timeline of listings, price changes, status changes, sales and lets.' },
    { icon: ShieldCheck, title: 'Tenant isolation', text: 'Every company sees only its own data, in the interface and the API.' },
];
</script>

<template>
    <Head title="Property CRM integration platform" />
    <div class="min-h-screen bg-background text-foreground">
        <header class="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
            <div class="flex items-center gap-2 font-semibold">
                <span class="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground"
                    ><AppLogoIcon class="size-5"
                /></span>
                PropertyLink
            </div>
            <Button as-child><Link :href="route('login')">Log in</Link></Button>
        </header>
        <main class="mx-auto max-w-6xl px-6 pb-20 pt-12">
            <section class="max-w-2xl">
                <h1 class="text-4xl font-semibold tracking-tight sm:text-5xl">One home for property and ownership data from every CRM.</h1>
                <p class="mt-5 text-lg text-muted-foreground">
                    PropertyLink lets estate agencies and property companies import, manage and retrieve properties, owners, vendors and landlords
                    from their CRM provider.
                </p>
                <div class="mt-8 flex gap-3">
                    <Button size="lg" as-child><Link :href="route('login')">Log in</Link></Button>
                </div>
            </section>
            <section class="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <div v-for="feature in features" :key="feature.title" class="rounded-xl border bg-card p-5">
                    <component :is="feature.icon" class="size-5 text-primary" />
                    <h2 class="mt-3 font-medium">{{ feature.title }}</h2>
                    <p class="mt-1 text-sm text-muted-foreground">{{ feature.text }}</p>
                </div>
            </section>
            <p class="mt-16 text-xs text-muted-foreground">All CRM providers and data in this application are fictional and synthetic.</p>
        </main>
    </div>
</template>

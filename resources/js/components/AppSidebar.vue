<script setup lang="ts">
import CompanySwitcher from '@/components/app/CompanySwitcher.vue';
import NavMain from '@/components/NavMain.vue';
import NavUser from '@/components/NavUser.vue';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { type NavItem, type SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/vue3';
import { Activity, Building2, FileUp, Home, KeyRound, LayoutGrid, MapPin, PlugZap, Tag, UserRound, Users } from 'lucide-vue-next';
import { computed } from 'vue';
import AppLogo from './AppLogo.vue';

const page = usePage<SharedData>();

const portfolio: NavItem[] = [
    { title: 'Dashboard', href: route('dashboard'), icon: LayoutGrid },
    { title: 'Properties', href: route('properties.index'), icon: Home },
    { title: 'Addresses', href: route('addresses.index'), icon: MapPin },
    { title: 'Property activity', href: route('activity.index'), icon: Activity },
];

const people: NavItem[] = [
    { title: 'Owners', href: route('owners.index'), icon: Users },
    { title: 'Vendors', href: route('vendors.index'), icon: Tag },
    { title: 'Landlords', href: route('landlords.index'), icon: KeyRound },
];

const integration: NavItem[] = [
    { title: 'CRM connections', href: route('crm-connections.index'), icon: PlugZap },
    { title: 'Data imports', href: route('imports.index'), icon: FileUp },
];

const administration = computed<NavItem[]>(() => [
    { title: page.props.auth.user?.is_platform_admin ? 'Companies' : 'My company', href: route('companies.index'), icon: Building2 },
    { title: 'User settings', href: route('profile.edit'), icon: UserRound },
]);
</script>

<template>
    <Sidebar collapsible="icon" variant="inset">
        <SidebarHeader>
            <SidebarMenu>
                <SidebarMenuItem>
                    <SidebarMenuButton size="lg" as-child>
                        <Link :href="route('dashboard')">
                            <AppLogo />
                        </Link>
                    </SidebarMenuButton>
                </SidebarMenuItem>
            </SidebarMenu>
            <CompanySwitcher />
        </SidebarHeader>

        <SidebarContent class="gap-1">
            <NavMain label="Portfolio" :items="portfolio" />
            <NavMain label="Owners" :items="people" />
            <NavMain label="Integration" :items="integration" />
            <NavMain label="Administration" :items="administration" />
        </SidebarContent>

        <SidebarFooter>
            <NavUser />
        </SidebarFooter>
    </Sidebar>
    <slot />
</template>

import type { LucideIcon } from 'lucide-vue-next';

export * from './models';

export interface Auth {
    user: User;
}

export interface BreadcrumbItem {
    title: string;
    href: string;
}

export interface NavItem {
    title: string;
    href: string;
    icon?: LucideIcon;
    isActive?: boolean;
}

export interface CurrentCompany {
    id: string;
    name: string;
    active_connection: { id: string; name: string; provider: string; provider_label: string } | null;
}

export interface SharedData {
    name: string;
    auth: Auth;
    currentCompany: CurrentCompany | null;
    switchableCompanies: { id: string; name: string }[];
    flash: { success: string | null; error: string | null };
    ziggy: {
        location: string;
        url: string;
        port: null | number;
        defaults: Record<string, unknown>;
        routes: Record<string, string>;
    };
    [key: string]: unknown;
}

export interface User {
    id: number;
    name: string;
    email: string;
    avatar?: string;
    role: 'admin' | 'member' | null;
    is_platform_admin: boolean;
    can_manage_connections: boolean;
    email_verified_at: string | null;
    created_at: string;
    updated_at: string;
}

export type BreadcrumbItemType = BreadcrumbItem;

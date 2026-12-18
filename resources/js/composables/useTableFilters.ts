import type { Sorting } from '@/types';
import { router } from '@inertiajs/vue3';
import { useDebounceFn } from '@vueuse/core';
import { onBeforeUnmount, reactive, ref, watch } from 'vue';

type Filters = Record<string, string | number | null | undefined>;

/**
 * State for a server-side data table: filters, sorting and page size are kept in the
 * query string and every change triggers a partial Inertia visit.
 */
export function useTableFilters<T extends Filters>(url: () => string, initial: T, sorting?: Sorting, only?: string[]) {
    const filters = reactive({ ...initial }) as T;
    const sort = ref(sorting?.sort ?? '');
    const direction = ref<'asc' | 'desc'>(sorting?.direction ?? 'desc');
    const perPage = ref(sorting?.per_page ?? 25);
    const loading = ref(false);

    const removeStart = router.on('start', () => (loading.value = true));
    const removeFinish = router.on('finish', () => (loading.value = false));
    onBeforeUnmount(() => {
        removeStart();
        removeFinish();
    });

    function query(): Record<string, string | number> {
        const params: Record<string, string | number> = {};
        Object.entries(filters).forEach(([key, value]) => {
            if (value !== null && value !== undefined && value !== '') params[key] = value as string | number;
        });
        if (sort.value) params.sort = sort.value;
        if (direction.value) params.direction = direction.value;
        if (perPage.value) params.per_page = perPage.value;
        return params;
    }

    function apply() {
        router.get(url(), query(), { preserveState: true, preserveScroll: true, replace: true, only });
    }

    const debouncedApply = useDebounceFn(apply, 350);

    watch(
        () => ({ ...filters }),
        (next, previous) => {
            // Free-text search is debounced; select-style filters apply immediately.
            const onlySearchChanged = Object.keys(next).every((k) => k === 'search' || next[k] === previous[k]);
            if (onlySearchChanged) debouncedApply();
            else apply();
        },
    );

    watch(perPage, apply);

    function sortBy(key: string) {
        if (sort.value === key) {
            direction.value = direction.value === 'asc' ? 'desc' : 'asc';
        } else {
            sort.value = key;
            direction.value = 'asc';
        }
        apply();
    }

    function reset() {
        Object.keys(filters).forEach((key) => ((filters as Filters)[key] = ''));
    }

    const hasFilters = () => Object.values(filters).some((v) => v !== null && v !== undefined && v !== '');

    return { filters, sort, direction, perPage, loading, sortBy, reset, hasFilters, apply };
}

<script setup lang="ts">
import Badge from './Badge.vue';

defineProps<{ vendor: boolean; landlord: boolean }>();
</script>

<template>
    <span class="inline-flex flex-wrap gap-1">
        <Badge v-if="vendor" tone="blue">Vendor</Badge>
        <Badge v-if="landlord" tone="teal">Landlord</Badge>
        <Badge v-if="!vendor && !landlord">No role</Badge>
    </span>
</template>

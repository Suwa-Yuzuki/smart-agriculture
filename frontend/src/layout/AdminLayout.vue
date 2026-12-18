<template>
  <PortalLayout portal="admin" portal-label="管理端" :menu-items="adminMenuItems" />
</template>

<script setup>
import PortalLayout from './PortalLayout.vue'
import { adminMenuItems } from '@/router/menus'
</script>

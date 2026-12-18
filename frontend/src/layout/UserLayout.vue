<template>
  <PortalLayout portal="user" portal-label="用户端" :menu-items="userMenuItems" />
</template>

<script setup>
import PortalLayout from './PortalLayout.vue'
import { userMenuItems } from '@/router/menus'
</script>

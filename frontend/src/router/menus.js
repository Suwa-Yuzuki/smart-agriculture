export const userMenuItems = [
  {
    path: '/user/dashboard',
    title: '首页概览',
    icon: 'House',
    permission: 'user:dashboard',
  },
  {
    path: '/user/farms',
    title: '农场管理',
    icon: 'MapLocation',
    permission: 'user:farms',
  },
  {
    path: '/user/crops',
    title: '农作物管理',
    icon: 'Grape',
    permission: 'user:crops',
  },
  {
    path: '/user/planting',
    title: '种植管理',
    icon: 'Calendar',
    permission: 'user:planting',
  },
  {
    path: '/user/farming',
    title: '农事、采收与批次追溯',
    icon: 'Notebook',
    permission: 'user:farming',
  },
  {
    path: '/user/profile',
    title: '个人中心',
    icon: 'User',
    permission: 'user:profile',
  },
]

export const adminMenuItems = [
  {
    path: '/admin/dashboard',
    title: '系统首页',
    icon: 'Odometer',
    permission: 'admin:dashboard',
  },
  {
    path: '/admin/farms',
    title: '农场与区域管理',
    icon: 'MapLocation',
    permission: 'admin:farms',
  },
  {
    path: '/admin/crops',
    title: '农作物档案管理',
    icon: 'Grape',
    permission: 'admin:crops',
  },
  {
    path: '/admin/batches',
    title: '种植批次管理',
    icon: 'Calendar',
    permission: 'admin:batches',
  },
  {
    path: '/admin/farming',
    title: '农事与采收管理',
    icon: 'Notebook',
    permission: 'admin:farming',
  },
  {
    path: '/admin/users',
    title: '用户管理',
    icon: 'UserFilled',
    permission: 'admin:users',
  },
  {
    path: '/admin/roles',
    title: '角色权限管理',
    icon: 'Lock',
    permission: 'admin:roles',
  },
]

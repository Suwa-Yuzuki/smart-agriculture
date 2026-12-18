export const userMenuItems = [
  {
    path: '/user/dashboard',
    title: '首页概览',
    icon: 'House',
    permission: 'user:dashboard',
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

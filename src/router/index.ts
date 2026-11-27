import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'logs',
      component: () => import('@/features/logs/LogsPlaceholderView.vue')
    }
  ]
})

export default router

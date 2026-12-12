import { createRouter, createWebHistory } from 'vue-router'

import PrintProofs from '@/views/PrintProofs.vue'
import PrintDesk from '@/views/PrintDesk.vue'
import ProofArtifact from '@/views/ProofArtifact.vue'
import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/print-proofs', name: 'print-proofs', component: PrintProofs },
    { path: '/print-desk', name: 'print-desk', component: PrintDesk },
    { path: '/proof-artifact/:kind/:id', name: 'proof-artifact', component: ProofArtifact },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router

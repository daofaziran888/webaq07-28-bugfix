<template>
  <section class="page artifact-page">
    <header class="page-head">
      <div>
        <h2>{{ title }}</h2>
        <p class="page-desc">
          校样快照按净化规则渲染：只有序号语义（ol[start]/li[value]）进入 DOM，备注属性与外观装饰属性一律剥离。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" to="/print-desk" data-testid="back-to-desk">返回印务回单窗口</RouterLink>
        <button class="btn primary" type="button" data-testid="download-artifact" @click="downloadArtifact">下载这份校样 HTML</button>
      </div>
    </header>

    <template v-if="found">
      <div v-if="banner" class="proof-banner" data-testid="artifact-banner">{{ banner }}</div>
      <div class="proof-meta-card" data-testid="artifact-meta">
        <dl>
          <template v-for="row in metaRows" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </template>
        </dl>
      </div>

      <article class="artifact-sheet" :data-testid="artifactTestId">
        <section v-for="(section, index) in sections" :key="index" class="artifact-section">
          <h3 v-if="section.heading" class="artifact-section-title">{{ section.heading }}</h3>
          <div class="proof-preview artifact-list" :data-testid="`${artifactTestId}-list-${index}`" v-html="proofHTML(section.sourceHtml)" />
        </section>
      </article>
    </template>
    <p v-else class="empty-state" data-testid="artifact-missing">找不到对应的校样快照（可能已复位样例），请回窗口重新领取或复核印次。</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { proofHTML } from '@/proof/content'
import { loadDesk } from '@/proof/desk-store'
import { buildArtifactDocument, downloadTextFile, type ArtifactMetaRow } from '@/proof/printing'
import type { MaterialRef, PrintRun } from '@/proof/desk-types'

const route = useRoute()
const kind = computed(() => String(route.params.kind ?? ''))
const id = computed(() => String(route.params.id ?? ''))
const desk = loadDesk()

function formatTime(iso?: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(/\//g, '-')
}

interface ArtifactSection {
  heading?: string
  sourceHtml: string
}

const pickup = computed(() => {
  if (kind.value !== 'pickup') return undefined
  for (const receipt of desk.receipts) {
    const found = receipt.pickups.find((item) => item.id === id.value)
    if (found) return { receipt, pickup: found }
  }
  return undefined
})

const run = computed<PrintRun | undefined>(() => {
  if (kind.value !== 'run') return undefined
  return desk.runs.find((item) => item.id === id.value)
})

const found = computed(() => Boolean(pickup.value || run.value))

const title = computed(() => {
  if (pickup.value) return `实际领到的校样 · 领取记录 ${pickup.value.pickup.id}`
  if (run.value) return `已签发印次校样 · ${run.value.id}`
  return '校样快照'
})

const artifactTestId = computed(() => (kind.value === 'pickup' ? 'received-proof' : 'run-proof'))

const banner = computed(() => {
  if (pickup.value) {
    const p = pickup.value.pickup
    return `本件为接班人 ${p.receivedBy} 持回单 ${p.receiptId} 实际领取的材料；核销范围：${p.scopeLabel}。编号依据以回单窗口回查记录为准。`
  }
  if (run.value?.verification) return run.value.verification.summary
  return ''
})

const metaRows = computed<ArtifactMetaRow[]>(() => {
  if (pickup.value) {
    const { receipt, pickup: p } = pickup.value
    return [
      { label: '回单号', value: receipt.id },
      { label: '卷/题号', value: `${receipt.volume} 卷 · ${receipt.questionNumber}（${receipt.paperName}）` },
      { label: '领取记录', value: p.id },
      { label: '领取人/时间', value: `${p.receivedBy} / ${formatTime(p.receivedAt)}` },
      { label: '办理方式', value: p.mode === 'single' ? '单项勘误' : '整题替换' },
      { label: '核销范围', value: p.scopeLabel },
      { label: '编号依据', value: `${receipt.reviewId}（${receipt.sheetId}）` },
    ]
  }
  if (run.value) {
    const r = run.value
    return [
      { label: '印次编号', value: `${r.id}（${r.edition}）` },
      { label: '卷/题号', value: `${r.volume} 卷 · ${r.questionNumber}（${r.paperName}）` },
      { label: '签发时间', value: formatTime(r.issuedAt) },
      { label: '冻结校对依据', value: `${r.basis.reviewId}（${r.basis.reviewer}）` },
      { label: '冻结起号/编号', value: `首项标 ${r.basis.startNumber}；第 ${r.basis.itemNumbers.join('、')} 项` },
      { label: '取得情况', value: r.obtained ? `${r.obtained.by} 已于 ${formatTime(r.obtained.at)} 取得` : '尚未登记取得' },
    ]
  }
  return []
})

const sections = computed<ArtifactSection[]>(() => {
  if (pickup.value) {
    return pickup.value.pickup.materials.map((material: MaterialRef) => ({
      heading: material.title,
      sourceHtml: material.sourceHtml,
    }))
  }
  if (run.value) {
    return [
      {
        heading: `${run.value.paperName} · ${run.value.questionNumber} 整题校样（依据 ${run.value.basis.reviewId}）`,
        sourceHtml: run.value.sourceHtml,
      },
    ]
  }
  return []
})

function downloadArtifact(): void {
  const html = buildArtifactDocument(title.value, metaRows.value, sections.value, banner.value)
  const filename = kind.value === 'pickup' ? `received-proof-${id.value}.html` : `run-proof-${id.value}.html`
  downloadTextFile(filename, html)
}
</script>

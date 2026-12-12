<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h2>印制校样</h2>
        <p class="page-desc">登记校样、核对起始编号与选项对应关系、核对印制范围并签发考生版。</p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" to="/print-desk" data-testid="open-print-desk">印务回单窗口（另一入口）</RouterLink>
        <button class="btn" type="button" data-testid="reset-proofs" @click="resetSample">恢复虚构样例</button>
      </div>
    </header>
    <form class="filter-bar" @submit.prevent="register">
      <label class="filter-item">试卷号<input v-model.trim="draft.paper" required></label>
      <label class="filter-item">题号<input v-model.trim="draft.number" required></label>
      <label class="filter-item">用途
        <select v-model="draft.audience"><option>考生</option><option>内部</option></select>
      </label>
      <label class="filter-item">校样正文<textarea v-model="draft.body" required placeholder="可粘贴 &lt;ol start=&quot;3&quot;&gt;…&lt;/ol&gt; 列表"></textarea></label>
      <label class="filter-item">内部备注<input v-model="draft.note"></label>
      <button class="btn primary" type="submit">登记校样</button>
    </form>
    <p v-if="message" :class="['desk-notice', messageTone]" role="status" data-testid="proof-message">{{ message }}</p>
    <div class="table-scroll"><table class="data-table proof-table">
      <thead><tr><th>试卷号</th><th>题号</th><th>用途</th><th>校样预览（编号核对）</th><th>内部备注</th><th>状态</th><th>办理</th></tr></thead>
      <tbody>
        <tr v-for="proof in proofs" :key="proof.id" :data-testid="`proof-row-${proof.id}`">
          <td>{{ proof.paper }}</td>
          <td>{{ proof.number }}</td>
          <td>{{ proof.audience }}</td>
          <td class="preview-cell">
            <div class="proof-preview" :aria-label="`${proof.paper} ${proof.number} 校样预览`" :data-testid="`preview-${proof.id}`" v-html="proofHTML(proof.body)" />
            <ul class="numbering-summary" :data-testid="`numbering-${proof.id}`">
              <li v-for="(list, index) in orderedLists(proof.body)" :key="index" :data-testid="`numbering-line-${proof.id}-${index}`">
                有序列表起号 <strong>{{ list.start }}</strong>：首项标 <strong>{{ list.items[0]?.number ?? list.start }}</strong>，编号顺序 {{ list.items.map((item) => item.number).join('、') }}
              </li>
              <li v-if="!orderedLists(proof.body).length" class="muted">正文无有序列表</li>
            </ul>
            <p :class="['preview-check', checkFor(proof).ok ? 'check-pass' : 'check-fail']" :data-testid="`preview-check-${proof.id}`">
              {{ checkFor(proof).ok ? '✔' : '✘' }} {{ checkFor(proof).text }}
            </p>
            <RouterLink
              v-if="proof.refs?.receiptId"
              class="link desk-link"
              :to="`/print-desk?receipt=${encodeURIComponent(proof.refs?.receiptId ?? '')}`"
              :data-testid="`to-desk-${proof.id}`"
            >到回单窗口核对同一份题单与回执权限 →</RouterLink>
            <button
              v-if="proof.audience === '考生' && proof.status === '准印'"
              class="link"
              type="button"
              :data-testid="`download-one-${proof.id}`"
              @click="downloadOne(proof)"
            >下载该题考生校样</button>
          </td>
          <td class="note-cell">{{ proof.note || '—' }}</td>
          <td>{{ proof.status }}</td>
          <td><div class="row-actions">
            <button type="button" class="btn" :data-testid="`approve-${proof.id}`" @click="decide(proof.id, '准印')">准印</button>
            <button type="button" class="btn" :data-testid="`reject-${proof.id}`" @click="decide(proof.id, '退回')">退回</button>
          </div></td>
        </tr>
        <tr v-if="!proofs.length"><td colspan="7">暂无校样</td></tr>
      </tbody>
    </table></div>
    <form class="filter-bar issue-bar" @submit.prevent="issue">
      <label class="filter-item">签发试卷号
        <select v-model="issuePaper" required><option disabled value="">选择试卷</option><option v-for="paper in papers" :key="paper">{{ paper }}</option></select>
      </label>
      <button class="btn primary" type="submit" :disabled="!available.length" data-testid="download-all">下载考生校样</button>
      <p aria-live="polite" data-testid="available-count">{{ available.length }} 题可签发</p>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { extractNumberedLists, proofHTML } from '@/proof/content'
import type { NumberedListInfo, Proof } from '@/proof/content'
import { listProofs, markProof, registerProof, resetProofs } from '@/proof/records'
import type { ProofInput, ProofStatus } from '@/proof/records'
import { downloadPrintDocument, printableProofs } from '@/proof/printing'
import { loadDesk, resetDesk } from '@/proof/desk-store'

const draft = reactive<ProofInput>({ paper: '', number: '', body: '', audience: '考生', note: '' })
const proofs = ref<Proof[]>(listProofs())
const message = ref('')
const messageTone = ref<'ok' | 'error'>('ok')
const issuePaper = ref('')
const desk = ref(loadDesk())
const papers = computed(() => Array.from(new Set(proofs.value.map((proof) => proof.paper))))
const available = computed(() => printableProofs(proofs.value, issuePaper.value))

function orderedLists(body: string): NumberedListInfo[] {
  return extractNumberedLists(body).filter((list) => list.tag === 'OL')
}

function checkFor(proof: Proof): { ok: boolean; text: string } {
  const lists = orderedLists(proof.body)
  const first = lists[0]
  const sheetId = proof.refs?.sheetId
  const sheet = sheetId ? desk.value.sheets.find((item) => item.id === sheetId) : undefined
  if (!first) return { ok: true, text: '正文不含有序选项列表' }
  const renderedNumbers = first.items.map((item) => item.number)
  if (!sheet) {
    return { ok: true, text: `列表起号 ${first.start}，首项标 ${renderedNumbers[0] ?? first.start}` }
  }
  const expected = sheet.options.map((option) => option.number)
  const ok =
    renderedNumbers.length === expected.length && renderedNumbers.every((value, index) => value === expected[index])
  return ok
    ? {
        ok: true,
        text: `编号与原题单 ${sheet.id} 一致、逐项对应：首项标 ${renderedNumbers[0]}（顺序 ${renderedNumbers.join('、')}），普通列表缺省仍从 1 开始。`,
      }
    : {
        ok: false,
        text: `编号与原题单 ${sheet.id} 错位、不一致：预览顺序为 ${renderedNumbers.join('、')}，题单法定编号为 ${expected.join('、')}，不能据此补印。`,
      }
}

function register(): void {
  try {
    const proof = registerProof(draft)
    proofs.value = listProofs()
    issuePaper.value = proof.paper
    draft.number = ''
    draft.body = ''
    draft.note = ''
    messageTone.value = 'ok'
    message.value = '校样已登记'
  } catch (error) {
    messageTone.value = 'error'
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function decide(id: string, status: Exclude<ProofStatus, '待校'>): void {
  markProof(id, status)
  proofs.value = listProofs()
  messageTone.value = 'ok'
  message.value = `校样已${status}`
}

function downloadOne(proof: Proof): void {
  downloadPrintDocument([proof], proof.paper)
  messageTone.value = 'ok'
  message.value = `已下载《${proof.paper} ${proof.number}》考生校样（仅含该题且按准印考生范围构建）`
}

function issue(): void {
  const latest = listProofs()
  if (!printableProofs(latest, issuePaper.value).length) {
    proofs.value = latest
    messageTone.value = 'error'
    message.value = '当前试卷没有可签发考生校样'
    return
  }
  downloadPrintDocument(latest, issuePaper.value)
  messageTone.value = 'ok'
  message.value = `已下载 ${issuePaper.value} 考生校样：起号属性随列表保留，备注/装饰属性已剥离`
}

function resetSample(): void {
  proofs.value = resetProofs()
  desk.value = resetDesk()
  issuePaper.value = ''
  messageTone.value = 'ok'
  message.value = '已恢复虚构考题与回单样例（A 卷 Q-07 首项标 3、普通列表从 1 开始；回单办理状态一并复位）'
}
</script>

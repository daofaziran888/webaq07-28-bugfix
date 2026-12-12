<template>
  <section class="page print-desk-page">
    <header class="page-head">
      <div>
        <h2>印务回单与补印窗口</h2>
        <p class="page-desc">
          另一个入口：核对同一份虚构题单的编号对应、回执权限、两份起号记录与印次依据，并办理 A 卷回单的补印、领取与补领闭环。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn primary" to="/print-proofs" data-testid="go-preview">回校对预览复核编号</RouterLink>
        <button class="btn" type="button" data-testid="reset-desk" @click="doReset">恢复虚构样例</button>
      </div>
    </header>

    <p class="fiction-note" data-testid="fiction-note">{{ FICTIONAL_DISCLAIMER }}</p>
    <p v-if="notice" :class="['desk-notice', notice.tone]" role="status" data-testid="desk-notice">{{ notice.text }}</p>

    <!-- ① 原题单 -->
    <section class="desk-panel" data-testid="sheet-panel">
      <header class="desk-panel-head"><h3>① 原题单：编号与选项对应关系的唯一权威</h3></header>
      <div class="sheet-grid">
        <article v-for="sheet in state.sheets" :key="sheet.id" class="sheet-card" :data-testid="`sheet-card-${sheet.id}`">
          <h4>{{ sheet.paperName }} · {{ sheet.questionNumber }}</h4>
          <p class="muted">{{ sheet.title }}</p>
          <p class="muted source-line">{{ sheet.source }}</p>
          <table class="mini-table" :data-testid="`sheet-table-${sheet.id}`">
            <thead><tr><th>原题单编号</th><th>选项内容（逐项核对）</th></tr></thead>
            <tbody>
              <tr v-for="option in sheet.options" :key="option.number" :data-testid="`sheet-option-${sheet.id}-${option.number}`">
                <td class="num-cell">第 {{ option.number }} 项</td>
                <td>{{ option.text }}</td>
              </tr>
            </tbody>
          </table>
          <div class="proof-preview small" :data-testid="`sheet-list-${sheet.id}`" v-html="proofHTML(sheetListSource(sheet))" />
        </article>
      </div>
    </section>

    <!-- ② 起号核定 + 选项交接单 -->
    <section class="desk-panel" data-testid="review-panel">
      <header class="desk-panel-head"><h3>② 两位校对员的起号核定与选项交接单（卷内自洽、可辨认依据哪次校对）</h3></header>
      <div class="review-grid">
        <article
          v-for="review in state.reviews"
          :key="review.id"
          class="review-card"
          :class="{ 'review-wrong': review.id === 'CHK-C-001' }"
          :data-testid="`review-card-${review.id}`"
        >
          <div class="card-title-row">
            <h4>{{ review.volume }} 卷 · {{ review.questionNumber }} · 核定起号 {{ review.startNumber }}</h4>
            <span class="badge badge-ok">{{ review.status }}</span>
          </div>
          <dl class="meta-grid">
            <dt>校对记录</dt><dd data-testid="review-id">{{ review.id }}</dd>
            <dt>校对员</dt><dd>{{ review.reviewer }}（{{ review.reviewerRole }}）</dd>
            <dt>核定时间</dt><dd>{{ formatTime(review.reviewedAt) }}</dd>
            <dt>对应回单</dt><dd>{{ review.receiptId }}</dd>
            <dt>当时先核</dt><dd>第 {{ review.checkedItem }} 项</dd>
            <dt>覆盖编号</dt><dd>第 {{ review.itemNumbers.join('、') }} 项</dd>
            <dt>校对依据</dt><dd>{{ review.basis }}</dd>
          </dl>
          <p v-if="review.id === 'CHK-C-001'" class="warn-text" data-testid="c-misalign-warning">
            该记录是起号丢失修复前形成的错误核定（记为 1），与 C 卷原题单第 5、6 项错位，补印会被下方核验拦截。
          </p>
          <h5 class="artifact-title">选项交接单 · 净化后列表（首项编号必须与核定一致）</h5>
          <div class="proof-preview" :data-testid="`option-handover-${review.volume}`" v-html="proofHTML(review.sourceHtml)" />
          <table class="mini-table">
            <thead><tr><th>交接编号</th><th>交接选项文本</th></tr></thead>
            <tbody>
              <tr v-for="number in review.itemNumbers" :key="number">
                <td class="num-cell">第 {{ number }} 项</td>
                <td>{{ optionText(review, number) }}</td>
              </tr>
            </tbody>
          </table>
          <div class="row-actions">
            <button class="btn" type="button" :data-testid="`download-handover-${review.id}`" @click="downloadHandover(review)">
              下载选项交接单 HTML
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- ③ 印次快照与交接 -->
    <section class="desk-panel" data-testid="run-panel">
      <header class="desk-panel-head"><h3>③ 印次快照、先取一份与另一份交接、凭旧印次复核</h3></header>
      <p class="muted">印次签发即冻结整题校样与校对依据。先取得 A 卷印次，再完成 B 卷交接，之后用先前取得的印次复核；另一份改动不会污染已取得的印次。</p>
      <div class="run-grid">
        <article v-for="run in state.runs" :key="run.id" class="run-card" :data-testid="`run-card-${run.id}`">
          <div class="card-title-row">
            <h4>{{ run.id }}｜{{ run.edition }}（{{ run.volume }} 卷）</h4>
            <span class="badge" :class="run.obtained ? 'badge-ok' : 'badge-muted'">{{ run.obtained ? '已取得' : '已签发·未取得' }}</span>
          </div>
          <dl class="meta-grid">
            <dt>题目</dt><dd>{{ run.paperName }} · {{ run.questionNumber }}</dd>
            <dt>冻结依据</dt><dd>{{ run.basis.reviewId }}（{{ run.basis.reviewer }}，起号 {{ run.basis.startNumber }}，第 {{ run.basis.itemNumbers.join('、') }} 项）</dd>
            <dt>签发时间</dt><dd>{{ formatTime(run.issuedAt) }}</dd>
            <dt>取得情况</dt><dd>{{ run.obtained ? `${run.obtained.by} 于 ${formatTime(run.obtained.at)} 取得` : '尚未登记取得' }}</dd>
          </dl>
          <div class="proof-preview small" :data-testid="`run-proof-preview-${run.id}`" v-html="proofHTML(run.sourceHtml)" />
          <div class="row-actions">
            <button class="btn" type="button" :data-testid="`obtain-${run.id}`" :disabled="!!run.obtained" @click="doObtain(run)">
              {{ run.obtained ? `已由 ${run.obtained.by} 取得` : '先取得这份印次' }}
            </button>
            <button class="btn primary" type="button" :data-testid="`verify-${run.id}`" @click="doVerify(run)">复核整题编号与当时依据</button>
            <RouterLink class="btn" :to="`/proof-artifact/run/${run.id}`" data-testid="open-run-artifact">打开印次校样</RouterLink>
          </div>
          <div
            v-if="run.verification"
            class="verify-box"
            :class="run.verification.ok ? 'pass' : 'fail'"
            :data-testid="`verify-result-${run.id}`"
          >
            <strong>{{ run.verification.ok ? '✔ 复核通过：卷内自洽，依据可辨认' : '✘ 复核异常' }}</strong>
            <ul>
              <li v-for="check in run.verification.checks" :key="check.code" :class="check.passed ? 'check-pass' : 'check-fail'">
                {{ check.passed ? '✓' : '✗' }} {{ check.label }}：{{ check.detail }}
              </li>
            </ul>
            <p>{{ run.verification.summary }}</p>
          </div>
        </article>
      </div>

      <h4 class="subhead">审校/回单交接</h4>
      <div class="table-scroll">
        <table class="data-table" data-testid="handover-table">
          <thead><tr><th>交接单</th><th>卷/题</th><th>依据校对</th><th>交出 → 接手</th><th>状态</th><th>办理</th></tr></thead>
          <tbody>
            <tr v-for="handover in state.handovers" :key="handover.id" :data-testid="`handover-row-${handover.id}`">
              <td>{{ handover.id }}<br><span class="muted">{{ handover.title }}</span></td>
              <td>{{ handover.volume }} 卷 · {{ handover.questionNumber }}</td>
              <td>{{ handover.reviewId }}</td>
              <td>{{ handover.fromParty }} → {{ handover.toParty }}</td>
              <td><span class="badge" :class="handover.status === '已完成' ? 'badge-ok' : 'badge-warn'">{{ handover.status }}</span><br v-if="handover.completedAt"><span v-if="handover.completedAt" class="muted">{{ formatTime(handover.completedAt) }}</span></td>
              <td>
                <button
                  class="btn"
                  type="button"
                  :data-testid="`complete-${handover.id}`"
                  :disabled="handover.status === '已完成'"
                  @click="doCompleteHandover(handover)"
                >{{ handover.status === '已完成' ? '交接已完成' : '完成另一份的交接' }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ④ 回单窗口 -->
    <section class="desk-panel" data-testid="receipt-panel">
      <header class="desk-panel-head"><h3>④ 同一份题单的回执权限、补印核验与领取窗口</h3></header>
      <p class="muted">
        老师在预览页复核编号后，在此核对同一份题单与回执权限。序号与原题单错位不能补印；编号正确但两份起号记录对不上同一印次，也不能补印。
      </p>

      <article
        v-for="receipt in state.receipts"
        :key="receipt.id"
        :id="`receipt-card-${receipt.id}`"
        class="receipt-card"
        :class="{ highlight: highlightReceipt === receipt.id }"
        :data-testid="`receipt-card-${receipt.id}`"
      >
        <div class="card-title-row receipt-title">
          <h4>回单 {{ receipt.id }}（{{ receipt.volume }} 卷 · {{ receipt.questionNumber }}）</h4>
          <span class="badge" :class="receipt.scenario === 'NEG-MISALIGN' ? 'badge-fail' : receipt.scenario === 'SEPARATE' ? 'badge-warn' : 'badge-ok'">
            {{ scenarioLabel(receipt.scenario) }}
          </span>
        </div>

        <div class="receipt-grid">
          <div class="receipt-left">
            <dl class="meta-grid">
              <dt>试卷</dt><dd>{{ receipt.paperName }}</dd>
              <dt>原题单</dt><dd>{{ receipt.sheetId }}</dd>
              <dt>本单依据</dt><dd data-testid="receipt-review">{{ receipt.reviewId }}</dd>
              <dt>开具 / 窗口</dt><dd>{{ formatTime(receipt.issuedAt) }} · {{ receipt.issuer }}</dd>
              <dt>当前持单</dt><dd>{{ receipt.holder }}（{{ receipt.holderRole }}）</dd>
              <dt>关联印次</dt><dd>{{ receipt.linkedRunId ?? '—' }}</dd>
              <dt v-if="receipt.sourceReceiptId">另办来源</dt><dd v-if="receipt.sourceReceiptId">{{ receipt.sourceReceiptId }} · 第 {{ receipt.separateItem }} 项</dd>
            </dl>

            <h5 class="artifact-title">回执权限（按角色）</h5>
            <table class="mini-table permission-table" :data-testid="`permission-table-${receipt.id}`">
              <thead><tr><th>角色</th><th>可办动作与限制</th></tr></thead>
              <tbody>
                <tr v-for="permission in receipt.permissions" :key="permission.role">
                  <td class="perm-role">{{ permission.role }}<br><span class="muted">{{ permission.description }}</span></td>
                  <td>
                    <ul class="perm-list">
                      <li v-for="action in permission.actions" :key="action.key" :class="action.allowed ? 'perm-allowed' : 'perm-denied'">
                        {{ action.allowed ? '✔ 有权' : '✘ 无权' }}：{{ action.label }}<span v-if="!action.allowed && action.reason" class="perm-reason">（{{ action.reason }}）</span>
                      </li>
                    </ul>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="receipt-right">
            <div class="gate-bar">
              <label class="run-select-label">对账印次
                <select v-model="selectedRun[receipt.id]" :data-testid="`run-select-${receipt.id}`">
                  <option value="">默认关联印次（{{ receipt.linkedRunId ?? '无' }}）</option>
                  <option v-for="run in state.runs" :key="run.id" :value="run.id">
                    {{ run.id }}（{{ run.volume }}卷·起号{{ run.basis.startNumber }}·依据{{ run.basis.reviewId }}）
                  </option>
                </select>
              </label>
              <button class="btn" type="button" :data-testid="`check-reprint-${receipt.id}`" @click="doCheckReprint(receipt)">核验补印资格</button>
            </div>
            <div
              v-if="verdicts[receipt.id]"
              class="verdict-box"
              :class="verdicts[receipt.id]?.ok ? 'pass' : 'fail'"
              :data-testid="`reprint-verdict-${receipt.id}`"
            >
              <strong>{{ verdicts[receipt.id]?.ok ? '✔ 核验通过：可以补印/办理' : '✘ 核验未通过：不能补印' }}</strong>
              <ul>
                <li v-for="check in verdicts[receipt.id]?.checks ?? []" :key="check.code" :class="check.passed ? 'check-pass' : 'check-fail'">
                  {{ check.passed ? '✓' : '✗' }} {{ check.title }}：{{ check.detail }}
                </li>
              </ul>
              <p>{{ verdicts[receipt.id]?.summary }}</p>
            </div>

            <h5 class="artifact-title">回单交付行（待领 / 已领 / 已取消 / 待发件）</h5>
            <ul class="line-list">
              <li v-for="line in receipt.lines" :key="line.id" class="line-item" :data-testid="`line-${line.id}`" :data-status="line.status">
                <div class="line-head">
                  <strong>{{ line.kind }}</strong>｜{{ line.title }}
                  <span class="badge" :class="lineStatusClass(line.status)">{{ line.status }}</span>
                  <span class="muted">（{{ line.origin }}；范围第 {{ line.itemNumbers.join('、') }} 项）</span>
                </div>
                <p v-if="line.statusNote" class="muted line-note">{{ line.statusNote }}</p>
                <p v-if="line.cancelReason" class="cancel-reason">已取消：{{ line.cancelReason }}<span v-if="line.canceledAt">（{{ formatTime(line.canceledAt) }}）</span></p>
                <div class="proof-preview small" :data-testid="`line-preview-${line.id}`" v-html="proofHTML(line.sourceHtml)" />
              </li>
              <li v-if="!receipt.lines.length" class="muted">本回单暂无排定交付行，编号依据以核定记录与印次校样为准。</li>
            </ul>

            <!-- A 卷第一次补印的两条合法路径 -->
            <div v-if="receipt.scenario === 'A-FIRST-PRINT'" class="arrange-box" data-testid="arrange-box-A">
              <h5>印务第一次凭 A 卷回单补印：交出任何材料前二选一</h5>
              <p class="muted">
                此刻整题替换核准 APV-A-WHOLE-01 已核准生效；按原回单排的第 3 项单项勘误已到领取窗口且无人领取。
                不允许同一次领取交单项勘误又按整题核销，也不允许留下第二份同笔待领。
              </p>
              <div class="row-actions">
                <button
                  class="btn primary"
                  type="button"
                  data-testid="arrange-single-RC-A-2026-07"
                  :disabled="!arrangeAvailability(receipt).allowed"
                  @click="doArrange(receipt, 'single')"
                >路径甲：保留原单项领取（整题替换以后发件）</button>
                <button
                  class="btn primary"
                  type="button"
                  data-testid="arrange-whole-RC-A-2026-07"
                  :disabled="!arrangeAvailability(receipt).allowed"
                  @click="doArrange(receipt, 'whole')"
                >路径乙：改为整题领取并取消原单项待领</button>
              </div>
              <p v-if="!arrangeAvailability(receipt).allowed" class="muted">当前不可再办理：{{ arrangeAvailability(receipt).reason }}</p>
            </div>

            <!-- 任意回单已办理、待接班人签收 -->
            <div v-if="receipt.arrangement && receipt.arrangement.status === '待领取'" class="pickup-box" :data-testid="`pickup-box-${receipt.id}`">
              <h5>本次领取已办理，等待接班人实际领取</h5>
              <p class="muted">
                方式：{{ receipt.arrangement.mode === 'single' ? '单项勘误' : '整题替换' }}；
                核销范围：第 {{ receipt.arrangement.itemNumbers.join('、') }} 项；
                办理人 {{ receipt.arrangement.arrangedBy }}；
                材料：{{ receipt.arrangement.materials.map((material) => material.title).join('；') }}。
              </p>
              <button class="btn primary" type="button" :data-testid="`confirm-pickup-${receipt.id}`" @click="doConfirm(receipt)">
                接班人程实持同一回单实际领取，核对材料与核销范围
              </button>
            </div>

            <!-- 已完成领取记录 + 实际校样入口 -->
            <div v-for="pickup in receipt.pickups" :key="pickup.id" class="pickup-done" :data-testid="`pickup-done-${pickup.id}`">
              <h5>✔ 已实际领取：{{ pickup.id }}</h5>
              <p>领取人：{{ pickup.receivedBy }}；时间：{{ formatTime(pickup.receivedAt) }}</p>
              <p>收到材料：{{ pickup.materials.map((material) => `《${material.title}》`).join('、') }}</p>
              <p class="writeoff-line"><strong>{{ pickup.writeOffLabel }}</strong></p>
              <RouterLink class="btn" :to="`/proof-artifact/pickup/${pickup.id}`" :data-testid="`open-pickup-artifact-${pickup.id}`">打开实际领到的校样</RouterLink>
            </div>

            <!-- 领完后的补领尝试 -->
            <div v-if="latestPickup(receipt)" class="claim-box" data-testid="claim-box">
              <h5>领完后，接班人再持原回单尝试补领</h5>
              <div class="row-actions">
                <button class="btn" type="button" :data-testid="`claim-item4-${receipt.id}`" @click="doClaim(receipt, 4)">尝试补领 A 卷第 4 项</button>
                <button class="btn ghost" type="button" :data-testid="`claim-item3-${receipt.id}`" @click="doClaim(receipt, 3)">尝试补领第 3 项</button>
                <button
                  v-if="latestPickup(receipt)?.mode === 'single'"
                  class="btn"
                  type="button"
                  :data-testid="`create-separate-${receipt.id}-4`"
                  @click="doCreateSeparate(receipt, 4)"
                >第 4 项被拒后：另办新回单</button>
                <RouterLink
                  v-if="latestPickup(receipt)?.mode === 'whole'"
                  class="btn primary"
                  :to="`/proof-artifact/pickup/${latestPickup(receipt)!.id}`"
                  data-testid="open-whole-after-claim"
                >打开已签发整题稿（第 4 项随稿补领）</RouterLink>
              </div>
              <ul class="claim-list">
                <li
                  v-for="claim in receipt.claims"
                  :key="claim.id"
                  class="claim-item"
                  :class="`claim-${claim.outcome}`"
                  :data-testid="`claim-result-${receipt.id}-item-${claim.targetItem}-${claim.id}`"
                >
                  <strong>第 {{ claim.targetItem }} 项补领 → {{ claimOutcomeLabel(claim.outcome) }}</strong>
                  <span>{{ claim.message }}</span>
                  <span v-if="claim.linkedReceiptId" class="claim-link">
                    ；另办回单：<RouterLink :to="`/print-desk?receipt=${claim.linkedReceiptId}`" :data-testid="`linked-receipt-${claim.linkedReceiptId}`">{{ claim.linkedReceiptId }}</RouterLink>
                  </span>
                </li>
              </ul>
            </div>

            <!-- 依据回查 -->
            <div class="trace-box">
              <button class="btn ghost" type="button" :data-testid="`trace-${receipt.id}`" @click="toggleTrace(receipt.id)">回查本回单当时审定依据</button>
              <p v-if="traces[receipt.id]" class="trace-text" :data-testid="`trace-text-${receipt.id}`">{{ traces[receipt.id]?.conclusion }}</p>
            </div>
          </div>
        </div>
      </article>
    </section>

    <!-- ⑤ 流水 -->
    <section class="desk-panel" data-testid="event-panel">
      <header class="desk-panel-head"><h3>⑤ 办理流水（哪次校对、哪次办理，全程可辨认）</h3></header>
      <ol class="event-timeline" data-testid="event-log">
        <li v-for="event in [...state.events].reverse()" :key="event.id" :data-category="event.category">
          <time>{{ formatTime(event.at) }}</time>
          <span class="event-cat">{{ event.category }}</span>
          <span class="event-actor">{{ event.actor }}</span>
          <span class="event-text">{{ event.text }}</span>
        </li>
      </ol>
    </section>
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { proofHTML } from '@/proof/content'
import { buildArtifactDocument, downloadTextFile } from '@/proof/printing'
import { FICTIONAL_DISCLAIMER } from '@/proof/scenario-content'
import { resetProofs } from '@/proof/records'
import { loadDesk, resetDesk, saveDesk } from '@/proof/desk-store'
import {
  arrangeAvailability,
  arrangePickup,
  claimItem,
  completeHandover,
  confirmPickup,
  createSeparateTicket,
  evaluateReprint,
  latestPickup,
  obtainRun,
  traceBasis,
  verifyRun,
  type BasisTrace,
} from '@/proof/desk-model'
import type {
  ActionResult,
  ClaimAttempt,
  DeskState,
  HandoverRecord,
  OriginalSheet,
  PrintRun,
  Receipt,
  ReprintVerdict,
  ReviewRecord,
} from '@/proof/desk-types'

const route = useRoute()
const state = ref<DeskState>(loadDesk())
const notice = ref<{ tone: 'ok' | 'error'; text: string } | null>(null)
const verdicts = reactive<Record<string, ReprintVerdict | null>>({})
const selectedRun = reactive<Record<string, string>>({})
const traces = reactive<Record<string, BasisTrace | null>>({})
const highlightReceipt = ref('')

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

function sheetListSource(sheet: OriginalSheet): string {
  return `<ol start="${sheet.startNumber}">${sheet.options
    .map((option) => `<li>${option.text}</li>`)
    .join('')}</ol>`
}

function optionText(review: DeskState['reviews'][number], number: number): string {
  const sheet = state.value.sheets.find((item) => item.id === review.sheetId)
  return sheet?.options.find((option) => option.number === number)?.text ?? '—'
}

function downloadHandover(review: ReviewRecord): void {
  const html = buildArtifactDocument(
    `选项交接单 ${review.volume}卷 ${review.questionNumber} · ${review.id}`,
    [
      { label: '校对记录', value: review.id },
      { label: '校对员', value: `${review.reviewer}（${review.reviewerRole}）` },
      { label: '核定时间', value: formatTime(review.reviewedAt) },
      { label: '对应回单', value: review.receiptId },
      { label: '原题单', value: review.sheetId },
      { label: '获准起号/编号', value: `首项标 ${review.startNumber}；第 ${review.itemNumbers.join('、')} 项` },
      { label: '校对依据', value: review.basis },
    ],
    [{ heading: `${review.volume} 卷 ${review.questionNumber} 选项列表（净化渲染，仅保留序号属性）`, sourceHtml: review.sourceHtml }],
    `本选项交接单依据校对记录 ${review.id} 出具；备注属性与外观装饰不进入最终 DOM，只有获准的起始编号（ol[start]）保留。`,
  )
  downloadTextFile(`option-handover-${review.id}.html`, html)
  notice.value = { tone: 'ok', text: `已下载 ${review.id} 选项交接单：该卷首项标 ${review.startNumber}，依据可回查。` }
}

function scenarioLabel(scenario: Receipt['scenario']): string {
  switch (scenario) {
    case 'A-FIRST-PRINT':
      return 'A 卷首次补印·二选一'
    case 'B-CONFIRM':
      return 'B 卷第 1 项确认'
    case 'NEG-MISALIGN':
      return '错位拦截样例'
    case 'SEPARATE':
      return '另办独立回单'
  }
}

function lineStatusClass(status: string): string {
  if (status === '已领取') return 'badge-ok'
  if (status === '已取消') return 'badge-fail'
  if (status === '待发件') return 'badge-warn'
  return 'badge-muted'
}

function claimOutcomeLabel(outcome: ClaimAttempt['outcome']): string {
  if (outcome === 'covered-by-whole') return '随已签发整题补领'
  if (outcome === 'already-covered-single') return '已在单项核销范围'
  return '拒绝·第 4 项须另办'
}

function commit(result: ActionResult<DeskState>): boolean {
  if (result.ok && result.state) {
    state.value = result.state
    saveDesk(result.state)
  }
  notice.value = { tone: result.ok ? 'ok' : 'error', text: result.message }
  return result.ok
}

function doObtain(run: PrintRun): void {
  commit(obtainRun(state.value, run.id))
}

function doVerify(run: PrintRun): void {
  commit(verifyRun(state.value, run.id))
}

function doCompleteHandover(handover: HandoverRecord): void {
  commit(completeHandover(state.value, handover.id))
}

function doCheckReprint(receipt: Receipt): void {
  const verdict = evaluateReprint(state.value, receipt.id, selectedRun[receipt.id] || undefined)
  verdicts[receipt.id] = verdict
  notice.value = { tone: verdict.ok ? 'ok' : 'error', text: verdict.summary }
}

function doArrange(receipt: Receipt, mode: 'single' | 'whole'): void {
  commit(arrangePickup(state.value, receipt.id, mode))
}

function doConfirm(receipt: Receipt): void {
  commit(confirmPickup(state.value, receipt.id))
}

function doClaim(receipt: Receipt, item: number): void {
  commit(claimItem(state.value, receipt.id, item))
}

function doCreateSeparate(receipt: Receipt, item: number): void {
  const result = createSeparateTicket(state.value, receipt.id, item)
  commit(result)
  if (result.ok && result.data?.receiptId) {
    highlightReceipt.value = result.data.receiptId
    nextTick(() => {
      document.getElementById(`receipt-card-${result.data!.receiptId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
}

function toggleTrace(receiptId: string): void {
  if (traces[receiptId]) {
    delete traces[receiptId]
    return
  }
  traces[receiptId] = traceBasis(state.value, receiptId)
}

function doReset(): void {
  state.value = resetDesk()
  resetProofs()
  for (const key of Object.keys(verdicts)) delete verdicts[key]
  for (const key of Object.keys(traces)) delete traces[key]
  for (const key of Object.keys(selectedRun)) delete selectedRun[key]
  highlightReceipt.value = ''
  notice.value = { tone: 'ok', text: '已恢复虚构样例初始状态：A 卷单项待领、整题已核准生效，两条办理路径可重新演示。' }
}

onMounted(() => {
  const receiptQuery = route.query.receipt
  if (typeof receiptQuery === 'string') {
    highlightReceipt.value = receiptQuery
    nextTick(() => {
      document.getElementById(`receipt-card-${receiptQuery}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    const receipt = state.value.receipts.find((item) => item.id === receiptQuery)
    if (receipt) doCheckReprint(receipt)
  }
})
</script>

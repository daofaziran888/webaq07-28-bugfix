import { describe, expect, it } from 'vitest'
import { createSeedState } from '@/proof/desk-seed'
import {
  arrangeAvailability,
  arrangePickup,
  claimItem,
  completeHandover,
  confirmPickup,
  createSeparateTicket,
  evaluateReprint,
  obtainRun,
  traceBasis,
  verifyRun,
} from '@/proof/desk-model'
import {
  RECEIPT_A,
  RECEIPT_B,
  RECEIPT_C,
  REVIEW_A,
  REVIEW_B,
  RUN_A,
  RUN_B,
} from '@/proof/scenario-content'
import type { DeskState } from '@/proof/desk-types'

const NOW = '2026-12-12T09:05:00+08:00'

function seed(): DeskState {
  return createSeedState()
}

describe('虚构样例播种', () => {
  it('A/B/C 原题单编号与两份起号记录正确就位', () => {
    const state = seed()
    const sheetA = state.sheets.find((s) => s.id === 'YT-Q07-A')!
    const sheetB = state.sheets.find((s) => s.id === 'YT-Q07-B')!
    const sheetC = state.sheets.find((s) => s.id === 'YT-Q11-C')!
    expect(sheetA.options.map((o) => o.number)).toEqual([3, 4])
    expect(sheetB.options.map((o) => o.number)).toEqual([1, 2])
    expect(sheetC.options.map((o) => o.number)).toEqual([5, 6])

    const reviewA = state.reviews.find((r) => r.id === REVIEW_A)!
    const reviewB = state.reviews.find((r) => r.id === REVIEW_B)!
    expect(reviewA.startNumber).toBe(3)
    expect(reviewA.checkedItem).toBe(3)
    expect(reviewB.startNumber).toBe(1)
    expect(reviewB.checkedItem).toBe(1)

    const receiptA = state.receipts.find((r) => r.id === RECEIPT_A)!
    expect(receiptA.lines).toHaveLength(1)
    expect(receiptA.lines[0].id).toBe('LINE-A-ITEM3')
    expect(receiptA.lines[0].status).toBe('待领取')
    expect(receiptA.arrangement).toBeNull()
    expect(receiptA.pickups).toHaveLength(0)
    const whole = state.approvals.find((a) => a.id === 'APV-A-WHOLE-01')!
    expect(whole.status).toBe('已生效')
    expect(whole.itemNumbers).toEqual([3, 4])

    const runA = state.runs.find((r) => r.id === RUN_A)!
    expect(runA.basis.reviewId).toBe(REVIEW_A)
    expect(runA.basis.startNumber).toBe(3)
    expect(runA.obtained).toBeNull()
    expect(state.handovers.find((h) => h.id === 'HOV-B-Q07')!.status).toBe('待交接')
  })
})

describe('补印资格两道闸门', () => {
  it('A 回单 + A 印次：对齐且同源，核验通过', () => {
    const verdict = evaluateReprint(seed(), RECEIPT_A)
    expect(verdict.ok).toBe(true)
    expect(verdict.checks.map((c) => c.code)).toContain('ALIGNMENT')
    expect(verdict.checks.find((c) => c.code === 'RUN_RECONCILIATION')!.passed).toBe(true)
  })

  it('C 卷错位记录（起号1 vs 题单5、6）：不能补印', () => {
    const verdict = evaluateReprint(seed(), RECEIPT_C)
    expect(verdict.ok).toBe(false)
    const alignment = verdict.checks.find((c) => c.code === 'ALIGNMENT')!
    expect(alignment.passed).toBe(false)
    expect(alignment.detail).toContain('错位')
    expect(verdict.summary).toContain('不能补印')
  })

  it('A 编号正确但选了 B 印次（两份起号记录对不上同一印次）：不能补印', () => {
    const verdict = evaluateReprint(seed(), RECEIPT_A, RUN_B)
    expect(verdict.ok).toBe(false)
    const reconciliation = verdict.checks.find((c) => c.code === 'RUN_RECONCILIATION')!
    expect(reconciliation.passed).toBe(false)
    expect(reconciliation.detail).toContain('对不上同一印次')
    expect(reconciliation.detail).toContain(REVIEW_A)
    expect(reconciliation.detail).toContain(REVIEW_B)
  })

  it('B 回单与 B 印次同源：核验通过', () => {
    expect(evaluateReprint(seed(), RECEIPT_B).ok).toBe(true)
  })
})

describe('先取一份印次 → 完成另一份交接 → 凭旧印次复核', () => {
  it('取得 A 印次后完成 B 交接，A 印次复核仍为起号 3 且依据 CHK-A-001', () => {
    let state = seed()
    const obtain = obtainRun(state, RUN_A, '沈砚（老师）', NOW)
    expect(obtain.ok).toBe(true)
    state = obtain.state!
    expect(state.runs.find((r) => r.id === RUN_A)!.obtained?.by).toBe('沈砚（老师）')
    // 重复取得被拒
    expect(obtainRun(state, RUN_A, '沈砚（老师）', NOW).ok).toBe(false)

    const handover = completeHandover(state, 'HOV-B-Q07', '程实（接班人）', NOW)
    expect(handover.ok).toBe(true)
    state = handover.state!
    expect(state.handovers.find((h) => h.id === 'HOV-B-Q07')!.status).toBe('已完成')
    expect(state.receipts.find((r) => r.id === RECEIPT_B)!.holder).toContain('程实')

    const verifyA = verifyRun(state, RUN_A, '沈砚（老师）', NOW)
    expect(verifyA.ok).toBe(true)
    state = verifyA.state!
    const runA = state.runs.find((r) => r.id === RUN_A)!
    expect(runA.verification?.ok).toBe(true)
    expect(runA.verification?.summary).toContain(REVIEW_A)
    expect(runA.verification?.summary).toContain('3')
    const pollutionCheck = runA.verification!.checks.find((c) => c.code === 'NO_CROSS_VOLUME_POLLUTION')!
    expect(pollutionCheck.passed).toBe(true)
    // 冻结源文仍是 start=3；B 的 start=1 没有进入 A 印次
    expect(runA.sourceHtml).toContain('start="3"')
    expect(runA.sourceHtml).not.toContain('start="1"')

    const verifyB = verifyRun(state, RUN_B, '程实（接班人）', NOW)
    expect(verifyB.ok).toBe(true)
    expect(verifyB.state!.runs.find((r) => r.id === RUN_B)!.verification?.summary).toContain(REVIEW_B)
  })
})

describe('路径甲：保留原单项领取 → 接班人领取第3项 → 补领第4项被拒、须另办', () => {
  it('完整闭环且不产生第二份同笔待领', () => {
    const initial = seed()
    const arranged = arrangePickup(initial, RECEIPT_A, 'single', '祁印（印务窗口）', NOW)
    expect(arranged.ok).toBe(true)
    // 动作不污染入参
    expect(initial.receipts.find((r) => r.id === RECEIPT_A)!.arrangement).toBeNull()

    let state = arranged.state!
    const receipt = () => state.receipts.find((r) => r.id === RECEIPT_A)!
    expect(receipt().arrangement?.mode).toBe('single')
    expect(receipt().arrangement?.itemNumbers).toEqual([3])
    const pendingLines = receipt().lines.filter((l) => l.status === '待领取')
    expect(pendingLines).toHaveLength(1)
    expect(pendingLines[0].id).toBe('LINE-A-ITEM3')
    expect(receipt().lines.some((l) => l.status === '待发件' && l.origin === '整题核准留发')).toBe(true)

    // 同笔重复办理被拒
    expect(arrangePickup(state, RECEIPT_A, 'whole', '祁印（印务窗口）', NOW).ok).toBe(false)

    const confirmed = confirmPickup(state, RECEIPT_A, '程实（接班人）', NOW)
    expect(confirmed.ok).toBe(true)
    state = confirmed.state!
    const pickupId = confirmed.data!.pickupId
    const pickup = receipt().pickups[0]
    expect(pickup.id).toBe(pickupId)
    expect(pickup.mode).toBe('single')
    expect(pickup.itemNumbers).toEqual([3])
    expect(pickup.materials).toHaveLength(1)
    expect(pickup.materials[0].kind).toBe('单项勘误')
    expect(pickup.materials[0].sourceHtml).toContain('start="3"')
    expect(pickup.materials[0].sourceHtml).not.toContain('start="4"')
    expect(receipt().arrangement?.status).toBe('已领取')
    expect(receipt().lines.find((l) => l.id === 'LINE-A-ITEM3')!.status).toBe('已领取')
    expect(confirmPickup(state, RECEIPT_A).ok).toBe(false)

    // 持原回单补领第 4 项：只能补第 3 项，第 4 项须另办
    const claim4 = claimItem(state, RECEIPT_A, 4, '程实（接班人）', NOW)
    expect(claim4.ok).toBe(true)
    expect(claim4.data!.outcome).toBe('refused-separate-needed')
    state = claim4.state!
    const claim = receipt().claims[receipt().claims.length - 1]
    expect(claim.outcome).toBe('refused-separate-needed')
    expect(claim.message).toContain('只能补领第 3 项')
    expect(claim.message).toContain('第 4 项须另办')
    // 补领动作没有新增领取/交付行/核销
    expect(receipt().pickups).toHaveLength(1)

    const claim3 = claimItem(state, RECEIPT_A, 3, '程实（接班人）', NOW)
    expect(claim3.data!.outcome).toBe('already-covered-single')
    state = claim3.state!

    // 为第 4 项另开独立回单
    const separate = createSeparateTicket(state, RECEIPT_A, 4, '祁印（印务窗口）', NOW)
    expect(separate.ok).toBe(true)
    state = separate.state!
    const newId = separate.data!.receiptId
    const separateReceipt = state.receipts.find((r) => r.id === newId)!
    expect(separateReceipt.scenario).toBe('SEPARATE')
    expect(separateReceipt.sourceReceiptId).toBe(RECEIPT_A)
    expect(separateReceipt.arrangement?.itemNumbers).toEqual([4])
    expect(separateReceipt.lines.filter((l) => l.status === '待领取')).toHaveLength(1)
    expect(receipt().claims.find((c) => c.targetItem === 4 && c.outcome === 'refused-separate-needed')!.linkedReceiptId).toBe(newId)

    // 新回单可独立领取；原回单仍只有原笔核销
    const sepConfirm = confirmPickup(state, newId, '程实（接班人）', NOW)
    expect(sepConfirm.ok).toBe(true)
    state = sepConfirm.state!
    expect(state.receipts.find((r) => r.id === newId)!.pickups[0].itemNumbers).toEqual([4])
    expect(receipt().pickups).toHaveLength(1)
    expect(arrangeAvailability(receipt()).allowed).toBe(false)

    // 依据回查：A 当时审定第 3 项，B 的确认不改变这张回单
    const trace = traceBasis(state, RECEIPT_A)!
    expect(trace.primary?.id).toBe(REVIEW_A)
    expect(trace.conclusion).toContain('第 3 项')
    expect(trace.conclusion).toContain(REVIEW_B)
    expect(trace.sameQuestionOtherVolumes.map((r) => r.id)).toEqual([REVIEW_B])
  })
})

describe('路径乙：改为整题领取 → 接班人领取整题 → 第4项随整题补领', () => {
  it('取消原单项待领、整题一次核销，第4项不另发不重复核销', () => {
    let state = seed()
    const arranged = arrangePickup(state, RECEIPT_A, 'whole', '祁印（印务窗口）', NOW)
    expect(arranged.ok).toBe(true)
    state = arranged.state!
    const receipt = () => state.receipts.find((r) => r.id === RECEIPT_A)!

    expect(receipt().arrangement?.mode).toBe('whole')
    expect(receipt().arrangement?.itemNumbers).toEqual([3, 4])
    const originalLine = receipt().lines.find((l) => l.id === 'LINE-A-ITEM3')!
    expect(originalLine.status).toBe('已取消')
    expect(originalLine.cancelReason).toContain('APV-A-WHOLE-01')
    const pending = receipt().lines.filter((l) => l.status === '待领取')
    expect(pending).toHaveLength(1)
    expect(pending[0].origin).toBe('整题核准转换')
    expect(pending[0].itemNumbers).toEqual([3, 4])
    // 没有同时保留单项待领，也没有第二份同笔
    expect(receipt().lines.filter((l) => l.status === '待领取' && l.kind === '单项勘误')).toHaveLength(0)

    const confirmed = confirmPickup(state, RECEIPT_A, '程实（接班人）', NOW)
    expect(confirmed.ok).toBe(true)
    state = confirmed.state!
    const pickup = receipt().pickups[0]
    expect(pickup.mode).toBe('whole')
    expect(pickup.itemNumbers).toEqual([3, 4])
    expect(pickup.materials[0].kind).toBe('整题替换')
    const html = pickup.materials[0].sourceHtml
    expect(html).toContain('start="3"')
    expect(html).toMatch(/<li[^>]*>光合作用/)
    expect(html).toMatch(/<li[^>]*>细胞呼吸/)
    expect(receipt().lines.find((l) => l.id === pending[0].id)!.status).toBe('已领取')

    const claim4 = claimItem(state, RECEIPT_A, 4, '程实（接班人）', NOW)
    expect(claim4.data!.outcome).toBe('covered-by-whole')
    state = claim4.state!
    expect(receipt().claims.at(-1)!.message).toContain('随已签发的整题替换稿')
    // 补领不新增领取记录、不新增交付行、不二次核销
    expect(receipt().pickups).toHaveLength(1)
    expect(receipt().lines.filter((l) => l.status === '已领取')).toHaveLength(1)

    const claim3 = claimItem(state, RECEIPT_A, 3, '程实（接班人）', NOW)
    expect(claim3.data!.outcome).toBe('covered-by-whole')
    state = claim3.state!

    // 已在整题范围内，不能再开第4项另办单
    expect(createSeparateTicket(state, RECEIPT_A, 4).ok).toBe(false)

    const trace = traceBasis(state, RECEIPT_A)!
    expect(trace.conclusion).toContain(REVIEW_A)
    expect(trace.conclusion).toContain('起号 3')
    expect(trace.conclusion).toContain(REVIEW_B)
  })
})

describe('非法顺序与状态保护', () => {
  it('未办理不能领取、未领取不能补领', () => {
    const state = seed()
    expect(confirmPickup(state, RECEIPT_A).ok).toBe(false)
    expect(claimItem(state, RECEIPT_A, 4).ok).toBe(false)
  })

  it('C 回单没有有效整题核准，不能改整题', () => {
    const result = arrangePickup(seed(), RECEIPT_C, 'whole')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('整题核准')
  })

  it('两条路径的可用性判断与状态一致', () => {
    const receipt = seed().receipts.find((r) => r.id === RECEIPT_A)!
    expect(arrangeAvailability(receipt).allowed).toBe(true)
    const arranged = arrangePickup(seed(), RECEIPT_A, 'single').state!
    expect(arrangeAvailability(arranged.receipts.find((r) => r.id === RECEIPT_A)!)).toEqual({
      allowed: false,
      reason: expect.stringContaining('已办理'),
    })
  })
})

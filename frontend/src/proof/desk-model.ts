import { createSeedState } from './desk-seed'
import type {
  ActionResult,
  Arrangement,
  ClaimAttempt,
  DeskState,
  GateCheck,
  OriginalSheet,
  PickupRecord,
  Receipt,
  ReprintVerdict,
  ReviewRecord,
  RunVerification,
  RunVerificationCheck,
} from './desk-types'

/** 深拷贝：所有动作在草稿上完成，成功后整体落盘。 */
export function cloneState(state: DeskState): DeskState {
  return JSON.parse(JSON.stringify(state)) as DeskState
}

export function freshSeedState(): DeskState {
  return createSeedState()
}

function nextId(draft: DeskState, prefix: string): string {
  draft.seq += 1
  return `${prefix}-${draft.seq}`
}

function addEvent(draft: DeskState, actor: string, category: DeskEventCategory, text: string): void {
  draft.events.push({ id: nextId(draft, 'EVT'), at: new Date().toISOString(), actor, category, text })
}

type DeskEventCategory = DeskState['events'][number]['category']

function sortedNumbers(values: number[]): number[] {
  return [...values].sort((a, b) => a - b)
}

function sameNumbers(a: number[], b: number[]): boolean {
  const x = sortedNumbers(a)
  const y = sortedNumbers(b)
  return x.length === y.length && x.every((value, index) => value === y[index])
}

export function findReceipt(state: DeskState, receiptId: string): Receipt | undefined {
  return state.receipts.find((receipt) => receipt.id === receiptId)
}

export function findSheet(state: DeskState, sheetId: string): OriginalSheet | undefined {
  return state.sheets.find((sheet) => sheet.id === sheetId)
}

export function findReview(state: DeskState, reviewId: string): ReviewRecord | undefined {
  return state.reviews.find((review) => review.id === reviewId)
}

export function latestPickup(receipt: Receipt): PickupRecord | undefined {
  return receipt.pickups[receipt.pickups.length - 1]
}

/**
 * 补印资格两道硬门槛：
 * 1) 起号记录的编号必须与原题单逐项对齐（错位即拦截）；
 * 2) 回单依据的起号记录必须与所选印次冻结的依据同源同卷（对不上同一印次即拦截）。
 */
export function evaluateReprint(state: DeskState, receiptId: string, runId?: string): ReprintVerdict {
  const receipt = findReceipt(state, receiptId)
  if (!receipt) {
    return { ok: false, checks: [], summary: `找不到回单 ${receiptId}，不能补印。` }
  }
  const sheet = findSheet(state, receipt.sheetId)
  const review = findReview(state, receipt.reviewId)
  const checks: GateCheck[] = []

  if (!sheet || !review) {
    checks.push({
      code: 'ALIGNMENT',
      passed: false,
      title: '原题单与起号记录',
      detail: `回单 ${receipt.id} 缺少原题单或校对核定记录，无法核对编号。`,
    })
  } else {
    const sheetNumbers = sheet.options.map((option) => option.number)
    const aligned =
      review.startNumber === sheet.startNumber && sameNumbers(review.itemNumbers, sheetNumbers)
    checks.push({
      code: 'ALIGNMENT',
      passed: aligned,
      title: '序号与原题单逐项对齐',
      detail: aligned
        ? `校对记录 ${review.id} 起号 ${review.startNumber}、编号 ${sortedNumbers(review.itemNumbers).join('、')}，与原题单 ${sheet.id}（起号 ${sheet.startNumber}，编号 ${sortedNumbers(sheetNumbers).join('、')}）逐项一致。`
        : `序号与原题单错位，不能补印：校对记录 ${review.id} 误记起号 ${review.startNumber}（编号 ${sortedNumbers(review.itemNumbers).join('、')}），原题单 ${sheet.id} 法定编号为第 ${sortedNumbers(sheetNumbers).join('、')} 项（起号 ${sheet.startNumber}）。按错位编号补印，老师按原题单复核会对错选项。`,
    })
  }

  const targetRunId = runId ?? receipt.linkedRunId
  const run = targetRunId ? state.runs.find((item) => item.id === targetRunId) : undefined
  if (!run) {
    checks.push({
      code: 'RUN_EXISTS',
      passed: false,
      title: '回单对应签发印次',
      detail: `回单 ${receipt.id} 没有可核对的签发印次${targetRunId ? `（所选 ${targetRunId} 不存在）` : ''}，不能补印。`,
    })
  } else {
    const sameVolume = run.volume === receipt.volume
    const sameBasis = run.basis.reviewId === receipt.reviewId
    const sameStart = review ? run.basis.startNumber === review.startNumber : false
    const sameItems = review ? sameNumbers(run.basis.itemNumbers, review.itemNumbers) : false
    const reconciled = sameVolume && sameBasis && sameStart && sameItems
    if (reconciled) {
      checks.push({
        code: 'RUN_RECONCILIATION',
        passed: true,
        title: '两份起号记录与同一印次对账',
        detail: `印次 ${run.id}（${run.edition}）冻结依据 ${run.basis.reviewId}：${run.volume} 卷起号 ${run.basis.startNumber}、编号 ${sortedNumbers(run.basis.itemNumbers).join('、')}，与回单 ${receipt.id} 的校对记录 ${receipt.reviewId} 对得上同一印次。`,
      })
    } else {
      const frozenReview = findReview(state, run.basis.reviewId)
      checks.push({
        code: 'RUN_RECONCILIATION',
        passed: false,
        title: '两份起号记录与同一印次对账',
        detail: `编号虽可能各自正确，但两份起号记录对不上同一印次，不能补印：回单 ${receipt.id} 属 ${receipt.volume} 卷、依据 ${receipt.reviewId}（起号 ${review?.startNumber ?? '?'}）；所选印次 ${run.id} 冻结的是 ${run.volume} 卷依据 ${run.basis.reviewId}（${frozenReview?.reviewer ?? run.basis.reviewer}，起号 ${run.basis.startNumber}）。跨卷、跨校对的记录不能混入本回单印次。`,
      })
    }
  }

  const ok = checks.length > 0 && checks.every((check) => check.passed)
  const failedTitles = checks.filter((check) => !check.passed).map((check) => check.title)
  const summary = ok
    ? `核验通过：${receipt.id} 的编号与原题单一致，且起号记录与印次 ${targetRunId} 同源，可办理补印与领取。`
    : `补印资格核验未通过（${failedTitles.join('；')}），按规则不能补印。`
  return { ok, checks, summary }
}

/** 复核已取得的印次：只读冻结快照，证明当时编号与校对依据未被另一份改动污染。 */
export function verifyRun(
  state: DeskState,
  runId: string,
  actor = '沈砚（老师）',
  now: string = new Date().toISOString(),
): ActionResult<DeskState> {
  const draft = cloneState(state)
  const run = draft.runs.find((item) => item.id === runId)
  if (!run) return { ok: false, message: `找不到印次 ${runId}` }
  const sheet = draft.sheets.find((item) => item.volume === run.volume && item.questionNumber === run.questionNumber)
  const review = findReview(draft, run.basis.reviewId)
  const checks: RunVerificationCheck[] = []

  const basisIntact =
    !!review &&
    review.volume === run.volume &&
    review.reviewer === run.basis.reviewer &&
    review.startNumber === run.basis.startNumber &&
    sameNumbers(review.itemNumbers, run.basis.itemNumbers)
  checks.push({
    code: 'BASIS_FROZEN',
    label: '校对依据随印次冻结',
    passed: basisIntact,
    detail: basisIntact
      ? `印次保留依据快照 ${run.basis.reviewId}（${run.basis.reviewer}，${run.basis.reviewedAt.replace('T', ' ').slice(0, 16)}，起号 ${run.basis.startNumber}），与核定记录一致。`
      : '印次冻结的校对依据与核定记录不一致。',
  })

  const sheetNumbers = sheet?.options.map((option) => option.number) ?? []
  const sheetAligned =
    !!sheet && run.basis.startNumber === sheet.startNumber && sameNumbers(run.basis.itemNumbers, sheetNumbers)
  checks.push({
    code: 'SHEET_ALIGNED',
    label: '整题编号与当时原题单一致',
    passed: sheetAligned,
    detail: sheetAligned
      ? `冻结整题首项标 ${run.basis.startNumber}，逐项为第 ${sortedNumbers(run.basis.itemNumbers).join('、')} 项，与 ${sheet.id} 完全对应。`
      : '冻结整题编号与原题单不一致。',
  })

  const startInSource = new RegExp(`<ol\\b[^>]*\\bstart=["']?${run.basis.startNumber}(?:["'\\s>])`).test(run.sourceHtml)
  checks.push({
    code: 'START_IN_DOCUMENT',
    label: '校样源文中保留起号属性',
    passed: startInSource,
    detail: startInSource
      ? `校样列表源码保留 ol[start="${run.basis.startNumber}"]，预览与下载都会把首项标成 ${run.basis.startNumber}。`
      : `校样列表源码缺少起号 ${run.basis.startNumber}。`,
  })

  const siblings = draft.reviews.filter(
    (item) => item.questionNumber === run.questionNumber && item.volume !== run.volume,
  )
  const polluted = siblings.some((item) => item.id === run.basis.reviewId)
  checks.push({
    code: 'NO_CROSS_VOLUME_POLLUTION',
    label: '另一份起号记录未污染本印次',
    passed: !polluted,
    detail:
      siblings.length > 0
        ? `同号题另卷记录：${siblings
            .map((item) => `${item.id}（${item.volume}卷·${item.reviewer}·起号${item.startNumber}）`)
            .join('；')}。本印次 ${run.id} 仍只依据 ${run.basis.reviewId}（${run.volume}卷·起号${run.basis.startNumber}），另一份改动没有改写已取得的印次。`
        : '没有同号题的其它卷起号记录。',
  })

  const ok = checks.every((check) => check.passed)
  const verification: RunVerification = {
    runId: run.id,
    verifiedAt: now,
    ok,
    checks,
    summary: ok
      ? `复核通过：已取得印次 ${run.id}（${run.edition}）卷内自洽，整题首项标 ${run.basis.startNumber}（第 ${sortedNumbers(run.basis.itemNumbers).join('、')} 项），当时校对依据为 ${run.basis.reviewId}。`
      : `复核发现印次 ${run.id} 存在不一致，不能作为核对依据。`,
  }
  run.verification = verification
  addEvent(
    draft,
    actor,
    '核验',
    `${actor} 凭先前取得的印次 ${run.id} 复核整题编号与校对依据：${ok ? '全部通过' : '存在异常'}（${verification.summary}）`,
  )
  return { ok, message: verification.summary, state: draft, data: { runId: run.id, passed: String(ok) } }
}

/** 先取得其中一份印次（登记领取/取得事实，之后该印次内容不可被其它改动覆盖）。 */
export function obtainRun(
  state: DeskState,
  runId: string,
  by = '沈砚（老师）',
  now: string = new Date().toISOString(),
): ActionResult<DeskState> {
  const draft = cloneState(state)
  const run = draft.runs.find((item) => item.id === runId)
  if (!run) return { ok: false, message: `找不到印次 ${runId}` }
  if (run.obtained) {
    return { ok: false, message: `印次 ${runId} 已由 ${run.obtained.by} 取得，不能重复登记。` }
  }
  run.obtained = {
    by,
    at: now,
    note: `凭签发回执取得 ${run.edition} 整题校样；冻结依据 ${run.basis.reviewId}、起号 ${run.basis.startNumber}，此后其它卷的改动不污染本印次。`,
  }
  addEvent(draft, by, '印次', `${by} 先取得印次 ${run.id}（${run.edition}，${run.volume}卷，依据 ${run.basis.reviewId}，起号 ${run.basis.startNumber}）。`)
  return { ok: true, message: `已取得印次 ${run.id}，可凭它复核当时编号与校对依据。`, state: draft, data: { runId } }
}

/** 完成另一份（B 卷）的选项编号交接。 */
export function completeHandover(
  state: DeskState,
  handoverId: string,
  by = '程实（接班人）',
  now: string = new Date().toISOString(),
): ActionResult<DeskState> {
  const draft = cloneState(state)
  const handover = draft.handovers.find((item) => item.id === handoverId)
  if (!handover) return { ok: false, message: `找不到交接记录 ${handoverId}` }
  if (handover.status === '已完成') return { ok: false, message: `交接 ${handoverId} 已完成，不能重复办理。` }
  handover.status = '已完成'
  handover.completedAt = now
  const receipt = draft.receipts.find((item) => item.id === handover.receiptId)
  if (receipt) receipt.holder = handover.toParty
  addEvent(draft, by, '交接', `${handover.title} 已完成：${handover.fromParty} → ${handover.toParty}（依据 ${handover.reviewId}，${handover.volume}卷起号记录独立留档）。`)
  return { ok: true, message: `交接 ${handover.id} 已完成，${handover.toParty} 已接手 ${handover.volume} 卷 Q-07 的编号依据与回单。`, state: draft, data: { handoverId } }
}

/**
 * 印务第一次凭 A 卷回单补印时的二选一办理（必须在交出任何材料之前）：
 * - single：保留原回单已排定的单项领取；整题替换登记为以后发件，不并入本次核销；
 * - whole：凭本次已生效的整题核准把本次领取改为整题，并取消原单项待领。
 * 任何模式都保证：同一次领取不同时交单项与按整题核销；同一回单不留下第二份同笔待领。
 */
export function arrangePickup(
  state: DeskState,
  receiptId: string,
  mode: 'single' | 'whole',
  actor = '祁印（印务窗口）',
  now: string = new Date().toISOString(),
): ActionResult<DeskState> {
  const draft = cloneState(state)
  const receipt = draft.receipts.find((item) => item.id === receiptId)
  if (!receipt) return { ok: false, message: `找不到回单 ${receiptId}` }
  if (receipt.arrangement) {
    return { ok: false, message: `回单 ${receiptId} 已有办理中的领取（${receipt.arrangement.mode === 'single' ? '单项' : '整题'}，${receipt.arrangement.status}）：同一次领取不能既交单项勘误又按整题核销，也不能留下第二份同笔待领。` }
  }
  if (receipt.pickups.length > 0) {
    return { ok: false, message: `回单 ${receiptId} 已有实际领取与核销记录，材料已交出，不能再更改办理方式。` }
  }

  let arrangement: Arrangement

  if (mode === 'single') {
    const line = receipt.lines.find(
      (item) => item.status === '待领取' && item.scopeType === 'ITEM' && item.origin === '原回单排定',
    )
    if (!line) return { ok: false, message: '没有按原回单排定且仍待领取的单项勘误行，无法保留单项领取。' }
    arrangement = {
      mode: 'single',
      status: '待领取',
      arrangedBy: actor,
      arrangedAt: now,
      lineIds: [line.id],
      scopeType: 'ITEM',
      itemNumbers: [...line.itemNumbers],
      materials: [
        {
          materialId: line.materialId,
          kind: line.kind,
          title: line.title,
          scopeType: line.scopeType,
          itemNumbers: [...line.itemNumbers],
          sourceHtml: line.sourceHtml,
        },
      ],
    }
    // 路径甲：已生效的整题替换不并入本次领取，登记为“留待以后发件”。
    const approval = draft.approvals.find((item) => item.id === receipt.wholeApprovalId)
    const alreadyDeferred = receipt.lines.some((item) => item.origin === '整题核准留发')
    if (approval && approval.status === '已生效' && !alreadyDeferred) {
      receipt.lines.push({
        id: nextId(draft, 'LINE-DEFER'),
        receiptId,
        kind: '整题替换',
        title: `${approval.label}（以后发件，不计入本次领取/核销）`,
        scopeType: approval.scopeType,
        itemNumbers: [...approval.itemNumbers],
        materialId: approval.material.materialId,
        sourceHtml: approval.material.sourceHtml,
        status: '待发件',
        origin: '整题核准留发',
        createdAt: now,
        statusNote: '路径甲：保留原单项领取；整题替换核准已生效，供以后发件。',
      })
    }
    addEvent(
      draft,
      actor,
      '办理',
      `第一次凭 ${receiptId} 补印办理（路径甲·保留单项）：保留原回单已排定的第 ${line.itemNumbers.join('、')} 项单项勘误领取；整题替换核准 ${receipt.wholeApprovalId ?? ''} 登记为以后发件，不进入本次材料与核销范围。`,
    )
  } else {
    const approval = draft.approvals.find((item) => item.id === receipt.wholeApprovalId)
    if (!approval || approval.status !== '已生效') {
      return { ok: false, message: '当前没有本次有效的整题核准，不能把本次领取改为整题。' }
    }
    const verdict = evaluateReprint(draft, receiptId, receipt.linkedRunId)
    if (!verdict.ok) {
      return { ok: false, message: `补印资格核验未通过，不能改整题：${verdict.summary}` }
    }
    // 交出任何材料前，取消原单项待领，避免同一回单存在两份同笔待领。
    const canceled: string[] = []
    for (const line of receipt.lines) {
      if (line.status === '待领取' && line.origin === '原回单排定') {
        line.status = '已取消'
        line.canceledAt = now
        line.cancelReason = `交出材料前凭本次有效的整题核准 ${approval.id} 将本次领取改为整题，原单项待领取消。`
        canceled.push(line.id)
      }
    }
    const wholeLineId = nextId(draft, 'LINE-WHOLE')
    receipt.lines.push({
      id: wholeLineId,
      receiptId,
      kind: '整题替换',
      title: approval.material.title,
      scopeType: 'WHOLE',
      itemNumbers: [...approval.itemNumbers],
      materialId: approval.material.materialId,
      sourceHtml: approval.material.sourceHtml,
      status: '待领取',
      origin: '整题核准转换',
      createdAt: now,
      statusNote: `由原单项待领（${canceled.join('、') || '无'}）依有效整题核准 ${approval.id} 转换。`,
    })
    arrangement = {
      mode: 'whole',
      status: '待领取',
      arrangedBy: actor,
      arrangedAt: now,
      lineIds: [wholeLineId],
      scopeType: 'WHOLE',
      itemNumbers: [...approval.itemNumbers],
      materials: [JSON.parse(JSON.stringify(approval.material))],
    }
    addEvent(
      draft,
      actor,
      '办理',
      `第一次凭 ${receiptId} 补印办理（路径乙·改为整题）：依已生效整题核准 ${approval.id}（${approval.approver}）取消原单项待领 ${canceled.join('、')}，本次领取改为整题替换第 ${approval.itemNumbers.join('–')} 项；同笔不再保留单项待领。`,
    )
  }

  receipt.arrangement = arrangement
  const pendingLines = receipt.lines.filter((line) => line.status === '待领取')
  if (pendingLines.length !== 1 || pendingLines[0].id !== arrangement.lineIds[0]) {
    return { ok: false, message: '办理后存在不止一份同笔待领行，已拒绝该操作以保证卷内自洽。' }
  }

  const message =
    mode === 'single'
      ? `路径甲已办理：${receipt.id} 保留原第 ${arrangement.itemNumbers.join('、')} 项单项领取，等待接班人程实实际领取；整题替换留待以后发件。`
      : `路径乙已办理：${receipt.id} 原单项待领已取消，本次改为整题替换（第 ${arrangement.itemNumbers.join('–')} 项），等待接班人程实实际领取。`
  return { ok: true, message, state: draft, data: { receiptId, mode, arrangementStatus: '待领取' } }
}

/** 接班人持同一回单实际领取：核对收到的材料与本次核销范围，形成冻结领取记录。 */
export function confirmPickup(
  state: DeskState,
  receiptId: string,
  receivedBy = '程实（接班人）',
  now: string = new Date().toISOString(),
): ActionResult<DeskState> {
  const draft = cloneState(state)
  const receipt = draft.receipts.find((item) => item.id === receiptId)
  if (!receipt) return { ok: false, message: `找不到回单 ${receiptId}` }
  const arrangement = receipt.arrangement
  if (!arrangement) return { ok: false, message: `回单 ${receiptId} 尚未办理领取方式，不能签收领取。` }
  if (arrangement.status === '已领取') return { ok: false, message: `回单 ${receiptId} 该笔领取已签收核销，不能重复领取。` }

  const pickupId = nextId(draft, 'PKP')
  const scopeLabel =
    arrangement.mode === 'single'
      ? `${receipt.volume} 卷 ${receipt.questionNumber}｜单项勘误·第 ${arrangement.itemNumbers.join('、')} 项`
      : `${receipt.volume} 卷 ${receipt.questionNumber}｜整题替换·第 ${arrangement.itemNumbers.join('–')} 项`
  const pickup: PickupRecord = {
    id: pickupId,
    receiptId,
    mode: arrangement.mode,
    arrangedAt: arrangement.arrangedAt,
    receivedBy,
    receivedAt: now,
    lineIds: [...arrangement.lineIds],
    materials: arrangement.materials.map((material) => JSON.parse(JSON.stringify(material))),
    scopeType: arrangement.scopeType,
    itemNumbers: [...arrangement.itemNumbers],
    scopeLabel,
    writeOffLabel: `本次核销范围：${scopeLabel}（核销回单 ${receipt.id}）；收到材料清单：${arrangement.materials
      .map((material) => material.title)
      .join('；')}。`,
  }
  receipt.pickups.push(pickup)
  arrangement.status = '已领取'
  for (const lineId of arrangement.lineIds) {
    const line = receipt.lines.find((item) => item.id === lineId)
    if (line) {
      line.status = '已领取'
      line.statusNote = `已于 ${now.replace('T', ' ').slice(0, 16)} 由 ${receivedBy} 实际领取并按本次范围核销。`
    }
  }
  addEvent(
    draft,
    receivedBy,
    '领取',
    `${receivedBy} 持同一回单 ${receiptId} 实际领取 ${pickupId}：收到 ${arrangement.materials
      .map((material) => `《${material.title}》`)
      .join('、')}；核对并核销范围为${scopeLabel}。`,
  )
  return {
    ok: true,
    message: `领取完成：已收到 ${arrangement.materials.length} 份材料，本次核销范围 ${scopeLabel}。`,
    state: draft,
    data: { pickupId },
  }
}

/** 领完后接班人再持原回单尝试补领指定项；两种办理路径给出不同但都可回查的结果。 */
export function claimItem(
  state: DeskState,
  receiptId: string,
  item: number,
  requestedBy = '程实（接班人）',
  now: string = new Date().toISOString(),
): ActionResult<DeskState> {
  const draft = cloneState(state)
  const receipt = draft.receipts.find((item) => item.id === receiptId)
  if (!receipt) return { ok: false, message: `找不到回单 ${receiptId}` }
  const pickup = latestPickup(receipt)
  if (!pickup) return { ok: false, message: `尚未凭回单 ${receiptId} 实际领取材料，不能补领第 ${item} 项。` }

  let outcome: ClaimAttempt['outcome']
  let message: string
  if (pickup.mode === 'whole') {
    if (pickup.itemNumbers.includes(item)) {
      outcome = 'covered-by-whole'
      message = `第 ${item} 项随已签发的整题替换稿 ${pickup.id}（核销范围第 ${pickup.itemNumbers.join('、')} 项）供补领：可直接打开该整题校样核对第 ${item} 项，不另发单项勘误，也不再次核销回单 ${receiptId}。`
    } else {
      outcome = 'refused-separate-needed'
      message = `整题稿 ${pickup.id} 的范围为第 ${pickup.itemNumbers.join('、')} 项，不含第 ${item} 项；该项须另办。`
    }
  } else if (pickup.itemNumbers.includes(item)) {
    outcome = 'already-covered-single'
    message = `第 ${item} 项已随本回单的单项勘误（领取记录 ${pickup.id}）签发并核销，同一笔不重复办理。`
  } else {
    outcome = 'refused-separate-needed'
    message = `原回单 ${receiptId} 在路径甲下只签发并核销了第 ${pickup.itemNumbers.join('、')} 项单项勘误（领取记录 ${pickup.id}）：这张回单只能补领第 ${pickup.itemNumbers.join('、')} 项；第 ${item} 项须另办（请为第 ${item} 项另开回单）。`
  }

  const attempt: ClaimAttempt = {
    id: nextId(draft, 'CLM'),
    receiptId,
    targetItem: item,
    requestedBy,
    at: now,
    outcome,
    message,
  }
  receipt.claims.push(attempt)
  addEvent(draft, requestedBy, '补领', `持原回单 ${receiptId} 尝试补领第 ${item} 项 → ${outcome}：${message}`)
  return { ok: true, message, state: draft, data: { outcome, pickupId: pickup.id, claimId: attempt.id } }
}

/** 路径甲下第 4 项被同一张回单拒绝后，为该编号另开一笔独立回单（新笔，不污染原回单）。 */
export function createSeparateTicket(
  state: DeskState,
  sourceReceiptId: string,
  item: number,
  actor = '祁印（印务窗口）',
  now: string = new Date().toISOString(),
): ActionResult<DeskState> {
  const draft = cloneState(state)
  const source = draft.receipts.find((item) => item.id === sourceReceiptId)
  if (!source) return { ok: false, message: `找不到源回单 ${sourceReceiptId}` }
  const pickup = latestPickup(source)
  if (!pickup) return { ok: false, message: '源回单尚未实际领取，不能据此另办。' }
  if (pickup.mode !== 'single' || pickup.itemNumbers.includes(item)) {
    return { ok: false, message: `第 ${item} 项已在原笔核销范围内，无需另办回单。` }
  }
  const existing = draft.receipts.find(
    (receipt) => receipt.sourceReceiptId === sourceReceiptId && receipt.separateItem === item,
  )
  if (existing) {
    return { ok: false, message: `第 ${item} 项的另办回单 ${existing.id} 已开具，请勿重复开单。`, data: { receiptId: existing.id } }
  }
  const sheet = findSheet(draft, source.sheetId)
  const point = sheet?.options.find((option) => option.number === item)
  const itemText = point?.text ?? `第 ${item} 项内容`
  const newId = `${source.volume}-SEP-${item}-${draft.seq + 1}`
  draft.seq += 1
  const lineId = `LINE-SEP-${draft.seq}`
  const sourceHtml = `<ol start="${item}" data-note="另办回单：${sheet?.id ?? source.sheetId} 第${item}项" class="errata-separate"><li data-remark="${sheet?.id ?? source.sheetId} 第${item}项">${itemText}</li></ol>`
  const material = {
    materialId: `MAT-SEP-${item}-${draft.seq}`,
    kind: '单项勘误' as const,
    title: `${source.volume} 卷 ${source.questionNumber} 第 ${item} 项另办勘误条`,
    scopeType: 'ITEM' as const,
    itemNumbers: [item],
    sourceHtml,
  }
  const newReceipt: Receipt = {
    id: newId,
    volume: source.volume,
    paperName: source.paperName,
    questionNumber: source.questionNumber,
    sheetId: source.sheetId,
    reviewId: source.reviewId,
    issuedAt: now,
    issuer: actor,
    holder: source.holder,
    holderRole: source.holderRole,
    permissions: source.permissions.map((permission) => ({ ...permission, actions: permission.actions.map((action) => ({ ...action })) })),
    scenario: 'SEPARATE',
    sourceReceiptId: source.id,
    separateItem: item,
    lines: [
      {
        id: lineId,
        receiptId: newId,
        kind: '单项勘误',
        title: material.title,
        scopeType: 'ITEM',
        itemNumbers: [item],
        materialId: material.materialId,
        sourceHtml,
        status: '待领取',
        origin: '另办回单',
        createdAt: now,
        statusNote: `由原回单 ${source.id} 补领第 ${item} 项被拒后另开的独立一笔。`,
      },
    ],
    arrangement: {
      mode: 'single',
      status: '待领取',
      arrangedBy: actor,
      arrangedAt: now,
      lineIds: [lineId],
      scopeType: 'ITEM',
      itemNumbers: [item],
      materials: [material],
    },
    pickups: [],
    claims: [],
  }
  draft.receipts.push(newReceipt)
  const refusedClaim = [...source.claims].reverse().find((claim) => claim.targetItem === item && claim.outcome === 'refused-separate-needed')
  if (refusedClaim) refusedClaim.linkedReceiptId = newId
  addEvent(
    draft,
    actor,
    '回单',
    `原回单 ${source.id} 只能补领第 ${pickup.itemNumbers.join('、')} 项；第 ${item} 项须另办，已另开独立回单 ${newId}（同卷同题单 ${source.sheetId}，依据仍为 ${source.reviewId}），与原笔分开领取核销。`,
  )
  return { ok: true, message: `已为第 ${item} 项另开回单 ${newId}，可由接班人持新回单领取；原回单 ${source.id} 保持不变。`, state: draft, data: { receiptId: newId } }
}

export interface BasisTrace {
  receipt: Receipt
  primary: ReviewRecord | undefined
  sheet: OriginalSheet | undefined
  sameQuestionOtherVolumes: ReviewRecord[]
  run: ReturnType<typeof findRun>
  conclusion: string
}

function findRun(state: DeskState, runId?: string) {
  return state.runs.find((run) => run.id === runId)
}

/** 回查一张回单当时审定的是哪一卷、哪一次校对；其它卷确认不改变本回单。 */
export function traceBasis(state: DeskState, receiptId: string): BasisTrace | null {
  const receipt = findReceipt(state, receiptId)
  if (!receipt) return null
  const primary = findReview(state, receipt.reviewId)
  const sheet = findSheet(state, receipt.sheetId)
  const sameQuestionOtherVolumes = state.reviews.filter(
    (review) => review.questionNumber === receipt.questionNumber && review.volume !== receipt.volume,
  )
  const run = findRun(state, receipt.linkedRunId)
  const conclusion =
    `回单 ${receipt.id}（${receipt.volume} 卷 ${receipt.questionNumber}）的编号依据是 ${primary?.id ?? receipt.reviewId}：` +
    `${primary?.reviewer ?? '校对员'} 于 ${primary?.reviewedAt.replace('T', ' ').slice(0, 16) ?? ''} 按 ${sheet?.id ?? receipt.sheetId} 核定，` +
    `A 卷当时审定的是第 ${primary?.checkedItem ?? '?'} 项、起号 ${primary?.startNumber ?? '?'}（覆盖第 ${sortedNumbers(primary?.itemNumbers ?? []).join('、')} 项）。` +
    (sameQuestionOtherVolumes.length
      ? `同号题另一份记录 ${sameQuestionOtherVolumes
          .map((review) => `${review.id}（${review.volume} 卷·${review.reviewer}·确认第 ${review.checkedItem} 项·起号 ${review.startNumber}）`)
          .join('；')} 属于其它卷回单，不改变本回单的依据与核销范围。`
      : '')
  return { receipt, primary, sheet, sameQuestionOtherVolumes, run, conclusion }
}

/** 供 UI 禁用按钮的可用性判断（真正的规则仍以动作函数为准）。 */
export function arrangeAvailability(receipt: Receipt): { allowed: boolean; reason?: string } {
  if (receipt.arrangement) return { allowed: false, reason: `本次领取已办理（${receipt.arrangement.mode === 'single' ? '单项' : '整题'}）` }
  if (receipt.pickups.length > 0) return { allowed: false, reason: '材料已交出并核销，不能再更改办理方式' }
  return { allowed: true }
}

export function confirmAvailability(receipt: Receipt): { allowed: boolean; reason?: string } {
  if (!receipt.arrangement) return { allowed: false, reason: '请先由印务窗口办理领取方式' }
  if (receipt.arrangement.status === '已领取') return { allowed: false, reason: '该笔已签收核销' }
  return { allowed: true }
}

export function claimAvailability(receipt: Receipt): { allowed: boolean; reason?: string } {
  if (!latestPickup(receipt)) return { allowed: false, reason: '尚未实际领取，不能补领' }
  return { allowed: true }
}

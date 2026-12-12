/**
 * 印务回单 / 起号核定 / 印次快照 / 交接 / 领取核销领域模型。
 * 全部为可序列化的纯数据，状态流转在 desk-model.ts 中以纯函数实现，
 * 持久化在 desk-store.ts（localStorage）。
 */

export type VolumeCode = 'A' | 'B' | 'C'
export type ScopeType = 'ITEM' | 'WHOLE'
export type MaterialKind = '单项勘误' | '整题替换'

export interface OptionPoint {
  /** 原题单上的法定编号（A 卷为 3、4；B 卷为 1、2）。 */
  number: number
  text: string
}

/** 原题单：编号与选项对应关系的唯一权威。 */
export interface OriginalSheet {
  id: string
  volume: VolumeCode
  paperName: string
  questionNumber: string
  title: string
  startNumber: number
  options: OptionPoint[]
  source: string
}

/** 校对员对某一卷某道同号题的起号核定记录（只追加，不改写）。 */
export interface ReviewRecord {
  id: string
  volume: VolumeCode
  paperName: string
  questionNumber: string
  sheetId: string
  startNumber: number
  itemNumbers: number[]
  reviewer: string
  reviewerRole: '老师' | '校对员'
  receiptId: string
  /** 本次最先逐项核对的编号（A 卷回单当时核的是第 3 项）。 */
  checkedItem: number
  basis: string
  reviewedAt: string
  status: '已核定'
  /** 核定所依据的列表原始 HTML（可能带备注/装饰属性，渲染时统一净化）。 */
  sourceHtml: string
}

export interface MaterialRef {
  materialId: string
  kind: MaterialKind
  title: string
  scopeType: ScopeType
  itemNumbers: number[]
  sourceHtml: string
}

/** 整题替换核准（在第一次凭 A 回单补印时已生效）。 */
export interface ApprovalRecord {
  id: string
  label: string
  volume: VolumeCode
  paperName: string
  questionNumber: string
  receiptId: string
  basedOnReviewId: string
  scopeType: ScopeType
  itemNumbers: number[]
  approver: string
  approvedAt: string
  effectiveAt: string
  status: '已生效' | '待生效' | '已作废'
  material: MaterialRef
}

export type LineStatus = '待领取' | '已领取' | '已取消' | '待发件'

/** 回单排定的一条交付行（单项勘误或整题替换）。 */
export interface ReceiptLine {
  id: string
  receiptId: string
  kind: MaterialKind
  title: string
  scopeType: ScopeType
  itemNumbers: number[]
  materialId: string
  sourceHtml: string
  status: LineStatus
  origin: '原回单排定' | '整题核准转换' | '整题核准留发' | '另办回单'
  createdAt: string
  statusNote?: string
  canceledAt?: string
  cancelReason?: string
}

/** 一次领取办理的方式（同一回单同一时间只允许一份有效办理）。 */
export interface Arrangement {
  mode: 'single' | 'whole'
  status: '待领取' | '已领取'
  arrangedBy: string
  arrangedAt: string
  lineIds: string[]
  scopeType: ScopeType
  itemNumbers: number[]
  materials: MaterialRef[]
}

/** 接班人实际领取后形成的领取/核销记录（实际领到的校样据此冻结）。 */
export interface PickupRecord {
  id: string
  receiptId: string
  mode: 'single' | 'whole'
  arrangedAt: string
  receivedBy: string
  receivedAt: string
  lineIds: string[]
  materials: MaterialRef[]
  scopeType: ScopeType
  itemNumbers: number[]
  scopeLabel: string
  writeOffLabel: string
}

export type ClaimOutcome = 'covered-by-whole' | 'already-covered-single' | 'refused-separate-needed'

/** 持原回单补领某一项的尝试记录（含被拒与随整题补领）。 */
export interface ClaimAttempt {
  id: string
  receiptId: string
  targetItem: number
  requestedBy: string
  at: string
  outcome: ClaimOutcome
  message: string
  linkedReceiptId?: string
}

export interface RunBasisSnapshot {
  reviewId: string
  reviewer: string
  reviewerRole: string
  startNumber: number
  itemNumbers: number[]
  reviewedAt: string
  basis: string
}

/** 印次：签发即冻结整题校样与校对依据，之后其它卷的改动不得污染。 */
export interface PrintRun {
  id: string
  edition: string
  volume: VolumeCode
  paperName: string
  questionNumber: string
  receiptId: string
  basis: RunBasisSnapshot
  sourceHtml: string
  issuedAt: string
  status: '已签发'
  obtained: { by: string; at: string; note: string } | null
  verification: RunVerification | null
}

export interface GateCheck {
  code: 'ALIGNMENT' | 'RUN_RECONCILIATION' | 'RUN_EXISTS' | 'APPROVAL_EFFECTIVE'
  passed: boolean
  title: string
  detail: string
}

export interface ReprintVerdict {
  ok: boolean
  checks: GateCheck[]
  summary: string
}

export interface RunVerificationCheck {
  code: string
  label: string
  passed: boolean
  detail: string
}

export interface RunVerification {
  runId: string
  verifiedAt: string
  ok: boolean
  checks: RunVerificationCheck[]
  summary: string
}

/** 审校/回单交接记录。 */
export interface HandoverRecord {
  id: string
  title: string
  volume: VolumeCode
  questionNumber: string
  reviewId: string
  receiptId: string
  fromParty: string
  toParty: string
  status: '待交接' | '已完成'
  createdAt: string
  completedAt?: string
  note: string
}

export interface PermissionAction {
  key: string
  label: string
  allowed: boolean
  reason?: string
}

export interface ReceiptPermission {
  role: string
  description: string
  actions: PermissionAction[]
}

export type ReceiptScenario = 'A-FIRST-PRINT' | 'B-CONFIRM' | 'NEG-MISALIGN' | 'SEPARATE'

export interface Receipt {
  id: string
  volume: VolumeCode
  paperName: string
  questionNumber: string
  sheetId: string
  reviewId: string
  issuedAt: string
  issuer: string
  holder: string
  holderRole: string
  permissions: ReceiptPermission[]
  lines: ReceiptLine[]
  arrangement: Arrangement | null
  pickups: PickupRecord[]
  claims: ClaimAttempt[]
  scenario: ReceiptScenario
  linkedRunId?: string
  wholeApprovalId?: string
  sourceReceiptId?: string
  separateItem?: number
}

export type EventCategory = '核定' | '回单' | '核准' | '交接' | '印次' | '办理' | '领取' | '补领' | '核验' | '复位'

export interface DeskEvent {
  id: string
  at: string
  actor: string
  category: EventCategory
  text: string
}

export interface DeskState {
  version: 1
  seededAt: string
  sheets: OriginalSheet[]
  reviews: ReviewRecord[]
  approvals: ApprovalRecord[]
  receipts: Receipt[]
  runs: PrintRun[]
  handovers: HandoverRecord[]
  events: DeskEvent[]
  seq: number
}

export interface ActionResult<T = DeskState> {
  ok: boolean
  message: string
  state?: T
  data?: Record<string, string>
}

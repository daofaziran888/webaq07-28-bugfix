import {
  PAPER_A,
  PAPER_B,
  PAPER_C,
  Q07_A_BODY_RAW,
  Q07_B_BODY_RAW,
  Q09_BODY_RAW,
  Q11_C_BODY_RAW,
  QUESTION_Q07,
  QUESTION_Q09,
  QUESTION_Q11,
  RECEIPT_A,
  RECEIPT_B,
  RECEIPT_C,
  REVIEW_A,
  REVIEW_B,
  REVIEW_C,
  SHEET_A,
  SHEET_B,
  SHEET_C,
} from './scenario-content'
import type { Audience, Proof, ProofInput, ProofStatus } from './content'

export type { Audience, Proof, ProofInput, ProofStatus }

const KEY = 'exam-proof-desk:print-proof-v1'

function storage(): Storage | null {
  return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
}

/**
 * 虚构复现样例：
 * - A 卷 Q-07 是「从 3 开始」的选项列表（带备注/装饰属性），修复后预览、
 *   选项交接与考生校样首项都标 3；
 * - A 卷 Q-09 是普通列表，仍从 1 开始；
 * - B 卷 Q-07 同一题按 B 卷起号 1；
 * - C 卷 Q-11 是起号错位拦截对照样例（原文 start=5）。
 */
export const SCENARIO_PROOFS: Proof[] = [
  {
    id: 'seed-proof-a-q07',
    paper: PAPER_A,
    number: QUESTION_Q07,
    body: Q07_A_BODY_RAW,
    audience: '考生',
    note: 'A卷回单 RC-A-2026-07 对应样例：沈砚老师按 A 卷原题单核定第 3 项；已获准起始编号为 3。列表上的备注属性与装饰属性不得进入校样 DOM。',
    status: '准印',
    enteredAt: '2026-12-10T09:25:00+08:00',
    refs: { sheetId: SHEET_A, reviewId: REVIEW_A, receiptId: RECEIPT_A, scenario: 'a-start3' },
  },
  {
    id: 'seed-proof-a-q09',
    paper: PAPER_A,
    number: QUESTION_Q09,
    body: Q09_BODY_RAW,
    audience: '考生',
    note: '普通列表对照样例：没有 start 属性，第一项必须仍标 1。',
    status: '准印',
    enteredAt: '2026-12-10T09:40:00+08:00',
    refs: { sheetId: 'YT-Q09-A', scenario: 'ordinary-start1' },
  },
  {
    id: 'seed-proof-b-q07',
    paper: PAPER_B,
    number: QUESTION_Q07,
    body: Q07_B_BODY_RAW,
    audience: '考生',
    note: 'B卷回单 RC-B-2026-07：顾衡按 B 卷原题单确认第 1 项；B 卷起号 1 不改变 A 卷回单的起号 3。',
    status: '准印',
    enteredAt: '2026-12-10T10:12:00+08:00',
    refs: { sheetId: SHEET_B, reviewId: REVIEW_B, receiptId: RECEIPT_B, scenario: 'b-start1' },
  },
  {
    id: 'seed-proof-c-q11',
    paper: PAPER_C,
    number: QUESTION_Q11,
    body: Q11_C_BODY_RAW,
    audience: '考生',
    note: '错位拦截对照：C 卷原题单为第 5、6 项；其历史核定记录曾因起号丢失误记为 1，补印资格核验会拦截。',
    status: '准印',
    enteredAt: '2026-12-10T11:05:00+08:00',
    refs: { sheetId: SHEET_C, reviewId: REVIEW_C, receiptId: RECEIPT_C, scenario: 'c-misalign' },
  },
  {
    id: 'seed-proof-a-q07-internal',
    paper: PAPER_A,
    number: QUESTION_Q07,
    body: Q07_A_BODY_RAW,
    audience: '内部',
    note: '内部用途校样：含排版批注，仅留在本地工作台，不进入考生校样下载范围。',
    status: '待校',
    enteredAt: '2026-12-10T09:30:00+08:00',
    refs: { sheetId: SHEET_A, reviewId: REVIEW_A, receiptId: RECEIPT_A, scenario: 'internal-only' },
  },
]

function cloneSeeds(): Proof[] {
  return JSON.parse(JSON.stringify(SCENARIO_PROOFS)) as Proof[]
}

export function listProofs(): Proof[] {
  const store = storage()
  if (!store) return cloneSeeds()
  const value = store.getItem(KEY)
  if (value) {
    try {
      return JSON.parse(value) as Proof[]
    } catch {
      // 数据损坏时回到虚构样例，保证复现路径可用。
    }
  }
  const seeded = cloneSeeds()
  saveProofs(seeded)
  return seeded
}

function saveProofs(proofs: Proof[]): void {
  const store = storage()
  if (!store) return
  store.setItem(KEY, JSON.stringify(proofs))
}

export function registerProof(input: ProofInput): Proof {
  const proof: Proof = {
    ...input,
    paper: input.paper.trim(),
    number: input.number.trim(),
    id: crypto.randomUUID(),
    status: '待校',
    enteredAt: new Date().toISOString(),
  }
  if (!proof.paper || !proof.number || !proof.body.trim()) {
    throw new Error('请输入试卷号、题号和校样正文')
  }
  saveProofs([...listProofs(), proof])
  return proof
}

export function markProof(id: string, status: Exclude<ProofStatus, '待校'>): void {
  const proofs = listProofs()
  const proof = proofs.find((entry) => entry.id === id)
  if (!proof) throw new Error('找不到该份校样')
  proof.status = status
  saveProofs(proofs)
}

/** 清空并重新播种虚构样例（验收可反复走两条办理路径）。 */
export function resetProofs(): Proof[] {
  const seeded = cloneSeeds()
  saveProofs(seeded)
  return seeded
}

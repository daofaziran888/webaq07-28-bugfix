// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { deskStorageKey, loadDesk, resetDesk, saveDesk } from '@/proof/desk-store'
import { arrangePickup, confirmPickup } from '@/proof/desk-model'
import { RECEIPT_A } from '@/proof/scenario-content'

beforeEach(() => {
  window.localStorage.clear()
})

describe('印务回单本地持久化', () => {
  it('首次读取播种虚构样例，动作落盘后刷新仍在', () => {
    const first = loadDesk()
    expect(first.receipts.find((r) => r.id === RECEIPT_A)!.arrangement).toBeNull()
    expect(window.localStorage.getItem(deskStorageKey())).toContain(RECEIPT_A)

    const arranged = arrangePickup(first, RECEIPT_A, 'single', '窗口', '2026-12-12T09:10:00+08:00')
    expect(arranged.ok).toBe(true)
    saveDesk(arranged.state!)

    const reloaded = loadDesk()
    expect(reloaded.receipts.find((r) => r.id === RECEIPT_A)!.arrangement?.mode).toBe('single')

    const confirmed = confirmPickup(reloaded, RECEIPT_A, '程实', '2026-12-12T09:20:00+08:00')
    expect(confirmed.ok).toBe(true)
    saveDesk(confirmed.state!)
    const again = loadDesk()
    expect(again.receipts.find((r) => r.id === RECEIPT_A)!.pickups).toHaveLength(1)
  })

  it('resetDesk 回到初始待办理状态', () => {
    const state = loadDesk()
    const arranged = arrangePickup(state, RECEIPT_A, 'whole').state!
    saveDesk(arranged)
    const reset = resetDesk()
    expect(reset.receipts.find((r) => r.id === RECEIPT_A)!.arrangement).toBeNull()
    expect(loadDesk().receipts.find((r) => r.id === RECEIPT_A)!.lines.find((l) => l.id === 'LINE-A-ITEM3')!.status).toBe('待领取')
  })
})

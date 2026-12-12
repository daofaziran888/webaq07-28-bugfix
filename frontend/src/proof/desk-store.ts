import { createSeedState } from './desk-seed'
import type { DeskState } from './desk-types'

const KEY = 'exam-proof-desk:print-desk-v1'

function storageAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

export function loadDesk(): DeskState {
  if (!storageAvailable()) return createSeedState()
  const raw = window.localStorage.getItem(KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DeskState
      if (parsed && parsed.version === 1 && Array.isArray(parsed.receipts) && Array.isArray(parsed.sheets)) {
        return parsed
      }
    } catch {
      // 损坏则重新播种
    }
  }
  const seeded = createSeedState()
  saveDesk(seeded)
  return seeded
}

export function saveDesk(state: DeskState): void {
  if (!storageAvailable()) return
  window.localStorage.setItem(KEY, JSON.stringify(state))
}

/** 恢复虚构样例的初始状态（验收两条办理路径前可反复复位）。 */
export function resetDesk(): DeskState {
  const seeded = createSeedState()
  saveDesk(seeded)
  return seeded
}

export function deskStorageKey(): string {
  return KEY
}

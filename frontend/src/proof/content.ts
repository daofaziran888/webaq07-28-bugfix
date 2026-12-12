export type Audience = '考生' | '内部'
export type ProofStatus = '待校' | '准印' | '退回'

export interface ProofInput {
  paper: string
  number: string
  body: string
  audience: Audience
  note: string
}

/** 与原题单/回单关联的编号依据（虚构样例用于跨页面核对）。 */
export interface ProofRefs {
  sheetId?: string
  reviewId?: string
  receiptId?: string
  scenario?: string
}

export interface Proof extends ProofInput {
  id: string
  status: ProofStatus
  enteredAt: string
  refs?: ProofRefs
}

/**
 * 校样正文允许保留的标签。
 * 列表（OL/UL/LI）是编号载体；其余标签只保留段落与强调语义。
 */
const PAPER_TAGS = new Set(['P', 'BR', 'EM', 'STRONG', 'OL', 'UL', 'LI'])

/** 编号属性的安全范围：只接受正整数，杜绝属性注入与异常起号。 */
const NUMBER_MIN = 1
const NUMBER_MAX = 9999

function safeNumberAttribute(value: string | null): number | null {
  if (value === null) return null
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const n = Number(trimmed)
  if (!Number.isSafeInteger(n) || n < NUMBER_MIN || n > NUMBER_MAX) return null
  return n
}

/**
 * 把录入的校样 HTML 净化为可进入预览/下载 DOM 的安全片段。
 *
 * 关键修复：有序列表的起始编号由 `ol[start]`（以及单项的 `li[value]`）表达，
 * 必须作为“序号语义”保留；而 class/style/id/data-*（备注属性、外观装饰）、
 * aria/事件等属性一律白名单剥离，不能随序号进入最终 DOM。
 * 未知标签不解构属性、只保留其子节点文本/结构，避免备注与装饰污染校样。
 */
export function proofBody(source: string): DocumentFragment {
  const input = document.createElement('template')
  input.innerHTML = source

  function copy(parent: Node, output: Node): void {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        output.appendChild(document.createTextNode(node.textContent ?? ''))
        continue
      }
      if (!(node instanceof Element)) continue
      if (PAPER_TAGS.has(node.tagName)) {
        const element = document.createElement(node.tagName.toLowerCase())
        // 仅放行序号相关属性；其它属性（备注 data-*、装饰 class/style 等）全部丢弃。
        if (node.tagName === 'OL') {
          const start = safeNumberAttribute(node.getAttribute('start'))
          if (start !== null) element.setAttribute('start', String(start))
        } else if (node.tagName === 'LI') {
          const value = safeNumberAttribute(node.getAttribute('value'))
          if (value !== null) element.setAttribute('value', String(value))
        }
        copy(node, element)
        output.appendChild(element)
      } else {
        copy(node, output)
      }
    }
  }

  const safe = document.createDocumentFragment()
  copy(input.content, safe)
  return safe
}

export function proofHTML(source: string): string {
  const wrapper = document.createElement('div')
  wrapper.append(proofBody(source))
  return wrapper.innerHTML
}

export interface NumberedItemInfo {
  /** 最终呈现的编号（综合 ol start 与 li value 后的序号）。 */
  number: number
  text: string
  /** 该序号是否来自 li[value] 显式指定。 */
  explicitValue: boolean
}

export interface NumberedListInfo {
  tag: 'OL' | 'UL'
  /** 列表实际起号（OL 取 start，缺省为 1；UL 无数字起号语义时为 1）。 */
  start: number
  hasStartAttribute: boolean
  items: NumberedItemInfo[]
}

/**
 * 从原始校样 HTML 中提取列表编号对应关系，供校对预览与原题单逐项核对。
 * 这里读取的是录入原文；渲染后的净化结果由 proofHTML/proofBody 保证。
 */
export function extractNumberedLists(source: string): NumberedListInfo[] {
  const input = document.createElement('template')
  input.innerHTML = source
  return Array.from(input.content.querySelectorAll('ol, ul')).map((list) => {
    const isOrdered = list.tagName === 'OL'
    const declaredStart = isOrdered ? safeNumberAttribute(list.getAttribute('start')) : null
    let counter = declaredStart ?? 1
    const items: NumberedItemInfo[] = []
    for (const child of Array.from(list.children)) {
      if (child.tagName !== 'LI') continue
      const explicit = safeNumberAttribute(child.getAttribute('value'))
      const number = explicit ?? counter
      items.push({
        number,
        text: (child.textContent ?? '').replace(/\s+/g, ' ').trim(),
        explicitValue: explicit !== null,
      })
      // 与浏览器编号规则一致：显式 value 之后，后续自动序号从 value+1 继续。
      counter = number + 1
    }
    return {
      tag: list.tagName as 'OL' | 'UL',
      start: declaredStart ?? 1,
      hasStartAttribute: declaredStart !== null,
      items,
    }
  })
}

/** 便捷判断：原文第一个有序列表的首项编号（用于验收断言）。 */
export function firstOptionNumber(source: string): number | null {
  const first = extractNumberedLists(source).find((list) => list.tag === 'OL')
  return first?.items[0]?.number ?? null
}

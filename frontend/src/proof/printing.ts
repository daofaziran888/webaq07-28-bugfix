import { proofHTML } from './content'
import type { Proof } from './records'

export function printableProofs(proofs: Proof[], paper: string): Proof[] {
  return proofs.filter((proof) => proof.paper === paper && proof.audience === '考生' && proof.status === '准印')
}

const PRINT_STYLE = `
  body { font-family: "PingFang SC", "Microsoft YaHei", sans-serif; line-height: 1.7; color: #1f2937; max-width: 760px; margin: 24px auto; padding: 0 20px; }
  h1 { font-size: 22px; } h2 { font-size: 17px; margin-top: 28px; }
  .proof-meta { border: 1px solid #cfdbd5; border-radius: 8px; background: #f6f8f5; padding: 10px 14px; font-size: 13px; margin: 12px 0 20px; }
  .proof-meta dl { display: grid; grid-template-columns: 110px 1fr; gap: 4px 12px; margin: 0; }
  .proof-meta dt { color: #50665e; } .proof-meta dd { margin: 0; }
  ol, ul { padding-left: 1.8em; } li { margin: 6px 0; }
  .proof-banner { border-left: 4px solid #175849; background: #eef5f0; padding: 10px 14px; border-radius: 6px; font-size: 13px; margin: 12px 0; }
`

function createDocument(title: string): HTMLDocument {
  const doc = window.document.implementation.createHTMLDocument(title)
  const style = doc.createElement('style')
  style.textContent = PRINT_STYLE
  doc.head.append(style)
  doc.documentElement.lang = 'zh-CN'
  return doc
}

export function buildPrintDocument(proofs: Proof[], paper: string): string {
  const document = createDocument(`考生校样 ${paper}`)
  const heading = document.createElement('h1')
  heading.textContent = `考生校样 ${paper}`
  document.body.append(heading)
  for (const proof of printableProofs(proofs, paper)) {
    const section = document.createElement('section')
    const number = document.createElement('h2')
    number.textContent = `第 ${proof.number} 题`
    const body = document.createElement('div')
    body.innerHTML = proofHTML(proof.body)
    section.append(number, body)
    document.body.append(section)
  }
  return '<!doctype html>\n' + document.documentElement.outerHTML
}

export function downloadTextFile(filename: string, content: string, mime = 'text/html;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function downloadPrintDocument(proofs: Proof[], paper: string): void {
  downloadTextFile(`proof-${paper}.html`, buildPrintDocument(proofs, paper))
}

export interface ArtifactMetaRow {
  label: string
  value: string
}

/** 构建“实际领到的校样 / 已签发印次校样”这类带回执元信息的独立 HTML。 */
export function buildArtifactDocument(
  title: string,
  metaRows: ArtifactMetaRow[],
  bodySections: { heading?: string; sourceHtml: string; testId?: string }[],
  banner?: string,
): string {
  const document = createDocument(title)
  const heading = document.createElement('h1')
  heading.textContent = title
  document.body.append(heading)
  if (banner) {
    const box = document.createElement('div')
    box.className = 'proof-banner'
    box.textContent = banner
    document.body.append(box)
  }
  if (metaRows.length) {
    const meta = document.createElement('div')
    meta.className = 'proof-meta'
    const dl = document.createElement('dl')
    for (const row of metaRows) {
      const dt = document.createElement('dt')
      dt.textContent = row.label
      const dd = document.createElement('dd')
      dd.textContent = row.value
      dl.append(dt, dd)
    }
    meta.append(dl)
    document.body.append(meta)
  }
  for (const section of bodySections) {
    const wrap = document.createElement('section')
    if (section.testId) wrap.setAttribute('data-testid', section.testId)
    if (section.heading) {
      const h = document.createElement('h2')
      h.textContent = section.heading
      wrap.append(h)
    }
    const body = document.createElement('div')
    body.innerHTML = proofHTML(section.sourceHtml)
    wrap.append(body)
    document.body.append(wrap)
  }
  return '<!doctype html>\n' + document.documentElement.outerHTML
}

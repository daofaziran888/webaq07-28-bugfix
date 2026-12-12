// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { extractNumberedLists, firstOptionNumber, proofHTML, proofBody } from '@/proof/content'
import { Q07_A_LIST_RAW, Q07_B_LIST_RAW, Q09_BODY_RAW, Q11_C_LIST_RAW } from '@/proof/scenario-content'

describe('校样列表起始编号修复（content.ts）', () => {
  it('保留 ol[start="3"]，预览/导出的 HTML 首项编号语义为 3', () => {
    const html = proofHTML(Q07_A_LIST_RAW)
    const container = document.createElement('div')
    container.innerHTML = html
    const ol = container.querySelector('ol')!
    expect(ol).not.toBeNull()
    expect(ol.getAttribute('start')).toBe('3')
    expect(firstOptionNumber(Q07_A_LIST_RAW)).toBe(3)
    const lists = extractNumberedLists(Q07_A_LIST_RAW)
    expect(lists).toHaveLength(1)
    expect(lists[0].start).toBe(3)
    expect(lists[0].items.map((item) => item.number)).toEqual([3, 4])
    expect(lists[0].items[0].text).toContain('光合作用')
    expect(lists[0].items[1].text).toContain('细胞呼吸')
  })

  it('B 卷 start=1 与普通列表缺省 start 都仍从 1 开始', () => {
    expect(firstOptionNumber(Q07_B_LIST_RAW)).toBe(1)
    const ordinary = extractNumberedLists(Q09_BODY_RAW).find((list) => list.tag === 'OL')!
    expect(ordinary.hasStartAttribute).toBe(false)
    expect(ordinary.start).toBe(1)
    expect(ordinary.items.map((item) => item.number)).toEqual([1, 2, 3])
    const html = proofHTML(Q09_BODY_RAW)
    const ol = document.createElement('div')
    ol.innerHTML = html
    expect(ol.querySelector('ol')?.hasAttribute('start')).toBe(false)
  })

  it('C 卷错位样例原文 start=5 被如实保留（供错位闸门比对）', () => {
    expect(firstOptionNumber(Q11_C_LIST_RAW)).toBe(5)
    const list = extractNumberedLists(Q11_C_LIST_RAW)[0]
    expect(list.items.map((item) => item.number)).toEqual([5, 6])
  })

  it('备注属性 data-* 与外观装饰 class/style/aria/id 不随序号进入最终 DOM', () => {
    const html = proofHTML(Q07_A_LIST_RAW)
    expect(html).toContain('<ol start="3">')
    expect(html).not.toContain('data-note')
    expect(html).not.toContain('data-decor')
    expect(html).not.toContain('data-remark')
    expect(html).not.toContain('class=')
    expect(html).not.toContain('style=')
    expect(html).not.toContain('aria-label')
    expect(html).not.toContain('opt-list')
    expect(html).not.toContain('opt-item')
    // 选项文本完整保留
    expect(html).toContain('光合作用的场所是叶绿体')
    expect(html).toContain('细胞呼吸只在夜间无光条件下进行')
    // 序列化结果可被解析且净化后的节点上没有任何多余属性
    const root = document.createElement('div')
    root.innerHTML = html
    const ol = root.querySelector('ol')!
    expect(Array.from(ol.attributes).map((attr) => attr.name)).toEqual(['start'])
    for (const li of Array.from(ol.children)) {
      expect(Array.from(li.attributes)).toEqual([])
    }
  })

  it('只允许编号白名单属性：非法 start 被丢弃，li[value] 被保留并续号', () => {
    const source =
      '<ol start="99999"><li>坏起号</li></ol>' +
      '<ol start="abc"><li>非数字</li></ol>' +
      '<ol start="2"><li value="7">显式第7项</li><li>后续项</li></ol>'
    const root = document.createElement('div')
    root.innerHTML = proofHTML(source)
    const lists = Array.from(root.querySelectorAll('ol'))
    expect(lists[0].hasAttribute('start')).toBe(false)
    expect(lists[1].hasAttribute('start')).toBe(false)
    expect(lists[2].getAttribute('start')).toBe('2')
    expect(lists[2].children[0].getAttribute('value')).toBe('7')
    const extracted = extractNumberedLists(source)[2]
    expect(extracted.items.map((item) => item.number)).toEqual([7, 8])
  })

  it('未知标签解包且不带属性，脚本节点只保留为文本', () => {
    const source = '<p>题干</p><span class="deco" data-x="1" style="color:red"><strong>强调</strong></span><script>alert(1)</script><ol start="3"><li>甲</li></ol>'
    const fragment = proofBody(source)
    const root = document.createElement('div')
    root.append(fragment)
    expect(root.querySelector('span')).toBeNull()
    expect(root.querySelector('script')).toBeNull()
    expect(root.querySelector('strong')?.textContent).toBe('强调')
    expect(root.querySelector('ol')?.getAttribute('start')).toBe('3')
    expect(root.innerHTML).not.toContain('class=')
    expect(root.innerHTML).not.toContain('data-x')
  })
})

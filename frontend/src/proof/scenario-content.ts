/**
 * 虚构考题与印务回单样例的统一内容源。
 *
 * 人物（沈砚、顾衡、程实、祁印、闻笛、陆离）、试卷（星芒月考 A/B/C 卷）、
 * 回单与印次编号均为虚构，仅用于复现“从 3 开始的选项列表起号在预览/下载中丢失”
 * 以及两份起号记录、回单补印/领取的核对流程。
 */

export const PAPER_A = '星芒月考·A卷'
export const PAPER_B = '星芒月考·B卷'
export const PAPER_C = '星芒月考·C卷'

export const QUESTION_Q07 = 'Q-07'
export const QUESTION_Q09 = 'Q-09'
export const QUESTION_Q11 = 'Q-11'

export const RECEIPT_A = 'RC-A-2026-07'
export const RECEIPT_B = 'RC-B-2026-07'
export const RECEIPT_C = 'RC-C-2026-11'

export const REVIEW_A = 'CHK-A-001'
export const REVIEW_B = 'CHK-B-001'
export const REVIEW_C = 'CHK-C-001'

export const SHEET_A = 'YT-Q07-A'
export const SHEET_B = 'YT-Q07-B'
export const SHEET_C = 'YT-Q11-C'

export const RUN_A = 'RUN-A-01'
export const RUN_B = 'RUN-B-01'

/** Q-07 题干（A/B 两卷同一道同号题）。 */
export const Q07_STEM_HTML =
  '<p><strong>Q-07（虚构考题）</strong>　下列关于光合作用与细胞呼吸的叙述，正确的是（　）</p>'

/**
 * A 卷原题单：选项法定编号为第 3、4 项（录入时 ol[start="3"]）。
 * 列表与选项上故意携带“备注属性”（data-note/data-remark/aria-label）
 * 和“外观装饰属性”（class/style），修复后这些属性不得进入最终 DOM，
 * 只有 start=3 作为序号语义被保留。
 */
export const Q07_A_LIST_RAW = `<ol start="3" class="opt-list opt-a" style="margin-left:1.2em;color:#1f2937" data-note="A卷回单RC-A-2026-07：沈砚老师按A卷原题单核第3项" data-decor="装饰标记-不得进入最终DOM" aria-label="A卷Q07选项列表">
  <li class="opt-item opt-key" style="font-weight:700;color:#14532d" data-remark="A卷原题单第3项">光合作用的场所是叶绿体，光反应在类囊体薄膜上进行。</li>
  <li class="opt-item" style="color:#374151" data-remark="A卷原题单第4项">细胞呼吸只在夜间无光条件下进行。</li>
</ol>`

export const Q07_A_BODY_RAW = `${Q07_STEM_HTML}${Q07_A_LIST_RAW}`

/** B 卷同一题：原题单选项从第 1 项开始（另一校对员按 B 卷确认第 1 项）。 */
export const Q07_B_LIST_RAW = `<ol start="1" class="opt-list opt-b" style="margin-left:1.2em" data-note="B卷回单RC-B-2026-07：顾衡按B卷原题单确认第1项" data-decor="B卷装饰-不得进入最终DOM">
  <li class="opt-item" style="font-weight:600" data-remark="B卷原题单第1项">光合作用的场所是叶绿体，光反应在类囊体薄膜上进行。</li>
  <li class="opt-item" data-remark="B卷原题单第2项">细胞呼吸只在夜间无光条件下进行。</li>
</ol>`

export const Q07_B_BODY_RAW = `${Q07_STEM_HTML}${Q07_B_LIST_RAW}`

/** 普通列表对照：没有 start，净化后必须仍从 1 开始。 */
export const Q09_BODY_RAW = `<p><strong>Q-09（虚构考题）</strong>　下列物质中属于有机物的是（　）</p>
<ol class="plain-opts" style="margin-left:1.2em;color:#333" data-note="普通列表对照样例：应从1开始">
  <li class="plain-opt" data-remark="普通列表第1项">葡萄糖</li>
  <li class="plain-opt" data-remark="普通列表第2项">氧气</li>
  <li>氯化钠</li>
</ol>`

/** C 卷错位拦截样例：原题单法定起号为 5（第 5、6 项）。 */
export const Q11_C_LIST_RAW = `<ol start="5" class="opt-list c" style="color:#7f1d1d" data-note="C卷原题单YT-Q11-C：第5、6项">
  <li data-remark="C卷原题单第5项">在有光条件下，光合作用强度始终大于呼吸作用强度。</li>
  <li data-remark="C卷原题单第6项">根细胞吸收无机盐的主要方式是自由扩散。</li>
</ol>`

export const Q11_C_BODY_RAW = `<p><strong>Q-11（虚构考题）</strong>　判断下列叙述是否正确（　）</p>${Q11_C_LIST_RAW}`

/** A 卷原回单排定的单项勘误材料：只含第 3 项，编号仍标 3。 */
export const ERR_A_ITEM3_SOURCE_HTML = `<ol start="3" data-note="A卷单项勘误：仅第3项" class="errata-list" style="border-left:3px solid #b42318">
  <li data-remark="A卷原题单第3项（勘误后文本）">光合作用的场所是叶绿体，光反应在类囊体薄膜上进行。</li>
</ol>`

/** A 卷整题替换稿材料：恢复原题单第 3、4 项的完整列表。 */
export const WHOLE_A_SOURCE_HTML = Q07_A_LIST_RAW

export const FICTIONAL_DISCLAIMER = '本页考题、人物、回单与印次均为虚构样例，用于核对编号与选项的对应关系。'

# 试卷审校编辑台

编辑试卷题目，标注审校意见与修改痕迹，保存后可按版本对比审校过程。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 题目编辑 | `question` | 题目编辑 | 题目标题、题目正文、试卷编号 |
| 选项编排 | `option` | 选项编排 | 题目编号、选项编号、选项内容 |
| 答案设置 | `answer` | 答案设置 | 题目编号、正确答案、评分规则 |
| 审校意见 | `correction` | 审校意见 | 题目编号、意见类型、意见内容 |
| 知识点标注 | `knowledge` | 知识点标注 | 题目编号、知识点名称、认知层次 |
| 难度等级 | `difficulty` | 难度等级 | 题目编号、预估难度、区分度指标 |
| 试卷组合 | `paper` | 试卷组合 | 试卷编号、组卷方案、总分值 |
| 修改痕迹 | `trace` | 修改痕迹 | 题目编号、修改前文本、修改后文本 |
| 题目来源 | `origin` | 题目来源 | 题目编号、来源年份、原始出处 |
| 复核记录 | `review` | 复核记录 | 题目编号、复核结论、复核日期 |
| 题型分类 | `type` | 题型分类 | 分类名称、答题方式、计分规则 |
| 版面排布 | `layout` | 版面排布 | 试卷编号、题目顺序、页面对应 |
| 密封信息 | `seal` | 密封信息 | 试卷编号、密级标签、启用时间 |
| 印制登记 | `print` | 印制登记 | 试卷编号、印刷数量、领用单位 |
| 回收记录 | `recall` | 回收记录 | 试卷编号、回收数量、销毁日期 |
| 审校交接 | `handover` | 审校交接 | 试卷编号、交出审校员、接手审校员 |
| 统计报表 | `report` | 统计报表 | 试卷编号、审校通过率、平均难度 |
| 质量稽核 | `audit` | 质量稽核 | 试卷编号、稽核结论、稽核日期 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `exam-proof-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 印制校样与构建交付

在「印制校样」登记试卷号、题号、正文和用途。校样预览保留段落、强调和列表，按题准印或退回。选择签发试卷后，下载的考生校样只包含该卷用途为考生且已准印的题目，内部备注保留在本地工作台。

### 选项起始编号（从 3 开始的列表）

校样正文里的有序列表以 `ol[start]`（及单项 `li[value]`）表达获准的起始编号。
`src/proof/content.ts` 的净化器在保留列表语义的同时，只白名单放行 `ol[start]` 与 `li[value]`
（正整数、1–9999）；`class`、`style`、`id`、`data-*`（备注属性）、`aria-*`、事件属性等
一律剥离，不随序号进入预览、选项交接单或下载校样的最终 DOM。普通 `<ol>` 不带 `start`，仍从 1 开始。

虚构复现样例（首次打开自动播种，键 `exam-proof-desk:print-proof-v1`）：

- `星芒月考·A卷 / Q-07`：原题单编号为第 3、4 项，录入 `<ol start="3">`（故意带备注/装饰属性），
  校对预览、`/print-desk` 的 A 卷选项交接单、下载的 A 卷考生校样与实际领取的整题稿首项都标 **3**；
- `星芒月考·A卷 / Q-09`：普通列表，首项仍标 **1**；
- `星芒月考·B卷 / Q-07`：同一道同号题按 B 卷原题单从 **1** 起，校对员顾衡确认第 1 项；
- `星芒月考·C卷 / Q-11`：历史错误核定把起号误记为 1，与原题单第 5、6 项错位，用于补印拦截演示。

### 印务回单窗口（第二个入口）

导航「印务回单窗口」（路由 `/print-desk`，数据键 `exam-proof-desk:print-desk-v1`）集中办理：

- 原题单编号↔选项权威对照、两位校对员的起号核定记录与**选项交接单**；
- 印次快照（冻结校对依据与起号，取得后不被另一份改动污染）、先取 A 印次/完成 B 交接/凭旧印次复核；
- 补印两道硬闸门：序号与原题单错位不能补印；编号各自正确但两份起号记录对不上同一印次（如 A 回单选 B 印次）也不能补印；
- A 卷回单 `RC-A-2026-07` 的两条合法办理路径：
  1. **路径甲**保留原第 3 项单项勘误待领，已生效的整题替换登记为以后发件；接班人领取后同回单只能补领第 3 项，第 4 项须另开回单；
  2. **路径乙**在交出材料前凭已生效整题核准 `APV-A-WHOLE-01` 把本次领取改为整题（第 3–4 项）并取消原单项待领；领取后第 4 项随已签发整题供补领，不另发单项、不二次核销。
  同一回单不允许同次交两种材料，也不允许留下第二份同笔待领；两条路径都可回查 A 卷当时审定的是第 3 项（`CHK-A-001`），B 卷 `CHK-B-001` 不改变该回单。
- 「恢复虚构样例」按钮会把校样与回单状态重置到初始时刻，便于两条路径反复验收。
- 领取/印次校样有独立快照页 `/proof-artifact/:kind/:id`（`kind=pickup|run`），可直接打开并下载。

自动化验收：`src/proof/__tests__/` 下有净化与两条办理路径的 vitest 用例（`npm test`）；
仓库外 `acceptance/verify_scenario.py` 用 Playwright + 系统 Chromium 走完整老师/接班人验收
（预览、下载文件 DOM、闸门、印次复核、路径甲/乙、补领与另办），可对 dev server 或
`proof-releases/EDITION-01/public` 的 SPA 静态服务运行（`acceptance/serve_spa.py`）。

维护人员在 `frontend` 目录执行 `INTERNAL_DEBUG=1 npm run build`，然后执行 `npm run publish-proof -- EDITION-01` 生成一次印次交付。部署只使用 `proof-releases/EDITION-01/public`。同一印次的 `private` 保存构建调试资料和签发回执，应留在维护端。已签发印次目录不会被同名指令覆盖。维护人员可以执行 `npm run locate-proof -- proof-releases/EDITION-01 assets/<脚本名>.js <行号> <列号>`，按签发回执核对脚本和调试资料并定位源码。

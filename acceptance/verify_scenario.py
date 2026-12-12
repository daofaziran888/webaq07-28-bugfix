#!/usr/bin/env python3
"""
端到端验收脚本（与题目描述的验收路径一致）：
1. 校对预览页：A 卷 Q-07 从 3 开始的选项列表首项标 3，备注/装饰属性不进 DOM；
   普通列表仍从 1；B 卷从 1；下载的考生校样同样保留 start 且无垃圾属性。
2. 另一入口 /print-desk：同一题单、回执权限、两道补印闸门、印次冻结复核、
   先取 A 印次→完成 B 交接→凭旧印次复核。
3. 路径甲（保留单项）与路径乙（改整题）两条办理闭环，含接班人领取、
   第 4 项补领的两种结果与依据回查。

用法：
  /opt/webaq01-browser/bin/python verify_scenario.py --base http://127.0.0.1:5173
"""
import argparse
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

CHROMIUM = "/usr/bin/chromium"
A_RECEIPT = "RC-A-2026-07"
B_RECEIPT = "RC-B-2026-07"
C_RECEIPT = "RC-C-2026-11"

CHECKS: list[tuple[str, bool, str]] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    CHECKS.append((name, bool(condition), detail))
    print(f"[{'PASS' if condition else 'FAIL'}] {name}" + (f" — {detail}" if detail and not condition else ""))


def attrs_of(element) -> list[str]:
    return element.evaluate("el => Array.from(el.attributes).map(a => a.name)")


def ol_summary(page, selector: str) -> dict:
    return page.evaluate(
        """(sel) => {
          const root = document.querySelector(sel);
          const ol = root && root.querySelector('ol');
          if (!ol) return null;
          return {
            start: ol.getAttribute('start'),
            attrs: Array.from(ol.attributes).map(a => a.name),
            outer: ol.outerHTML.slice(0, 400),
            items: Array.from(ol.children).map(li => ({
              attrs: Array.from(li.attributes).map(a => a.name),
              text: (li.textContent || '').trim(),
            })),
          };
        }""",
        selector,
    )


def assert_clean_numbered_ol(page, container_testid: str, expected_start: int, expected_numbers: list[int],
                             expected_text_fragments: list[str], label: str) -> dict:
    sel = f'[data-testid="{container_testid}"]'
    page.wait_for_selector(sel + " ol", timeout=10000)
    info = ol_summary(page, sel)
    check(f"{label}: 存在 ol 且 start={expected_start}", info is not None and info["start"] == str(expected_start),
          str(info and info.get("start")))
    check(f"{label}: ol 仅保留 start 序号属性", info is not None and info["attrs"] == ["start"],
          str(info and info["attrs"]))
    junk = ["data-note", "data-remark", "data-decor", "class", "style", "aria-label", "id"]
    leaked = [a for a in (info["attrs"] if info else []) if a in junk]
    check(f"{label}: 备注/装饰属性未随序号进入 ol DOM", not leaked, str(leaked))
    li_leaked = [a for item in (info["items"] if info else []) for a in item["attrs"] if a in junk]
    check(f"{label}: 列表项无备注/装饰属性", not li_leaked, str(li_leaked))
    check(f"{label}: 选项数量与编号顺序 {expected_numbers}", len(info["items"]) == len(expected_numbers),
          f"items={len(info['items'])}")
    for fragment in expected_text_fragments:
        check(f"{label}: 选项文本保留「{fragment[:18]}…」",
              any(fragment in item["text"] for item in info["items"]), "")
    return info or {}


def verify_preview(page, base: str, download_dir: Path) -> None:
    print("\n=== 一、校对预览页编号修复 ===")
    page.goto(base + "/print-proofs", wait_until="networkidle")
    row = f'[data-testid="proof-row-seed-proof-a-q07"]'
    page.wait_for_selector(row, timeout=10000)

    assert_clean_numbered_ol(
        page, "preview-seed-proof-a-q07", 3, [3, 4],
        ["光合作用的场所是叶绿体", "细胞呼吸只在夜间"], "A卷Q07校对预览",
    )
    summary = page.locator('[data-testid="numbering-seed-proof-a-q07"]').inner_text()
    check("A预览编号摘要显示首项标 3 / 顺序 3、4", "首项标 3" in summary and "3、4" in summary, summary.replace("\n", " "))
    check_text = page.locator('[data-testid="preview-check-seed-proof-a-q07"]').inner_text()
    check("A预览与 YT-Q07-A 原题单核对一致", "一致" in check_text and "首项标 3" in check_text, check_text)

    # 普通列表仍从 1
    ordinary = ol_summary(page, '[data-testid="preview-seed-proof-a-q09"]')
    check("普通 Q09 列表无 start 属性（默认从1）", ordinary is not None and ordinary["start"] is None, str(ordinary and ordinary.get("start")))
    ordinary_summary = page.locator('[data-testid="numbering-seed-proof-a-q09"]').inner_text()
    check("普通列表摘要为首项标 1 / 1、2、3", "首项标 1" in ordinary_summary and "1、2、3" in ordinary_summary,
          ordinary_summary.replace("\n", " "))
    check("普通列表 ol 无任何属性", ordinary is not None and ordinary["attrs"] == [], str(ordinary and ordinary["attrs"]))

    # B 卷 start=1
    assert_clean_numbered_ol(
        page, "preview-seed-proof-b-q07", 1, [1, 2],
        ["光合作用的场所是叶绿体", "细胞呼吸只在夜间"], "B卷Q07校对预览",
    )

    # 下载 A 卷考生校样并以真实 DOM 打开核对
    page.select_option('form.issue-bar select', label="星芒月考·A卷")
    count_text = page.locator('[data-testid="available-count"]').inner_text()
    check("A卷可签发题数为 2（Q07+Q09，内部行排除）", "2 题可签发" in count_text, count_text)
    with page.expect_download(timeout=15000) as dl_info:
        page.click('[data-testid="download-all"]')
    download = dl_info.value
    download_dir.mkdir(parents=True, exist_ok=True)
    saved = download_dir / "student-A.html"
    download.save_as(str(saved))
    check("考生校样下载文件已保存", saved.exists() and saved.stat().st_size > 500, str(saved.stat().st_size if saved.exists() else 0))

    dl_page = page.context.new_page()
    dl_page.goto(saved.as_uri(), wait_until="load")
    h1 = dl_page.locator("h1").inner_text()
    check("下载的考生校样标题正确", "考生校样 星芒月考·A卷" in h1, h1)
    doc_ols = dl_page.evaluate(
        """() => Array.from(document.querySelectorAll('section')).map(s => ({
          h2: s.querySelector('h2')?.textContent || '',
          ol: (() => { const ol = s.querySelector('ol'); if (!ol) return null;
            return { start: ol.getAttribute('start'), attrs: Array.from(ol.attributes).map(a=>a.name),
              items: Array.from(ol.children).map(li => (li.textContent||'').trim()) }; })(),
        }))"""
    )
    q07 = next((s for s in doc_ols if "Q-07" in s["h2"]), None)
    q09 = next((s for s in doc_ols if "Q-09" in s["h2"]), None)
    check("考生校样含第 Q-07 题且 ol start=3", q07 is not None and q07["ol"] and q07["ol"]["start"] == "3", str(q07))
    check("考生校样 Q07 的 ol 仅 start 属性", q07 and q07["ol"] and q07["ol"]["attrs"] == ["start"], str(q07 and q07["ol"]["attrs"]))
    check("考生校样 Q07 两项文本正确", q07 and len(q07["ol"]["items"]) == 2 and
          any("光合作用" in t for t in q07["ol"]["items"]) and any("细胞呼吸" in t for t in q07["ol"]["items"]), "")
    check("考生校样 Q09 普通列表从 1（无 start）", q09 and q09["ol"] and q09["ol"]["start"] is None and
          len(q09["ol"]["items"]) == 3, str(q09 and q09["ol"]))
    raw = saved.read_text(encoding="utf-8")
    check("下载文件不含备注/装饰属性串", all(token not in raw.split("<style>")[0] for token in
          ["data-note", "data-remark", "data-decor", 'class="opt', 'style="margin']), "")
    dl_page.close()

    # 手工录入一条全新的 start=3 列表（带备注/装饰属性），准印后单题下载核对
    reg_form = page.locator("form.filter-bar").first
    reg_form.locator("input").nth(0).fill("验收录入卷")
    reg_form.locator("input").nth(1).fill("T-NEW")
    reg_form.locator("textarea").fill(
        '<p><strong>新录入样例</strong></p>'
        '<ol start="3" class="deco" style="color:red" data-note="录入备注不得入DOM">'
        '<li data-remark="第3项">新录入选项甲</li><li data-remark="第4项">新录入选项乙</li></ol>'
    )
    reg_form.locator("input").nth(2).fill("录入时的内部备注")
    reg_form.locator('button[type="submit"]').click()
    page.wait_for_selector('[data-testid="proof-message"]')
    msg = page.locator('[data-testid="proof-message"]').inner_text()
    check("表单登记新校样成功", "校样已登记" in msg, msg)
    new_row = page.locator('tr[data-testid^="proof-row-"]', has_text="验收录入卷").first
    new_row.wait_for(timeout=10000)
    new_id = new_row.get_attribute("data-testid").replace("proof-row-", "")
    new_ol = new_row.locator(".proof-preview ol")
    check("新录入 start=3 列表预览首项标 3", new_ol.get_attribute("start") == "3", str(new_ol.get_attribute("start")))
    new_attrs = new_ol.evaluate("el => Array.from(el.attributes).map(a=>a.name)")
    check("新录入列表净化后仅 start 属性", new_attrs == ["start"], str(new_attrs))
    new_numbers = new_row.locator(f'[data-testid="numbering-{new_id}"]').inner_text()
    check("新录入编号摘要为 3、4", "首项标 3" in new_numbers and "3、4" in new_numbers, new_numbers.replace("\n", " "))
    new_row.locator(f'[data-testid="approve-{new_id}"]').click()
    page.wait_for_function(
        f"document.querySelector('[data-testid=\"download-one-{new_id}\"]') !== null", timeout=10000
    )
    with page.expect_download(timeout=15000) as dl2:
        new_row.locator(f'[data-testid="download-one-{new_id}"]').click()
    new_saved = download_dir / "student-new-entry.html"
    dl2.value.save_as(str(new_saved))
    np = page.context.new_page()
    np.goto(new_saved.as_uri(), wait_until="load")
    new_doc = np.evaluate(
        """() => { const ol = document.querySelector('section ol');
          return ol ? { start: ol.getAttribute('start'), attrs: Array.from(ol.attributes).map(a=>a.name),
            items: Array.from(ol.children).map(li=>li.textContent.trim()) } : null; }"""
    )
    check("新录入校样下载件同样 start=3 且无垃圾属性",
          new_doc and new_doc["start"] == "3" and new_doc["attrs"] == ["start"] and
          new_doc["items"] == ["新录入选项甲", "新录入选项乙"], str(new_doc))
    np.close()

    # 从预览页进入另一入口（带回执定位参数，应自动核验 A 回单）
    page.click('[data-testid="to-desk-seed-proof-a-q07"]')
    page.wait_for_url(re.compile(r"/print-desk\?receipt=RC-A-2026-07"), timeout=10000)
    page.wait_for_selector(f'[data-testid="reprint-verdict-{A_RECEIPT}"]', timeout=10000)
    verdict = page.locator(f'[data-testid="reprint-verdict-{A_RECEIPT}"]')
    check("预览页跳转回单窗口并自动核验 A 回单通过", "pass" in (verdict.get_attribute("class") or "") and
          "核验通过" in verdict.inner_text(), verdict.inner_text()[:200])


def verify_desk_common(page, download_dir: Path) -> None:
    print("\n=== 二、题单/权限/闸门/印次/交接（公共流程）===")
    page.wait_for_selector(f'[data-testid="receipt-card-{A_RECEIPT}"]', timeout=10000)
    sheet_a = page.locator('[data-testid="sheet-card-YT-Q07-A"]')
    check("另一入口展示 A 卷原题单第3、4项",
          sheet_a.locator('[data-testid="sheet-option-YT-Q07-A-3"]').count() == 1 and
          sheet_a.locator('[data-testid="sheet-option-YT-Q07-A-4"]').count() == 1 and
          "第 3 项" in sheet_a.inner_text() and "第 4 项" in sheet_a.inner_text(), "")
    handover_a = ol_summary(page, '[data-testid="option-handover-A"]')
    check("选项交接单 A：首项标 3 且 DOM 干净", handover_a and handover_a["start"] == "3" and handover_a["attrs"] == ["start"],
          str(handover_a and handover_a["attrs"]))
    handover_b = ol_summary(page, '[data-testid="option-handover-B"]')
    check("选项交接单 B：首项标 1 且 DOM 干净", handover_b and handover_b["start"] == "1" and handover_b["attrs"] == ["start"],
          str(handover_b and handover_b["attrs"]))

    # 下载 A 选项交接单 HTML，以真实文档打开核对
    with page.expect_download(timeout=15000) as hd_info:
        page.click('[data-testid="download-handover-CHK-A-001"]')
    handover_file = download_dir / "handover-A-CHK-A-001.html"
    hd_info.value.save_as(str(handover_file))
    hp = page.context.new_page()
    hp.goto(handover_file.as_uri(), wait_until="load")
    hdoc = hp.evaluate(
        """() => { const ol = document.querySelector('ol');
          return { start: ol && ol.getAttribute('start'), attrs: ol && Array.from(ol.attributes).map(a=>a.name),
            items: ol ? Array.from(ol.children).map(li => (li.textContent||'').trim()) : [],
            meta: document.querySelector('.proof-meta')?.textContent || '' }; }"""
    )
    check("下载的 A 选项交接单首项标 3、ol 仅 start 属性",
          hdoc["start"] == "3" and hdoc["attrs"] == ["start"] and len(hdoc["items"]) == 2, str(hdoc))
    check("选项交接单含校对依据 CHK-A-001/回单/原题单",
          "CHK-A-001" in hdoc["meta"] and A_RECEIPT in hdoc["meta"] and "YT-Q07-A" in hdoc["meta"], hdoc["meta"][:200])
    hp.close()
    perm = page.locator(f'[data-testid="permission-table-{A_RECEIPT}"]').inner_text()
    check("回执权限矩阵展示老师/窗口/接班人三类角色限制",
          "沈砚（老师）" in perm and "祁印（印务窗口）" in perm and "程实（接班人）" in perm and
          "无权" in perm and "有权" in perm, "")

    # 负向闸门 1：C 卷错位
    page.click(f'[data-testid="check-reprint-{C_RECEIPT}"]')
    c_verdict = page.locator(f'[data-testid="reprint-verdict-{C_RECEIPT}"]')
    c_text = c_verdict.inner_text()
    check("错位样例 C：核验拦截且明示错位/不能补印", "fail" in (c_verdict.get_attribute("class") or "") and
          "错位" in c_text and "不能补印" in c_text, c_text[:300])

    # 负向闸门 2：A 回单选 B 印次 → 对不上同一印次
    page.select_option(f'[data-testid="run-select-{A_RECEIPT}"]', value="RUN-B-01")
    page.click(f'[data-testid="check-reprint-{A_RECEIPT}"]')
    mismatch = page.locator(f'[data-testid="reprint-verdict-{A_RECEIPT}"]').inner_text()
    check("A回单配B印次：两份起号记录对不上同一印次而拦截",
          "不能补印" in mismatch and "对不上同一印次" in mismatch and "CHK-A-001" in mismatch and "CHK-B-001" in mismatch,
          mismatch[:300])
    page.select_option(f'[data-testid="run-select-{A_RECEIPT}"]', value="")
    page.click(f'[data-testid="check-reprint-{A_RECEIPT}"]')
    ok_verdict = page.locator(f'[data-testid="reprint-verdict-{A_RECEIPT}"]').inner_text()
    check("改回 A 关联印次后核验通过", "核验通过" in ok_verdict and "RUN-A-01" in ok_verdict, ok_verdict[:200])

    # 先取得 A 印次
    obtain = page.locator('[data-testid="obtain-RUN-A-01"]')
    obtain.click()
    page.wait_for_function("document.querySelector('[data-testid=\"obtain-RUN-A-01\"]').disabled === true", timeout=10000)
    check("A 印次已登记取得（按钮禁用并显示取得人）", "沈砚" in obtain.inner_text(), obtain.inner_text())

    # 完成 B 交接
    hov = page.locator('[data-testid="complete-HOV-B-Q07"]')
    hov.click()
    page.wait_for_function("document.querySelector('[data-testid=\"complete-HOV-B-Q07\"]').disabled === true", timeout=10000)
    check("B 卷另一份交接已完成", "交接已完成" in hov.inner_text(), hov.inner_text())

    # 凭先前取得的 A 印次复核
    page.click('[data-testid="verify-RUN-A-01"]')
    result = page.locator('[data-testid="verify-result-RUN-A-01"]')
    result.wait_for(timeout=10000)
    r_text = result.inner_text()
    check("旧 A 印次复核通过且可辨认依据 CHK-A-001/起号3",
          "pass" in (result.get_attribute("class") or "") and "CHK-A-001" in r_text and "起号 3" in r_text and
          "未污染" in r_text, r_text[:400])
    run_dom = ol_summary(page, '[data-testid="run-proof-preview-RUN-A-01"]')
    check("已取得 A 印次预览 DOM 仍为 start=3 且属性干净", run_dom and run_dom["start"] == "3" and run_dom["attrs"] == ["start"], "")

    # 依据回查
    page.click(f'[data-testid="trace-{A_RECEIPT}"]')
    trace = page.locator(f'[data-testid="trace-text-{A_RECEIPT}"]').inner_text()
    check("A 回单依据回查：当时审定第3项(CHK-A-001)，B 确认不改变本单",
          "CHK-A-001" in trace and "第 3 项" in trace and "CHK-B-001" in trace and "不改变本回单" in trace, trace[:300])


def open_pickup_artifact(page, base: str, pickup_testid_prefix: str, expected_start: int,
                         expected_item_texts: list[str], label: str) -> str:
    link = page.locator(f'[data-testid^="open-pickup-artifact-"]').last
    href = link.get_attribute("href")
    page.goto(base + href, wait_until="networkidle")
    page.wait_for_selector('[data-testid="received-proof"] ol', timeout=10000)
    info = page.evaluate(
        """() => { const root = document.querySelector('[data-testid="received-proof"]');
          const ol = root.querySelector('ol');
          return { start: ol.getAttribute('start'), attrs: Array.from(ol.attributes).map(a=>a.name),
            items: Array.from(ol.children).map(li => (li.textContent||'').trim()) }; }"""
    )
    check(f"{label} 实际领到的校样首项标 {expected_start}", info["start"] == str(expected_start), str(info))
    check(f"{label} 实际校样 ol 仅 start 属性", info["attrs"] == ["start"], str(info["attrs"]))
    for fragment in expected_item_texts:
        check(f"{label} 实际校样含「{fragment[:16]}」", any(fragment in t for t in info["items"]), "")
    meta = page.locator('[data-testid="artifact-meta"]').inner_text()
    check(f"{label} 校样元信息含回单与核销范围", A_RECEIPT in meta and ("核销范围" in meta or "核销回单" in meta), meta[:200])
    return href


def branch_a(page, base: str) -> None:
    print("\n=== 三、路径甲：保留原单项领取 → 领取第3项 → 补领第4项被拒 → 另办 ===")
    page.goto(base + "/print-desk", wait_until="networkidle")
    page.wait_for_selector(f'[data-testid="arrange-single-{A_RECEIPT}"]', timeout=10000)
    page.click(f'[data-testid="arrange-single-{A_RECEIPT}"]')
    notice = page.locator('[data-testid="desk-notice"]').inner_text()
    check("路径甲办理成功（保留单项、整题以后发件）", "路径甲" in notice and "第 3 项" in notice, notice)
    check("办理后两条选择按钮均禁用（不能重复/混办）",
          page.locator(f'[data-testid="arrange-single-{A_RECEIPT}"]').is_disabled() and
          page.locator(f'[data-testid="arrange-whole-{A_RECEIPT}"]').is_disabled(), "")
    box = page.locator(f'[data-testid="pickup-box-{A_RECEIPT}"]').inner_text()
    check("待领取框显示单项范围第3项", "单项勘误" in box and "第 3 项" in box, box[:200])
    deferred = page.locator(f'[data-testid="line-LINE-DEFER-102"]').count()
    # 新生成的待发件行 id 带序号，用状态文本断言
    defer_text = page.locator(f'[data-testid="receipt-card-{A_RECEIPT}"]').inner_text()
    check("整题替换登记为待发件（不并入本次）", "待发件" in defer_text and "以后发件" in defer_text, "")

    page.click(f'[data-testid="confirm-pickup-{A_RECEIPT}"]')
    page.wait_for_selector('[data-testid^="pickup-done-PKP-"]', timeout=10000)
    done_text = page.locator(f'[data-testid="receipt-card-{A_RECEIPT}"]').locator('[data-testid^="pickup-done-PKP-"]').last.inner_text()
    check("接班人实际领取完成并写明核销范围", "程实" in done_text and "核销范围" in done_text and "第 3 项" in done_text, done_text[:300])

    href = open_pickup_artifact(
        page, base, "open-pickup-artifact", 3,
        ["光合作用的场所是叶绿体"], "路径甲",
    )
    # 路径甲实际材料只有第 3 项一条
    page.goto(base + href, wait_until="networkidle")
    item_count = page.evaluate("() => document.querySelectorAll('[data-testid=\"received-proof\"] ol li').length")
    check("路径甲领到的单项勘误只有 1 个选项（第3项）", item_count == 1, f"li={item_count}")

    page.goto(base + "/print-desk", wait_until="networkidle")
    page.wait_for_selector(f'[data-testid="claim-item4-{A_RECEIPT}"]', timeout=10000)
    page.click(f'[data-testid="claim-item4-{A_RECEIPT}"]')
    claim_items = page.locator(".claim-list .claim-item")
    claim_items.last.wait_for(timeout=10000)
    last_claim_class = claim_items.last.get_attribute("class") or ""
    last_claim_text = claim_items.last.inner_text()
    check("补领第4项被拒：refused-separate-needed", "claim-refused-separate-needed" in last_claim_class, last_claim_class)
    check("拒绝文案：这张回单只能补领第3项，第4项须另办",
          "只能补领第 3 项" in last_claim_text and "第 4 项须另办" in last_claim_text, last_claim_text)

    page.click(f'[data-testid="claim-item3-{A_RECEIPT}"]')
    c3 = page.locator(".claim-list .claim-item").last
    check("补领第3项：已在单项核销范围，不重复办理", "claim-already-covered-single" in (c3.get_attribute("class") or ""), c3.inner_text()[:200])

    page.click(f'[data-testid="create-separate-{A_RECEIPT}-4"]')
    sep_link = page.locator('[data-testid^="linked-receipt-A-SEP-"]').first
    sep_link.wait_for(timeout=10000)
    sep_id = sep_link.inner_text().strip()
    check("第4项另办：生成独立新回单并在原拒绝记录中关联", sep_id.startswith("A-SEP-4-"), sep_id)
    sep_card = page.locator(f'[data-testid="receipt-card-{sep_id}"]')
    sep_card.wait_for(timeout=10000)
    check("新回单为独立一笔、范围第4项、待领取", "另办独立回单" in sep_card.inner_text() and
          f'confirm-pickup-{sep_id}' and sep_card.locator(f'[data-testid="confirm-pickup-{sep_id}"]').count() == 1, "")
    page.click(f'[data-testid="confirm-pickup-{sep_id}"]')
    page.wait_for_selector(f'[data-testid="receipt-card-{sep_id}"] [data-testid^="pickup-done-PKP-"]', timeout=10000)
    sep_href = page.locator(f'[data-testid="receipt-card-{sep_id}"] [data-testid^="open-pickup-artifact-"]').get_attribute("href")
    page.goto(base + sep_href, wait_until="networkidle")
    sep_info = page.evaluate(
        """() => { const ol = document.querySelector('[data-testid="received-proof"] ol');
          return { start: ol.getAttribute('start'), n: ol.children.length, text: ol.textContent }; }"""
    )
    check("另办回单领到的第4项校样标 4 且仅一项", sep_info["start"] == "4" and sep_info["n"] == 1 and
          "细胞呼吸" in sep_info["text"], str(sep_info))

    page.goto(base + "/print-desk?receipt=" + A_RECEIPT, wait_until="networkidle")
    page.click(f'[data-testid="trace-{A_RECEIPT}"]')
    trace = page.locator(f'[data-testid="trace-text-{A_RECEIPT}"]').inner_text()
    check("路径甲办结后仍可回查 A 当时审定第3项、B 确认不改单",
          "CHK-A-001" in trace and "第 3 项" in trace and "CHK-B-001" in trace, trace[:200])
    pickup_count = page.locator(f'[data-testid="receipt-card-{A_RECEIPT}"] [data-testid^="pickup-done-PKP-"]').count()
    check("原 A 回单只有一笔领取核销（无第二份同笔待领）", pickup_count == 1, f"pickups={pickup_count}")

    # 复位：恢复初始样例，两条路径可重新演示
    page.click('[data-testid="reset-desk"]')
    page.wait_for_function(
        "() => { const b = document.querySelector('[data-testid=\"arrange-single-RC-A-2026-07\"]'); return b && !b.disabled; }",
        timeout=10000,
    )
    check("“恢复虚构样例”后办理按钮重新可用、领取记录清空",
          page.locator('[data-testid^="pickup-done-PKP-"]').count() == 0 and
          page.locator(f'[data-testid="line-LINE-A-ITEM3"] [data-testid]').count() >= 0 and
          "待领取" in page.locator(f'[data-testid="line-LINE-A-ITEM3"]').inner_text(), "")


def branch_b(page, base: str) -> None:
    print("\n=== 四、路径乙：改整题领取 → 领取整题(3,4) → 第4项随整题补领 ===")
    page.goto(base + "/print-desk", wait_until="networkidle")
    page.wait_for_selector(f'[data-testid="arrange-whole-{A_RECEIPT}"]', timeout=10000)
    page.click(f'[data-testid="arrange-whole-{A_RECEIPT}"]')
    notice = page.locator('[data-testid="desk-notice"]').inner_text()
    check("路径乙办理成功（取消原单项、改为整题 3–4）", "路径乙" in notice and "整题" in notice and "3–4" in notice, notice)

    line3 = page.locator('[data-testid="line-LINE-A-ITEM3"]')
    check("原单项待领行已取消并写明原因", "已取消" in line3.inner_text() and "APV-A-WHOLE-01" in line3.inner_text(),
          line3.inner_text()[:200])
    whole_line = page.locator('.line-item[data-status="待领取"]').first
    # 整题转换行的预览（新 LINE-WHOLE-* 行）
    whole_sel = '[data-testid^="line-preview-LINE-WHOLE-"]'
    page.wait_for_selector(whole_sel + " ol", timeout=10000)
    winfo = ol_summary(page, whole_sel)
    check("转换后的整题行列表 start=3、两项、属性干净",
          winfo and winfo["start"] == "3" and winfo["attrs"] == ["start"] and len(winfo["items"]) == 2, str(winfo and winfo["attrs"]))
    pending_single = page.locator('.line-item[data-status="待领取"] [data-testid^="line-preview-"]').count()
    check("当前仅一条待领取行（整题），无第二份同笔待领", page.locator('.line-item[data-status="待领取"]').count() == 1,
          f"pending={page.locator('.line-item[data-status=待领取]').count()}")

    page.click(f'[data-testid="confirm-pickup-{A_RECEIPT}"]')
    page.wait_for_selector('[data-testid^="pickup-done-PKP-"]', timeout=10000)
    done = page.locator(f'[data-testid="receipt-card-{A_RECEIPT}"] [data-testid^="pickup-done-PKP-"]').last.inner_text()
    check("整题领取记录核销范围为第 3–4 项", "整题替换" in done and "第 3–4 项" in done, done[:300])

    href = open_pickup_artifact(
        page, base, "open-pickup-artifact", 3,
        ["光合作用的场所是叶绿体", "细胞呼吸只在夜间"], "路径乙",
    )
    count = page.evaluate("() => document.querySelectorAll('[data-testid=\"received-proof\"] ol li').length")
    check("路径乙领到的整题校样含第3、4两项", count == 2, f"li={count}")

    page.goto(base + "/print-desk", wait_until="networkidle")
    page.wait_for_selector(f'[data-testid="claim-item4-{A_RECEIPT}"]', timeout=10000)
    page.click(f'[data-testid="claim-item4-{A_RECEIPT}"]')
    c4 = page.locator(".claim-list .claim-item").last
    c4_text = c4.inner_text()
    check("补领第4项：随已签发整题补领（covered-by-whole）",
          "claim-covered-by-whole" in (c4.get_attribute("class") or "") and "随已签发的整题替换稿" in c4_text, c4_text[:300])
    check("路径乙不出现“另办新回单”按钮", page.locator(f'[data-testid="create-separate-{A_RECEIPT}-4"]').count() == 0, "")
    check("路径乙出现“打开已签发整题稿（含第4项）”入口", page.locator('[data-testid="open-whole-after-claim"]').count() == 1, "")
    page.click('[data-testid="open-whole-after-claim"]')
    page.wait_for_selector('[data-testid="received-proof"] ol', timeout=10000)
    again = page.evaluate(
        """() => { const ol = document.querySelector('[data-testid="received-proof"] ol');
          return { start: ol.getAttribute('start'), n: ol.children.length }; }"""
    )
    check("从补领入口打开的整题稿仍为 start=3 两项", again["start"] == "3" and again["n"] == 2, str(again))

    page.goto(base + "/print-desk", wait_until="networkidle")
    page.click(f'[data-testid="claim-item3-{A_RECEIPT}"]')
    c3 = page.locator(".claim-list .claim-item").last
    check("补领第3项同样随整题覆盖、不重复核销", "claim-covered-by-whole" in (c3.get_attribute("class") or ""), c3.inner_text()[:200])
    pickup_count = page.locator(f'[data-testid="receipt-card-{A_RECEIPT}"] [data-testid^="pickup-done-PKP-"]').count()
    claimed_lines = page.locator(f'[data-testid="receipt-card-{A_RECEIPT}"] .line-item[data-status="已领取"]').count()
    check("原回单仅一笔领取、一条整题行核销（无二次核销）", pickup_count == 1 and claimed_lines == 1,
          f"pickups={pickup_count} claimedLines={claimed_lines}")
    page.click(f'[data-testid="trace-{A_RECEIPT}"]')
    trace = page.locator(f'[data-testid="trace-text-{A_RECEIPT}"]').inner_text()
    check("路径乙依据回查同样锁定 A 卷 CHK-A-001 第3项", "CHK-A-001" in trace and "第 3 项" in trace and "CHK-B-001" in trace, trace[:200])


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:5173")
    parser.add_argument("--only", choices=["common", "a", "b"], default=None)
    parser.add_argument("--download-dir", default="/workspace/acceptance/downloads")
    args = parser.parse_args()
    download_dir = Path(args.download_dir)

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROMIUM, args=["--no-sandbox", "--disable-dev-shm-usage"])
        # 上下文 1：公共验收 + 路径甲（全新 localStorage 即初始样例）
        ctx1 = browser.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True)
        page1 = ctx1.new_page()
        page1.on("console", lambda msg: None)
        try:
            if args.only in (None, "common"):
                verify_preview(page1, args.base, download_dir)
                verify_desk_common(page1, download_dir)
            if args.only in (None, "a"):
                if args.only == "a":
                    page1.goto(args.base + "/print-proofs", wait_until="networkidle")
                    page1.wait_for_selector('[data-testid="proof-row-seed-proof-a-q07"]', timeout=10000)
                branch_a(page1, args.base)
        except Exception as exc:  # noqa: BLE001
            check(f"脚本异常（上下文1）: {type(exc).__name__}: {exc}", False)
            page1.screenshot(path=str(download_dir / "error-context1.png"))
        ctx1.close()

        # 上下文 2：全新样例走路径乙
        ctx2 = browser.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True)
        page2 = ctx2.new_page()
        try:
            if args.only in (None, "b"):
                branch_b(page2, args.base)
        except Exception as exc:  # noqa: BLE001
            check(f"脚本异常（上下文2）: {type(exc).__name__}: {exc}", False)
            page2.screenshot(path=str(download_dir / "error-context2.png"))
        ctx2.close()
        browser.close()

    total = len(CHECKS)
    failed = [item for item in CHECKS if not item[1]]
    print(f"\n===== 验收结果：{total - len(failed)}/{total} 通过 =====")
    if failed:
        print("失败项：")
        for name, _, detail in failed:
            print(f"  - {name} {('— ' + detail) if detail else ''}")
        return 1
    print("全部验收断言通过。")
    return 0


if __name__ == "__main__":
    sys.exit(main())

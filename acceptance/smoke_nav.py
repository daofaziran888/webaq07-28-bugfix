#!/usr/bin/env python3
"""应用外壳导航与控制台错误冒烟（dev 或发布静态服务均可）。"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173"
errors: list[str] = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    page = b.new_page(viewport={"width": 1440, "height": 900})
    page.on("console", lambda msg: errors.append(f"console.{msg.type}: {msg.text}") if msg.type == "error" else None)
    page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))

    page.goto(BASE + "/", wait_until="networkidle")
    page.wait_for_selector(".nav-list")
    nav = page.locator(".nav-item", has_text="印务回单窗口")
    assert nav.count() == 1, "nav item missing"
    nav.click()
    page.wait_for_url("**/print-desk", timeout=10000)
    page.wait_for_selector('[data-testid="receipt-card-RC-A-2026-07"]')
    print("nav -> /print-desk OK; panels:",
          page.locator('[data-testid="sheet-panel"],[data-testid="review-panel"],[data-testid="run-panel"],[data-testid="receipt-panel"],[data-testid="event-panel"]').count())

    page.locator(".nav-item", has_text="印制校样").click()
    page.wait_for_url("**/print-proofs", timeout=10000)
    page.wait_for_selector('[data-testid="preview-seed-proof-a-q07"]')
    print("nav -> /print-proofs OK; A start =",
          page.get_attribute('[data-testid="preview-seed-proof-a-q07"] ol', "start"))

    # 直接深链到独立校样页（SPA 回退由服务器/路由处理）
    page.goto(BASE + "/print-desk", wait_until="networkidle")
    page.click('[data-testid="arrange-whole-RC-A-2026-07"]')
    page.click('[data-testid="confirm-pickup-RC-A-2026-07"]')
    page.wait_for_selector('[data-testid^="open-pickup-artifact-PKP-"]')
    href = page.locator('[data-testid^="open-pickup-artifact-PKP-"]').first.get_attribute("href")
    page.goto(BASE + href, wait_until="networkidle")
    page.wait_for_selector('[data-testid="received-proof"]')
    print("artifact route OK:", href)

    # 第二个 HTML 入口（现场简报）仍可渲染白名单列表逻辑
    page.goto(BASE + "/desk.html", wait_until="networkidle")
    page.wait_for_selector("#published")
    page.fill("#draft", "<p>简报</p><ol><li>x</li></ol><script>console.log(1)</script>")
    page.click("#save")
    print("desk.html bulletin OK; article text:", page.locator("#published").inner_text()[:40].replace("\n", " "))

    b.close()

real_errors = [e for e in errors if "favicon" not in e]
if real_errors:
    print("CONSOLE/PAGE ERRORS:")
    for e in real_errors:
        print(" -", e)
    sys.exit(1)
print("NO CONSOLE/PAGE ERRORS")

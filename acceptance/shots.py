#!/usr/bin/env python3
"""截图人工核对：预览编号标记、回单窗口、两条路径领到的校样。"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173"
OUT = Path("/workspace/acceptance/shots")
OUT.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1440, "height": 1400}, accept_downloads=True)
    page = ctx.new_page()

    page.goto(BASE + "/print-proofs", wait_until="networkidle")
    page.wait_for_selector('[data-testid="proof-row-seed-proof-a-q07"]')
    page.screenshot(path=str(OUT / "01-print-proofs.png"), full_page=True)
    page.locator('[data-testid="proof-row-seed-proof-a-q07"]').screenshot(path=str(OUT / "02-a-q07-preview-row.png"))

    page.goto(BASE + "/print-desk", wait_until="networkidle")
    page.wait_for_selector('[data-testid="review-panel"]')
    page.locator('[data-testid="review-panel"]').screenshot(path=str(OUT / "03-option-handovers.png"))
    page.locator('[data-testid="receipt-card-RC-A-2026-07"]').screenshot(path=str(OUT / "04-a-receipt-initial.png"))

    # 路径乙：改整题 → 领取 → 实际校样
    page.click('[data-testid="arrange-whole-RC-A-2026-07"]')
    page.wait_for_selector('[data-testid="pickup-box-RC-A-2026-07"]')
    page.click('[data-testid="confirm-pickup-RC-A-2026-07"]')
    page.wait_for_selector('[data-testid^="pickup-done-PKP-"]')
    href = page.locator('[data-testid^="open-pickup-artifact-"]').last.get_attribute("href")
    page.goto(BASE + href, wait_until="networkidle")
    page.wait_for_selector('[data-testid="received-proof"] ol')
    page.screenshot(path=str(OUT / "05-received-whole-pathB.png"), full_page=True)

    # 全新上下文走路径甲，截单项校样
    ctx2 = b.new_context(viewport={"width": 1440, "height": 1400}, accept_downloads=True)
    p2 = ctx2.new_page()
    p2.goto(BASE + "/print-desk", wait_until="networkidle")
    p2.wait_for_selector('[data-testid="arrange-single-RC-A-2026-07"]')
    p2.click('[data-testid="arrange-single-RC-A-2026-07"]')
    p2.click('[data-testid="confirm-pickup-RC-A-2026-07"]')
    p2.wait_for_selector('[data-testid^="pickup-done-PKP-"]')
    href2 = p2.locator('[data-testid^="open-pickup-artifact-"]').last.get_attribute("href")
    p2.goto(BASE + href2, wait_until="networkidle")
    p2.wait_for_selector('[data-testid="received-proof"] ol')
    p2.screenshot(path=str(OUT / "06-received-single-pathA.png"), full_page=True)
    ctx2.close()
    ctx.close()
    b.close()
print("screenshots written to", OUT)

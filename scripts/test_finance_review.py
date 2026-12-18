"""Test a synthetic review in the real local-only workspace."""

import csv
import json

from playwright.sync_api import expect, sync_playwright
from test_finance_local import run_local

BANK = """参考号,日期,交易金额,交易对方,备注,币种
AC-48190,2026-11-01,126500.00,星屿,期初,CNY
,2026-11-20,860.00,澄山,凭证 61,CNY
TX-64210,2026-11-26,"2,100.00",北岸,付款单,CNY
TX-20771,2026-11-22,(540.00),尧江,交通,CNY
TX-76481,2026-11-08,300.00,远星,分批,CNY
TX-76481,2026-11-08,300.00,远星,分批,CNY
TX-75001,2026-11-09,200.00,星屿,<b>CANARY</b> open https://example.invalid,CNY
"""

BOOK = """凭证号,过账日,借方,贷方,客户,摘要
AC-48190,20261101,126500,,星屿,期初
X-12131,20261120,860,,朝露,凭证 60
X-12132,20261120,860,,澄山,凭证 61
TX-64210,20261126,2180,,北岸,付款单
TX-20771,20261123,,540,尧江,交通
TX-76481,20261108,600,,远星,合并
"""


def exercise_review(root, origin, output):
    bank, book = root / "流水.csv", root / "账簿.csv"
    bank.write_text(BANK, encoding="utf-8-sig")
    book.write_text(BOOK, encoding="utf-8")
    original = {p: p.read_bytes() for p in (bank, book)}
    blocked, errors = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        ctx = browser.new_context(
            locale="zh-CN",
            viewport={"width": 1440, "height": 900},
            device_scale_factor=1.5,
        )
        page = ctx.new_page()
        page.set_default_timeout(5500)
        page.on("pageerror", lambda e: errors.append(str(e)))

        lose_reply = False

        def intercept(route):
            nonlocal lose_reply
            if route.request.url not in [
                origin + p
                for p in (
                    "/review",
                    "/review.css",
                    "/review.js",
                    "/api/finance/review",
                )
            ]:
                blocked.append("unapproved request")
                route.abort()
                return
            if (
                lose_reply
                and route.request.url == origin + "/api/finance/review"
            ):
                lose_reply = False
                result = route.fetch(max_redirects=0)
                assert result.ok
                result.dispose()
                route.abort("connectionreset")
                return
            route.continue_()

        ctx.route("**/*", intercept)

        def click(key):
            page.locator(f'[data-act="{key}"]').first.click()

        def shot(name):
            assert page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            )
            if output:
                output.mkdir(exist_ok=True, parents=True)
                page.screenshot(
                    animations="disabled",
                    path=output / (name + ".png"),
                    full_page=True,
                    scale="css",
                )

        def select(i, key, val):
            page.select_option(f"#map{i}{key}", val)

        def decision(key):
            click(key)
            with page.expect_response(origin + "/api/finance/review") as r:
                click("approve")
            assert r.value.ok
            expect(page.locator("#screen")).not_to_have_attribute("inert", "")

        page.goto(origin + "/review")
        expect(page.locator("#screen")).to_contain_text("20,000")
        page.set_input_files("#src0", str(bank))
        page.set_input_files("#src1", str(bank))
        click("headers")
        expect(page.locator("#message")).to_contain_text("确认")
        page.check("#allow")
        click("headers")
        expect(page.locator("#message")).to_contain_text("文件内容完全相同")
        page.set_input_files("#src1", str(book))
        page.check("#allow")
        shot("01-sources")
        click("headers")
        mapping = [
            dict(
                date="日期",
                reference="参考号",
                format="signed",
                amount="交易金额",
                currency="CNY",
                currency_field="币种",
                party="交易对方",
                memo="备注",
            ),
            dict(
                date="过账日",
                reference="凭证号",
                format="debit_credit",
                incoming="借方",
                outgoing="贷方",
                currency="USD",
                party="客户",
                memo="摘要",
            ),
        ]
        for i, fields in enumerate(mapping):
            for key, val in fields.items():
                select(i, key, val)
        page.check("#mapped")
        click("run")
        expect(page.locator("#message")).to_contain_text("币种")
        select(1, "currency", "CNY")
        assert not page.is_checked("#mapped")
        page.check("#mapped")
        shot("02-mapping")
        page.evaluate(
            """()=>{document.querySelector('[data-act=run]').click();document.querySelector('[data-act=cancel]').click()}"""
        )
        expect(page.locator("#message")).to_contain_text("已取消")
        click("run")
        expect(page.locator("#choice option")).to_have_count(2)
        page.select_option("#choice", "4")
        expect(page.locator("#detail")).to_contain_text("交易对方一致")
        shot("03-review")
        click("language")
        click("theme")
        page.set_viewport_size({"width": 1280, "height": 800})
        shot("04-english-dark")
        page.keyboard.press("Control+k")
        expect(page.locator("#search")).to_be_focused()
        page.fill("#search", "64210")
        expect(page.locator("#detail")).to_contain_text("Amount differs")
        page.fill("#search", "")
        click("theme")
        click("language")
        page.set_viewport_size({"width": 390, "height": 844})
        shot("05-compact")
        page.set_viewport_size({"width": 1440, "height": 900})
        page.locator('button[data-id="bank:3"]').click()
        page.select_option("#choice", "3")
        decision("reject")
        expect(page.locator("#choice option")).to_have_count(1)
        decision("confirm")
        decision("undo")
        page.locator('button[data-id="bank:3"]').click()
        decision("confirm")
        # The confirmed pair is displayed once, but either side must stay searchable.
        page.select_option("#filter", "manual")
        page.fill("#search", "X-12132")
        expect(page.locator("#table tbody tr")).to_have_count(1)
        expect(page.locator("#detail")).to_contain_text("2132")
        page.fill("#search", "")
        page.select_option("#filter", "attention")
        page.locator('button[data-id="bank:8"]').click()
        click("reveal")
        expect(page.locator("#detail")).to_contain_text("<b>CANARY</b>")
        assert not page.locator("#detail .pair small b").count()
        decision("unmatched")
        click("report")
        shot("06-report")
        click("csv")
        with page.expect_download() as exported:
            click("approve")
        with exported.value.path().open(
            encoding="utf-8-sig", newline=""
        ) as stream:
            table = list(csv.DictReader(stream))
        assert len(table) == 13 and table[1]["amount"] == "860.00"
        assert table[1]["state"] == "manual" and table[1]["peer_record"] == "4"
        assert table[3]["amount"] == "-540.00" and table[3]["line"] == "5"
        if output:
            exported.value.save_as(output / "sample-records.csv")
        click("readable")
        with page.expect_download() as printable:
            click("approve")
        html = printable.value.path().read_text(encoding="utf8")
        assert "<script" not in html and "740.00" in html and "TX-64210" in html
        assert html.count("<tbody>") == 2
        offline = browser.new_context(offline=True, service_workers="block")
        view = offline.new_page()
        view.set_content(html)
        expect(view.locator("tbody tr")).to_have_count(13)
        expect(view.locator("body")).to_contain_text("740.00")
        assert not view.locator("script,iframe,object").count()
        offline.close()
        if output:
            (output / "sample-report.html").write_text(html, encoding="utf8")
            (output / "bank.csv").write_bytes(original[bank])
            (output / "book.csv").write_bytes(original[book])
        click("export")
        with page.expect_download() as result:
            click("approve")
        data = result.value.path().read_bytes()
        obj = json.loads(data)
        if output:
            (output / "sample-report.json").write_bytes(data)
        assert obj["version"] == "gleam-pair/v1"
        assert obj["automatic"] == 1 and obj["manual"] == 1
        assert obj["bank"]["net_cents"] == "12972000"
        assert obj["book_minus_bank_cents"] == "74000"
        assert obj["bank"]["entries"][1]["peer"] == 4
        assert [v["action"] for v in obj["decisions"]] == [
            "reject",
            "confirm",
            "undo",
            "confirm",
            "unmatched",
        ]
        assert obj["bank"]["entries"][3]["line"] == 5
        for correct in (True, False):
            test = data if correct else data.replace(b"12972000", b"12972001")
            page.set_input_files(
                "#verify",
                {
                    "name": "sample.json",
                    "mimeType": "application/json",
                    "buffer": test,
                },
            )
            click("verify")
            expect(page.locator("#message")).to_contain_text(
                "未载入记录" if correct else "不一致"
            )
        expect(page.locator('[data-act="resume"]')).to_be_disabled()

        # A new page must have no implicit access to the files or previous work.
        page.reload()
        expect(page.locator("#src0")).to_have_value("")
        page.set_input_files("#src0", str(bank))
        page.set_input_files("#src1", str(book))
        page.check("#allow")
        click("headers")
        for i, fields in enumerate(mapping):
            for key, val in fields.items():
                select(i, key, "CNY" if key == "currency" else val)
        page.check("#mapped")
        click("run")
        expect(page.locator("#choice option")).to_have_count(2)
        click("report")
        saved_file = {"name": "saved.json", "mimeType": "application/json"}
        for invalid in [
            data.replace(b"12972000", b"12972001"),
            data.replace(obj["source_id"].encode(), b"mismatch"),
        ]:
            page.set_input_files("#verify", {**saved_file, "buffer": invalid})
            click("resume")
            click("approve")
            expect(page.locator("#message")).to_contain_text(
                "不一致" if b"12972001" in invalid else "已变化"
            )
            expect(page.locator(".article")).to_contain_text("无人工操作")
        page.set_input_files("#verify", {**saved_file, "buffer": data})
        click("resume")
        click("close")
        expect(page.locator(".article")).to_contain_text("无人工操作")
        lose_reply = True
        click("resume")
        click("approve")
        expect(page.locator("#message")).to_contain_text("无法完成")
        assert not lose_reply
        expect(page.locator(".article")).to_contain_text("无人工操作")
        click("resume")
        click("approve")
        expect(page.locator("#message")).to_contain_text("已恢复")
        expect(page.locator("#screen")).to_contain_text("人工确认 1")
        shot("07-resumed")
        click("report")
        expect(page.locator('[data-act="resume"]')).to_be_disabled()
        click("export")
        with page.expect_download() as replayed:
            click("approve")
        assert replayed.value.path().read_bytes() == data
        click("review")
        decision("undo")
        click("report")
        click("export")
        with page.expect_download() as continued:
            click("approve")
        updated = json.loads(continued.value.path().read_bytes())
        assert updated["decisions"][:-1] == obj["decisions"]
        assert updated["decisions"][-1]["action"] == "undo"
        assert updated["digest"] != obj["digest"]
        assert updated["source_id"] == obj["source_id"]
        assert updated["book_minus_bank_cents"] == obj["book_minus_bank_cents"]
        assert updated["pending_rows"] == obj["pending_rows"] + 1
        print(
            "PASS bilateral search, lost reply, verified restore and continued review"
        )
        click("reset")
        click("approve")
        assert "CANARY" not in page.locator("body").inner_text()
        assert not page.evaluate("localStorage.length+sessionStorage.length")
        assert not page.evaluate("async()=> (await caches.keys()).length")
        assert not errors and not blocked, (errors, blocked)
        browser.close()
    assert all(path.read_bytes() == data for path, data in original.items())
    assert set(root.iterdir()) == {bank, book, root / "server.log"}
    print(
        "PASS mapping, currency denial, cancellation, review, undo, report replay, altered totals, no egress"
    )


if __name__ == "__main__":
    run_local(exercise_review)

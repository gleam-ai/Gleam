"""Check the first-run finance desk with the embedded fictitious files."""

import json

from playwright.sync_api import expect, sync_playwright
from test_finance_local import run_local


def exercise_pilot(root, origin, output):
    if output:
        output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(
            locale="zh-CN", viewport={"width": 1440, "height": 940}
        )
        blocked, errors = [], []
        paths = {
            origin + "/" + p
            for p in (
                "pilot",
                "review.js",
                "review.css",
                "pilot.css",
                "pilot.js",
                "demo-bank.csv",
                "demo-book.csv",
                "api/finance/review",
            )
        }

        def route(request):
            if request.request.url not in paths:
                blocked.append("unexpected request")
                request.abort()
            else:
                request.continue_()

        ctx.route("**/*", route)
        page = ctx.new_page()
        page.set_default_timeout(5500)
        page.on("pageerror", lambda e: errors.append(str(e)))

        def click(key):
            page.locator(f'[data-act="{key}"]').first.click()

        def shot(key):
            assert not errors, errors
            assert page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            )
            if output:
                page.screenshot(
                    path=output / (key + ".png"),
                    full_page=True,
                    animations="disabled",
                )

        def act(key):
            click(key)
            with page.expect_response(origin + "/api/finance/review") as r:
                click("approve")
            assert r.value.ok
            expect(page.locator("#screen")).not_to_have_attribute("inert", "")

        def download(key, ext):
            click(key)
            with page.expect_download() as d:
                click("approve")
            assert d.value.suggested_filename.endswith(ext)
            data = d.value.path().read_bytes()
            if output:
                d.value.save_as(output / ("report" + ext))
            return data

        page.goto(origin + "/pilot")
        shot("01-home")
        click("language")
        click("theme")
        shot("02-en-dark")
        page.set_viewport_size({"width": 390, "height": 844})
        shot("03-compact")
        page.set_viewport_size({"width": 1440, "height": 940})
        click("language")
        click("theme")
        click("desk-start")
        shot("04-new")
        click("desk-home")
        click("desk-local")
        shot("05-local")
        click("desk-home")
        click("desk-model")
        shot("06-model")
        click("desk-home")
        originals = {}
        for side in ("bank", "book"):
            with page.expect_download() as d:
                page.locator(f'a[href="/demo-{side}.csv"]').click()
            path = root / (side + ".csv")
            d.value.save_as(path)
            originals[path] = path.read_bytes()
        click("desk-start")
        for i, path in enumerate(originals):
            page.set_input_files(f"#src{i}", path)
        page.check("#allow")
        click("language")
        assert not page.is_checked("#allow")
        for i, path in enumerate(originals):
            assert (
                page.locator(f"#src{i}").evaluate("el=>el.files[0]?.name")
                == path.name
            )
        click("language")
        click("reset")
        click("approve")
        click("desk-start")
        assert page.locator("#src0").evaluate("el=>el.files.length") == 0
        click("desk-home")
        click("desk-demo")
        page.fill("#headerLine0", "1")
        page.check("#preview")
        page.check("#allow")
        shot("07-demo")
        click("headers")
        expect(page.locator("#map0date")).to_have_value("日期")
        expect(page.locator("#map1incoming")).to_have_value("借方")
        page.check("#mapped")
        shot("08-map")
        click("run")
        expect(page.locator("#choice option")).to_have_count(2)
        shot("09-review")
        page.select_option("#choice", "3")
        act("reject")
        act("confirm")
        act("undo")
        page.locator('button[data-id="bank:3"]').click()
        act("confirm")
        page.locator('button[data-id="bank:8"]').click()
        click("reveal")
        expect(page.locator("#detail")).to_contain_text("待核实回款")
        shot("10-evidence")
        act("unmatched")
        data = download("export", ".json")
        obj = json.loads(data)
        assert obj["book_minus_bank_cents"] == "74000" and obj["manual"] == 1
        assert obj["pending_rows"] == 8 and obj["invalid_rows"] == 0
        assert [d["action"] for d in obj["decisions"]] == [
            "reject",
            "confirm",
            "undo",
            "confirm",
            "unmatched",
        ]
        click("reset")
        click("approve")
        expect(page.locator("[data-act=desk-history]")).to_be_visible()
        assert (
            "TX-64210" not in page.content()
            and "待核实回款" not in page.content()
        )
        page.reload()
        click("desk-history")
        for i, path in enumerate(originals, 1):
            page.set_input_files(f"#restore{i}", path)
        for bad in (True, False):
            payload = data.replace(b"74000", b"74001") if bad else data
            page.set_input_files(
                "#restore0",
                {
                    "name": "saved.json",
                    "mimeType": "application/json",
                    "buffer": payload,
                },
            )
            assert not page.is_checked("#restoreAllow")
            page.check("#restoreAllow")
            if not bad:
                click("language")
                click("language")
                assert not page.is_checked("#restoreAllow")
                assert (
                    page.locator("#restore0").evaluate("el=>el.files[0]?.name")
                    == "saved.json"
                )
                page.check("#restoreAllow")
                shot("11-history")
            click("desk-replay")
            expect(page.locator("#message")).to_contain_text(
                "报告不一致" if bad else "验算通过"
            )
        shot("12-resumed")
        click("report")
        shot("13-report")
        document = download("readable", ".html").decode("utf8")
        assert "740.00" in document and "表头行" in document
        assert "[object Object]" not in document
        assert b"X-12132" in download("csv", ".csv")
        assert json.loads(download("export", ".json")) == obj
        click("desk-home")
        click("approve")
        assert not page.evaluate("localStorage.length + sessionStorage.length")
        assert not page.evaluate("async () => (await caches.keys()).length")
        assert not errors and not blocked
        browser.close()
        assert all(p.read_bytes() == data for p, data in originals.items())
        assert set(root.iterdir()) == {*originals, root / "server.log"}
        print(
            "PASS: built-in files, five review events, tamper rejection, replay, three exports, no unexpected requests or storage"
        )


if __name__ == "__main__":
    run_local(exercise_pilot)

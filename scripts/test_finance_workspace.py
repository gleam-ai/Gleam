"""Exercise the real finance UI with synthetic files and no model service."""

import argparse
import csv
import hashlib
import json
import os
import socket
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import ProxyHandler, build_opener

from playwright.sync_api import expect, sync_playwright

BANK = """\ufeff"交易流水号",日期,金额,备注
A,2026/1/2,0.10,matched
+REF1,20260102,20.00,synthetic-source-only
'+REF1,2026-01-04,-3.00,date
D,2026-01-05,7.00,bank
F,2026-01-06,2.00,first
F,2026-01-06,4.00,second
"""
BOOK = """transaction_id,date,amount
A,2026-01-02,0.10
+REF1,2026-01-02,20.01
'+REF1,2026-01-03,-3.00
E,2026-01-05,8.00
F,2026-01-06,6.00
"""


def exercise(root, base, output, drop_events):
    ws = root / "workspace"
    reports = ws / "finance-reports"
    errors = []
    other_requests = []
    disconnected = []
    submissions = []
    missed_reads = []
    held = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(
            locale="zh-CN", viewport={"width": 1440, "height": 980}
        )
        page.set_default_timeout(15000)
        page.set_default_navigation_timeout(35000)
        page.on("pageerror", lambda exc: errors.append(type(exc).__name__))

        def allow_ui_only(route):
            url = urlsplit(route.request.url)
            if not route.request.url.startswith(base + "/"):
                other_requests.append(url.hostname)
                route.abort()
                return
            if url.path == "/api/tools/call":
                submissions.append(route.request.post_data_json["request_id"])
            if drop_events and url.path == "/api/events":
                disconnected.append(True)
                route.abort()
            elif (
                drop_events
                and submissions
                and url.path == "/api/approvals"
                and len(submissions) <= 2
                and missed_reads.count(submissions[-1]) < 3
            ):
                request_id = submissions[-1]
                missed_reads.append(request_id)
                if missed_reads.count(request_id) == 1:
                    held.append(route)
                    return
                route.abort()
            else:
                route.continue_()

        page.route("**/*", allow_ui_only)
        page.goto(base, wait_until="domcontentloaded")
        page.click("#ob-skip")
        page.locator('.primary-nav [data-goto="finance"]').click()
        expect(page.locator("#fin-ws-path")).to_have_text(str(ws))
        expect(page.locator("#fin-run")).to_be_enabled()
        page.fill("#fin-rec-left", "bank.csv")
        page.fill("#fin-rec-right", "book.csv")
        approve = page.locator("#fin-approval")
        phase = page.locator("#fin-progress-chip")
        if drop_events:
            with page.expect_request(
                lambda r: urlsplit(r.url).path == "/api/approvals"
            ):
                page.click("#fin-run")
            page.click("#fin-cancel")
            expect(phase).to_have_text("已取消")
            held[0].abort()
            expect(approve).to_be_hidden()
            assert len(submissions) == 1
        page.click("#fin-run")
        if drop_events:
            retry = approve.get_by_text("重新查询审批", exact=True)
            expect(retry).to_be_visible(timeout=12000)
            assert len(held) == 2 and len(missed_reads) == 4
            assert len(submissions) == 2
            expect(page.locator("#fin-run")).to_be_disabled()
            delayed = held[1].fetch(timeout=5000)
            assert any(
                item["request_id"] == submissions[-1]
                for item in delayed.json()["approvals"]
            )
            held[1].fulfill(response=delayed)
            expect(retry).to_be_visible()
            retry.click()
        expect(approve).to_be_visible()
        expect(approve.get_by_text("批准并执行", exact=True)).to_have_count(1)
        expect(page.locator(".standalone-approval")).to_have_count(0)
        approve.get_by_text("拒绝", exact=True).click()
        expect(phase).to_have_text("已拒绝")
        expect(page.locator("#fin-run")).to_be_enabled()
        assert not reports.exists()
        page.click("#fin-run")
        approve.get_by_text("批准并执行", exact=True).click()
        expect(phase).to_have_text("完成")
        rows = page.locator("#fin-result .finance-table tbody tr").filter(
            has=page.locator(".finance-src-link")
        )
        expect(rows).to_have_count(5)
        amount = rows.filter(has_text="金额不一致")
        expect(amount).to_contain_text("20.01")
        expect(amount.locator("td").nth(1)).to_have_text("+REF1")
        search = page.locator('#fin-result input[type="search"]')
        search.fill("'+REF1")
        expect(rows).to_have_count(1)
        expect(rows.locator("td").nth(1)).to_have_text("'+REF1")
        search.fill("")
        expect(rows).to_have_count(5)
        if output:
            page.set_viewport_size({"width": 1440, "height": 1340})
            page.locator("#fin-result").screenshot(
                path=output / "finance-result.png"
            )
        for kind in ["csv", "json"]:
            with page.expect_download() as dl:
                page.locator(f'#fin-result a[href*="kind={kind}"]').click()
            dl.value.save_as(root / f"saved.{kind}")
        amount.locator(".finance-src-link").first.click()
        expect(page.locator(".finance-source-target")).to_contain_text(
            "synthetic-source-only"
        )
        expect(page.locator(".finance-source-target")).to_contain_text("+REF1")
        expect(page.locator(".finance-source-table")).to_contain_text(
            "交易流水号"
        )
        if output:
            page.screenshot(path=output / "finance-source.png")
        assert (
            len(submissions)
            == len(set(submissions))
            == (3 if drop_events else 2)
        )
        assert bool(missed_reads) == bool(disconnected) == drop_events
        assert not other_requests and not errors, (other_requests, errors)
        expect(page.locator("#fin-result .finance-src-link")).to_have_text(
            ["4", "4", "3", "3", "5", "5", "6", "6"]
        )
        browser.close()

    data = json.loads((root / "saved.json").read_text(encoding="utf8"))
    assert [d["transaction_id"] for d in data["differences_preview"][:2]] == [
        "'+REF1",
        "+REF1",
    ]
    assert data["counts"] == dict(
        matched=1,
        amount_mismatch=1,
        date_mismatch=1,
        only_in_left=1,
        only_in_right=1,
        duplicate_id=1,
    )
    assert data["totals"] == dict(
        left_cents=3010,
        right_cents=3111,
        difference_cents=101,
        difference_formula="right - left",
        left_amount="30.10",
        right_amount="31.11",
        difference_amount="1.01",
    )
    for side, name, original in [
        ("left", "bank.csv", BANK),
        ("right", "book.csv", BOOK),
    ]:
        raw = (ws / name).read_bytes()
        assert raw == original.encode()
        assert data["inputs"][side]["sha256"] == hashlib.sha256(raw).hexdigest()
    for kind in ["csv", "json"]:
        path = Path(data["outputs"][kind + "_path"])
        assert path.parent.samefile(reports)
        assert path.read_bytes() == (root / f"saved.{kind}").read_bytes()
    with (root / "saved.csv").open(encoding="utf8", newline="") as f:
        assert [
            (r["transaction_id"], r["status"]) for r in csv.DictReader(f)
        ] == [
            ("''+REF1", "date_mismatch"),
            ("'+REF1", "amount_mismatch"),
            ("D", "only_in_left"),
            ("E", "only_in_right"),
            ("F", "duplicate_id"),
        ]
    assert len(list(reports.iterdir())) == 2
    audit = (root / "data" / "audit.jsonl").read_text(encoding="utf8")
    assert "synthetic-source-only" not in audit
    entries = [json.loads(line) for line in audit.splitlines()]
    assert not any(x["action"] == "egress" for x in entries)
    decisions = [
        (x["request_id"], x["action"])
        for x in entries
        if x["tool"] == "finance.reconcile_csv"
    ]
    if drop_events:
        assert (submissions[0], "cancelled") in decisions, decisions
        decisions.remove((submissions[0], "cancelled"))
    assert decisions == [
        (submissions[-2], "denied"),
        (submissions[-1], "approved"),
        (submissions[-1], "completed"),
    ]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument(
        "--drop-events",
        action="store_true",
        help="Interrupt approval lookups, cancel and retry without an SSE connection",
    )
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(exist_ok=True, parents=True)
    hits = []

    class NoModel(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def handle_one_request(self):
            hits.append(True)
            self.close_connection = True

    with (
        tempfile.TemporaryDirectory() as tmp,
        ThreadingHTTPServer(("127.0.0.1", 0), NoModel) as sink,
    ):
        root = Path(tmp)
        ws = root / "workspace"
        ws.mkdir()
        (ws / "bank.csv").write_bytes(BANK.encode())
        (ws / "book.csv").write_bytes(BOOK.encode())
        threading.Thread(target=sink.serve_forever, daemon=True).start()
        endpoint = f"http://127.0.0.1:{sink.server_port}"
        cfg = root / "test.yaml"
        cfg.write_text(
            f"llm:\n  provider: glm\n  protocol: openai_chat\n  base_url: {endpoint}/v1\n  model: unavailable\nsafety:\n  mode: interactive\n",
            encoding="utf8",
        )
        env = {
            k: v
            for k, v in os.environ.items()
            if not k.startswith("GLEAM_") and "API_KEY" not in k
        }
        env.update(
            GLEAM_NO_SYS_NOTIFY="1",
            GLEAM_DATA_DIR=str(root / "data"),
            GLEAM_LLM_BASE_URL=endpoint + "/v1",
            HTTP_PROXY=endpoint,
            HTTPS_PROXY=endpoint,
            NO_PROXY="127.0.0.1,localhost",
        )
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            address = f"127.0.0.1:{sock.getsockname()[1]}"
        base = "http://" + address
        with (root / "server.log").open("wb") as log:
            server = subprocess.Popen(
                [
                    str(args.binary.resolve()),
                    "webui",
                    "--addr",
                    address,
                    "--config",
                    str(cfg),
                    "--workspace",
                    str(ws),
                    "--data-dir",
                    str(root / "data"),
                ],
                cwd=tmp,
                env=env,
                stdout=log,
                stderr=log,
            )
            try:
                client = build_opener(ProxyHandler({}))
                for _ in range(150):
                    if server.poll() is not None:
                        raise RuntimeError("Sidecar exited early")
                    try:
                        with client.open(base, timeout=1):
                            break
                    except OSError:
                        time.sleep(0.1)
                else:
                    raise RuntimeError("Sidecar did not start")
                exercise(root, base, args.output, args.drop_events)
            finally:
                server.terminate()
                server.wait(timeout=10)
                sink.shutdown()
        assert not hits, f"Unexpected model or proxy connections: {len(hits)}"
        assert (
            b"synthetic-source-only" not in (root / "server.log").read_bytes()
        )
        print(
            "PASS: approval, exact totals, differences, source, exports, no model/proxy traffic"
        )


if __name__ == "__main__":
    main()

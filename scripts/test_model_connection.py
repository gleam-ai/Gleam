"""Exercise the model dialog with a real sidecar and a loopback HTTP fixture."""

import argparse
import json
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from test_webui_shell import isolated_mock_server


def exercise(base, endpoint, output):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        page = browser.new_page(
            locale="zh-CN", viewport={"width": 1366, "height": 820}
        )
        page.set_default_timeout(6000)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.goto(base, wait_until="domcontentloaded")
        page.locator('.primary-nav [data-goto="settings"]').click()
        page.locator('.settings-tab[data-stab="llm"]').click()
        panel = page.locator("#s2-llm")
        panel.get_by_role("button", name="添加模型").first.click()
        dialog = page.locator(".s2-dialog")
        key = dialog.locator("#s2-dlg-key")
        key.fill("fixture-only")
        dialog.locator("#s2-dlg-prov").click()
        dialog.get_by_role("option", name="OpenAI Compatible").click()
        expect(key).to_have_value("")
        dialog.locator("#s2-dlg-name").fill("Local fixture")
        dialog.locator("#s2-dlg-base").fill(endpoint)
        expect(key).to_have_attribute("placeholder", "本机服务可留空")
        dialog.get_by_role("button", name="拉取可用模型").click()
        expect(dialog.locator(".s2-dialog-result.is-ok")).to_contain_text(
            "fixture-chat"
        )
        submit = dialog.get_by_role("button", name="校验并添加")
        submit.click()
        notice = dialog.locator(".s2-dialog-result.is-fail")
        expect(notice).to_contain_text("模型没有返回可用文本")
        expect(notice).not_to_contain_text("upstream-marker")
        if output:
            dialog.screenshot(path=output / "model-retry.png")
        submit.click()
        expect(dialog).to_have_count(0)
        expect(panel).to_contain_text("Local fixture")
        if output:
            panel.screenshot(path=output / "model-saved.png")
        browser.close()
        assert not errors, errors


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", type=Path, required=True)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    calls = []

    class Fixture(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def reply(self, body):
            calls.append((self.path, bool(self.headers.get("Authorization"))))
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(body).encode())

        def do_GET(self):
            self.reply({"data": [{"id": "fixture-chat"}]})

        def do_POST(self):
            body = json.loads(
                self.rfile.read(int(self.headers["Content-Length"]))
            )
            assert body["model"] == "fixture-chat"
            text = " " if len(calls) == 1 else "ok"
            self.reply(
                {
                    "id": "upstream-marker",
                    "choices": [{"message": {"content": text}}],
                }
            )

    with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with tempfile.TemporaryDirectory() as directory:
                with isolated_mock_server(
                    str(args.binary.resolve()), Path(directory)
                ) as base:
                    exercise(
                        base,
                        f"http://127.0.0.1:{server.server_port}/v1",
                        args.output,
                    )
        finally:
            server.shutdown()
    assert calls == [
        ("/v1/models", False),
        ("/v1/chat/completions", False),
        ("/v1/chat/completions", False),
    ], calls
    print(
        "MOCK PASS: provider switch, keyless list, empty reply, retry and save"
    )


if __name__ == "__main__":
    main()

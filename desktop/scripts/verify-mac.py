"""Exercise a copy of the actual DMG on each native macOS runner."""

import hashlib
import http.client
import os
import platform
import plistlib
import re
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def run(*args):
    result = subprocess.run(
        args,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=120,
    )
    if result.returncode:
        raise RuntimeError(f"{args[0]} failed: {result.stdout[-500:]}")
    return result.stdout.strip()


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def smoke(command, markers, work, env):
    print(f"Starting {command[0].name} {' '.join(command[1:])}", flush=True)
    # Do not print the application log or expose the local session in CI.
    log = work / "startup.log"
    with log.open("wb") as out:
        proc = subprocess.Popen(
            command, stdout=out, stderr=out, cwd=work, env=env
        )
        try:
            for _ in range(120):
                require(proc.poll() is None, f"{command[0]} exited early")
                text = log.read_text(encoding="utf-8", errors="replace")
                missing = [m for m in markers if m not in text]
                if not missing:
                    break
                time.sleep(0.5)
            require(not missing, f"Missing startup events: {missing}")
            if "finance-local" in command:
                port = re.search(r"http://127\.0\.0\.1:(\d+)/", text)
                require(port, "No loopback listener")
                client = http.client.HTTPConnection(
                    "127.0.0.1", int(port[1]), timeout=5
                )
                client.request("GET", "/pilot")
                response = client.getresponse()
                require(
                    response.status == 200 and b"/pilot.js" in response.read(),
                    "Finance workspace did not load",
                )
                client.close()
        finally:
            # finance-local handles Ctrl+C. Electron also uses this to quit
            # gracefully and stop its sidecar before closing the window.
            proc.send_signal(signal.SIGINT)
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
                raise
        require(proc.returncode == 0, f"Shutdown failed: {proc.returncode}")
        if "finance-local" not in command:
            require(
                "sidecar stopped ("
                in log.read_text(encoding="utf-8", errors="replace"),
                "No sidecar shutdown confirmation",
            )


def verify(image, work):
    digest = hashlib.sha256()
    with image.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    expected = Path(str(image) + ".sha256").read_text(encoding="ascii").split()
    require(expected == [digest.hexdigest(), image.name], "Wrong DMG checksum")
    print(platform.machine(), image.name, digest.hexdigest(), flush=True)
    run("hdiutil", "verify", image)
    mount = work / "volume"
    mount.mkdir()
    app = work / "Gleam.app"
    run(
        "hdiutil",
        "attach",
        "-readonly",
        "-nobrowse",
        "-mountpoint",
        mount,
        image,
    )
    try:
        require(
            (mount / "Applications").resolve() == Path("/Applications"),
            "Missing Applications shortcut",
        )
        run("ditto", mount / app.name, app)
    finally:
        run("hdiutil", "detach", mount)

    contents = app / "Contents"
    info = plistlib.loads((contents / "Info.plist").read_bytes())
    version = info["CFBundleShortVersionString"]
    require(
        info["CFBundleIdentifier"] == "ai.gleam.desktop", "Unexpected bundle"
    )
    signature = ["codesign", "--verify", "--strict", "--all-architectures"]
    run(*signature, "--deep", app)
    require(
        "Signature=adhoc" in run("codesign", "-dv", app),
        "Unexpected signing identity",
    )
    exe = contents / "MacOS/Gleam"
    sidecar = contents / "Resources/bin/gleam"
    runtimes = contents / "Resources/runtimes"
    node = runtimes / "node/bin"
    uv = runtimes / "uv"
    for binary in (exe, sidecar, node / "node", uv / "uv", uv / "uvx"):
        run("lipo", binary, "-verify_arch", "arm64", "x86_64")
        run(*signature, binary)
    require(
        run(sidecar, "version").startswith(f"gleam {version} "),
        "Version mismatch",
    )
    env = dict(
        os.environ,
        HOME=str(work),
        GLEAM_DATA_DIR=str(work / "data"),
        GLEAM_DESKTOP_USER_DATA=str(work / "profile"),
        PATH=f"{node}:{uv}:/usr/bin:/bin",
    )
    for tool in ("node", "npx", "uv", "uvx"):
        subprocess.run([tool, "--version"], check=True, env=env, timeout=15)
    smoke([sidecar, "finance-local"], ["http://127.0.0.1:"], work, env)
    smoke(
        [exe],
        [
            "runtime node: ok",
            "runtime uv: ok",
            "sidecar ready pid=",
            f"version={version}",
            "renderer did-finish-load",
            "this build cannot replace itself in place",
        ],
        work,
        env,
    )
    run(*signature, "--deep", app)
    print(f"PASS Gleam {version}: signature, runtimes, finance and desktop")


if __name__ == "__main__":
    require(len(sys.argv) == 2, "Pass one DMG and keep its .sha256 next to it")
    with tempfile.TemporaryDirectory(prefix="gleam-mac-") as tmp:
        verify(Path(sys.argv[1]).resolve(), Path(tmp))

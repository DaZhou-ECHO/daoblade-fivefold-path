"""Chrome smoke for production entry points with a separate, disposable database."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time

from werkzeug.serving import WSGIRequestHandler, make_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class Quiet(WSGIRequestHandler):
    def log_request(self, *_args, **_kwargs):
        pass


def check(output, older, viewport=(1366, 768), touch=False, mixed=False):
    # Set the path before importing app.py because the module also creates an app.
    # Chrome descendants can briefly hold their disposable cache on Windows.
    with tempfile.TemporaryDirectory(prefix="daoblade-071-", ignore_cleanup_errors=True) as folder:
        work = Path(folder)
        os.environ["DAOBLADE_DATABASE"] = str(work / "isolated.sqlite3")
        from app import create_app
        import journey
        from database import get_db

        app = create_app({"TESTING": True, "SECRET_KEY": "isolated-071-browser",
                          "DATABASE": str(work / "isolated.sqlite3")})
        if older:
            with app.app_context():
                journey.transition("local", 0, {"action": "start", "realm_id": "fire"})
                db = get_db()
                state, revision = journey.read_journey("local")
                state["beads"][0].update(level=2, xp=9)
                state["progress"]["spirit"] = 32
                db.execute("UPDATE journey_saves SET state_json=? WHERE slot='local'",
                           (json.dumps(state),))
                db.commit()
        probes = ("cultivation071-route.js", "qingfeng079.js", "cultivation071.js")
        probe = "\n".join(
            (ROOT / "tools/probes" / name).read_text(encoding="utf-8")
            for name in probes
        )
        home = app.view_functions["index"]

        def instrumented_home():
            return home().replace(
                "</body>", f"<script>{probe}\ncheckCultivation071({str(older).lower()});</script></body>"
            )

        app.view_functions["index"] = instrumented_home
        server = make_server("127.0.0.1", 0, app, request_handler=Quiet)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        profile = work / "chrome"
        chrome = os.environ.get("DAOBLADE_CHROME_BIN", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
        try:
            with subprocess.Popen(
                [chrome, "--headless=new", "--no-first-run", "--remote-debugging-port=0",
                 f"--user-data-dir={profile}", "about:blank"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            ) as process:
                try:
                    port_file = profile / "DevToolsActivePort"
                    for _ in range(100):
                        if port_file.is_file() or process.poll() is not None:
                            break
                        time.sleep(0.1)
                    port = port_file.read_text(encoding="utf-8").splitlines()[0]
                    url = f"http://127.0.0.1:{server.server_port}/"
                    if touch:
                        url += "?screen=cultivation-touch"
                    elif mixed:
                        url += "?routes=mixed"
                    result = subprocess.run(
                        ["node", "--experimental-websocket", str(ROOT / "tools/shanhe-cdp.cjs"),
                         port, url, str(viewport[0]), str(viewport[1]), str(output)],
                        capture_output=True, encoding="utf-8", timeout=75,
                    )
                    print(result.stdout, end="", flush=True)
                    print(result.stderr, end="", file=sys.stderr, flush=True)
                    result.check_returncode()
                    metrics = json.loads(json.loads(result.stdout)["metrics"])
                finally:
                    if process.poll() is None:
                        process.terminate()
                        process.wait(timeout=10)
        finally:
            server.shutdown()

        if not older and not touch:
            with app.app_context():
                verify_persisted_progress(get_db(), metrics["proof"])
        output.with_suffix(".json").write_text(
            json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
        )


def verify_persisted_progress(db, proof):
    """Re-read SQLite after Chrome completes, independent of browser response assertions."""
    save = db.execute("SELECT state_json FROM journey_saves WHERE slot='local'").fetchone()
    state = json.loads(save["state_json"])
    build = state["cultivation_v2"]
    assert state["active_trial"] is None
    expected_routes = {
        f"fire:{variant}": sum(route["map"] == variant for route in proof["routes"])
        for variant in ("ridge", "hollow")
    }
    assert all(state["progress"]["route_clears"][route] == count
               for route, count in expected_routes.items())
    assert build["victories"] == 3 and build["enhancement"] == "light"
    assert [build["primary"], build["secondary"]] == ["metal", "fire"]
    assert build["slots"] == proof["saved"]["goldSlots"] and build["palace"] == "qian"
    assert set(build["sockets"]) == {"qian.core", "li.core", "li.trace"}
    assert {"li.trace", "li.mind"} <= {bead["id"] for bead in state["beads"]}
    results = {
        row["trial_id"]: json.loads(row["receipt_json"])
        for row in db.execute("SELECT trial_id, receipt_json FROM journey_results WHERE slot='local'")
    }
    assert len(results) == 4
    for route in proof["routes"]:
        receipt = results[route["trial"]]
        assert receipt["outcome"] == "victory" and receipt["map_id"] == route["map"]
        assert receipt["cultivation_victories"] == min(route["run"], 3)
    proof["sqlite"] = {"victories": build["victories"], "route_clears": expected_routes, "receipts": len(results)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--touch", action="store_true", help="run the isolated four-slot multi-touch checks")
    parser.add_argument("--mixed-routes", action="store_true", help="run fresh desktop progression with both fire routes")
    args = parser.parse_args()
    destination = ROOT / "work/cultivation-071"
    destination.mkdir(parents=True, exist_ok=True)
    # An earlier run's screenshot may still be open in an image viewer on Windows.
    run = Path(tempfile.mkdtemp(prefix="run-", dir=destination))
    print(f"Chrome evidence: {run}", flush=True)
    if args.touch:
        check(run / "071-touch-portrait.png", False, viewport=(390, 844), touch=True)
        check(run / "071-touch-landscape.png", False, viewport=(844, 390), touch=True)
    elif args.mixed_routes:
        check(run / "084-two-routes.png", False, mixed=True)
    else:
        check(run / "071-legacy.png", True)
        check(run / "071-fresh.png", False)
        check(run / "071-narrow.png", False, viewport=(390, 844))

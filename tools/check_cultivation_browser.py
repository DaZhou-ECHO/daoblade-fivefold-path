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


def check(output, older, viewport=(1366, 768), touch=False, mixed=False, basics=False, ember=False, trails=False, flow=False, forging=False, rotating_slam=False):
    # Set the path before importing app.py because the module also creates an app.
    # Chrome descendants can briefly hold their disposable cache on Windows.
    with tempfile.TemporaryDirectory(prefix="daoblade-071-", ignore_cleanup_errors=True) as folder:
        work = Path(folder)
        os.environ["DAOBLADE_DATABASE"] = str(work / "isolated.sqlite3")
        from app import create_app
        import journey
        from database import get_db

        app = create_app({"TESTING": True, "SECRET_KEY": "isolated-071-browser",
                          "DATABASE": str(work / "isolated.sqlite3"), "LEGACY_GOLD_FIRE_FIXTURE": not basics,
                          "GOLD_FIRE_085_FIXTURE": not ember, "GOLD_FIRE_087_FIXTURE": not trails,
                          "GOLD_FIRE_088_FIXTURE": not flow, "GOLD_FIRE_TUNING_FIXTURE": forging, "GOLD_FIRE_SLAM_FIXTURE": rotating_slam})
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
        probes = ("cultivation071-route.js", "qingfeng079.js", "qingfeng089.js", "cultivation085.js", "forging092.js", "cultivation071.js")
        hero_flow = os.environ.get("DAOBLADE_HERO_FLOW") == "1"
        if hero_flow:
            from flask import send_from_directory
            baseline = ROOT / "work/hero-flow-polish/baseline"
            app.add_url_rule("/__098_baseline/<path:asset>", "hero_flow_baseline",
                             lambda asset: send_from_directory(baseline, asset))
            probes += ("hero-flow098.js",)
        probe = "\n".join(
            (ROOT / "tools/probes" / name).read_text(encoding="utf-8")
            for name in probes
        )
        if hero_flow:
            probe += """
const run094BeforeHeroCheck = checkForging092;
checkForging092 = async args => {
  await run094BeforeHeroCheck(args);
  args.proof.heroFlow = await checkHeroFlow098((await args.read()).compiled, args.check);
};
"""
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
                    port = None
                    for _ in range(100):
                        if process.poll() is not None:
                            break
                        try:
                            candidate = port_file.read_text(encoding="utf-8").split("\n", 1)[0].strip()
                        except OSError:
                            candidate = ""
                        if candidate.isdecimal():
                            port = candidate
                            break
                        time.sleep(0.1)
                    if port is None:
                        raise RuntimeError("Chrome did not publish a usable DevTools port")
                    url = f"http://127.0.0.1:{server.server_port}/"
                    if basics:
                        url += "?basics=touch" if touch else "?basics=routes"
                        if ember:
                            url += "&ember=1"
                        if trails:
                            url += "&trails=1"
                        if flow:
                            url += "&flow=1"
                        if forging:
                            url += "&forging=1"
                        if rotating_slam:
                            url += "&rotating-slam=1"
                    elif touch:
                        url += "?screen=cultivation-touch"
                    elif mixed:
                        url += "?routes=mixed"
                    result = subprocess.run(
                        ["node", "--experimental-websocket", str(ROOT / "tools/shanhe-cdp.cjs"),
                         port, url, str(viewport[0]), str(viewport[1]), str(output),
                         os.environ.get("DAOBLADE_DPR", "1")],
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

        if not older and not touch and not forging:
            with app.app_context():
                if basics:
                    verify_basics_progress(get_db(), metrics["proof"])
                else:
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


def verify_basics_progress(db, proof):
    state = json.loads(db.execute("SELECT state_json FROM journey_saves WHERE slot='local'").fetchone()["state_json"])
    assert state["active_trial"] is None
    assert state["cultivation_v2"]["victories"] == 3
    assert state["cultivation_v2"]["enhancement"] == "long"
    assert state["progress"]["route_clears"]["fire:ridge"] == 3
    assert state["progress"]["route_clears"]["fire:hollow"] == 1
    rows = db.execute("SELECT trial_id, receipt_json FROM journey_results WHERE slot='local'").fetchall()
    assert len(rows) == 4
    receipts = {row["trial_id"]: json.loads(row["receipt_json"]) for row in rows}
    for route in proof["routes"]:
        receipt = receipts[route["trial"]]
        assert receipt["outcome"] == "victory" and receipt["map_id"] == route["map"]
        assert receipt["cultivation_victories"] == min(3, route["run"])
    proof["sqlite"] = {"receipts": len(receipts), "victories": 3, "ridge": 3, "hollow": 1}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--touch", action="store_true", help="run the isolated four-slot multi-touch checks")
    parser.add_argument("--mixed-routes", action="store_true", help="run fresh desktop progression with both fire routes")
    parser.add_argument("--basics", action="store_true", help="run the 085 build and replay both formal routes")
    parser.add_argument("--087", dest="ember", action="store_true", help="run current ember-motion combat")
    parser.add_argument("--088", dest="trails", action="store_true", help="run blade trails and its formal route")
    parser.add_argument("--089", dest="flow", action="store_true", help="record Qingfeng v2 and verify formal routes")
    parser.add_argument("--092", dest="forging", action="store_true", help="prove the new gold/fire revision in Chrome")
    parser.add_argument("--094", dest="rotating_slam", action="store_true", help="verify official R rotating slam")
    args = parser.parse_args()
    destination = ROOT / "work/cultivation-071"
    destination.mkdir(parents=True, exist_ok=True)
    # An earlier run's screenshot may still be open in an image viewer on Windows.
    run = Path(tempfile.mkdtemp(prefix="run-", dir=destination))
    print(f"Chrome evidence: {run}", flush=True)
    if args.touch:
        check(run / "touch-portrait.png", False, viewport=(390, 844), touch=True,
              basics=args.basics or args.ember or args.trails,
              ember=args.ember or args.trails, trails=args.trails)
        check(run / "touch-landscape.png", False, viewport=(844, 390), touch=True,
              basics=args.basics or args.ember or args.trails,
              ember=args.ember or args.trails, trails=args.trails)
    elif args.rotating_slam:
        check(run / "094-rotating-slam.png", False, basics=True, ember=True, trails=True, flow=True,
              forging=True, rotating_slam=True)
    elif args.forging:
        check(run / "092-forging.png", False, basics=True, ember=True, trails=True, flow=True, forging=True)
    elif args.flow:
        check(run / "089-two-routes.png", False, basics=True, ember=True, trails=True, flow=True)
        from PIL import Image

        for label in ("right", "left", "stop-2", "stop-3", "lit", "front", "bright", "formal"):
            sources = sorted(run.glob(f"089-{label}-*.png"))
            if not sources:
                continue
            frames = []
            for path in sources:
                with Image.open(path) as frame:
                    frames.append(frame.convert("RGB"))
            frames[0].save(run / f"089-{label}.gif", save_all=True, append_images=frames[1:],
                           duration=33, loop=0)
    elif args.trails:
        check(run / "088-two-routes.png", False, basics=True, ember=True, trails=True)
    elif args.ember:
        check(run / "087-two-routes.png", False, basics=True, ember=True)
    elif args.basics:
        check(run / "085-two-routes.png", False, basics=True)
    elif args.mixed_routes:
        check(run / "084-two-routes.png", False, mixed=True)
    else:
        check(run / "071-legacy.png", True)
        check(run / "071-fresh.png", False)
        check(run / "071-narrow.png", False, viewport=(390, 844))

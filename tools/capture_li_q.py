"""Capture deterministic 60 Hz Li-Q frames and traces using the actual Chrome Canvas renderer."""
import argparse
import base64
import html
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading

from flask import Flask, request
from werkzeug.serving import WSGIRequestHandler, make_server

PROBE = Path(__file__).resolve().parent / "probes"
SCRIPTS = (
    "combat-controller", "action-state", "battle-events", "battle-audio",
    "combat-feedback", "level-definitions", "level-progress", "trial-state",
    "array-lab-rules", "character-art", "world-art-assets", "enemy-art",
    "scene-art", "rules", "battle-viewport", "sword-combat", "battle-fx",
    "battle-presentation",
)
CASES = {"right", "left", "whiff", "interrupt"}


class QuietHandler(WSGIRequestHandler):
    def log_request(self, *args, **kwargs):
        pass


def run(source, output, chrome, effects, fault, candidate):
    source, output = source.resolve(), output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    app = Flask(__name__, static_folder=source / "static")
    missing_clip_requests = 0
    builds = json.loads((source / "tests/helpers/journey-builds.json").read_bytes())
    li = next(item for item in builds if item["skills"][0]["id"] == "li" and not item["skills"][1] and not item["combo"])
    maps = (source / "static/data/journey-maps-v2.json").read_text(encoding="utf-8")
    rules = (source / "static/data/rules/legacy-v1.json").read_text(encoding="utf-8")
    engine = (source / "static/js/game.js").read_text(encoding="utf-8")
    before, count = re.subn(r"\nbindUi\(\);\s*initializeSession\(\);\s*$", "", engine)
    if count != 1:
        raise ValueError("Game startup markers have changed")

    @app.get("/")
    def index():
        scripts = "".join(f'<script src="/static/js/{name}.js"></script>' for name in SCRIPTS)
        return (
            "<!doctype html><meta charset=utf-8><canvas width=960 height=540></canvas>"
            '<div id="pause-overlay"></div><div id="toast"></div><pre id="result"></pre>'
            f"<script>globalThis.DaoBladeJourneyMaps={maps};globalThis.DaoBladeRuleset={rules};"
            f"globalThis.LiQFixture={json.dumps(li)};</script>"
            f'{scripts}<script src="/_engine"></script><script src="/_case"></script><script src="/_run"></script>'
        )

    @app.get("/_engine")
    def engine_source():
        return before, {"Content-Type": "text/javascript"}

    @app.get("/_case")
    def case_source():
        return (PROBE / "li-q069.js").read_text(encoding="utf-8"), {"Content-Type": "text/javascript"}

    @app.get("/_run")
    def runner_source():
        return (PROBE / "li-q069-browser.js").read_text(encoding="utf-8"), {"Content-Type": "text/javascript"}

    @app.before_request
    def missing_clip():
        nonlocal missing_clip_requests
        if fault and request.path == "/static/sprites/player/combat/li.png":
            missing_clip_requests += 1
            return "", 404
        return None

    @app.post("/_artifacts")
    def save_artifacts():
        data = request.get_json()
        scenario = data["scenario"]
        if scenario not in CASES:
            return "Unknown case", 400
        folder = output / scenario
        folder.mkdir(exist_ok=True)
        pictures = data["pictures"]
        if len(pictures) != 31 or [item["tick"] for item in pictures] != list(range(31)):
            return "Expected 31 ordered frames", 400
        for item in pictures:
            prefix, png = item["png"].split(",", 1)
            if prefix != "data:image/png;base64":
                return "Unexpected picture format", 400
            image = base64.b64decode(png, validate=True)
            (folder / f'{item["tick"]:03d}.png').write_bytes(image)
        (folder / "trace.json").write_text(json.dumps(data["trace"], ensure_ascii=False, indent=2), encoding="utf-8")
        return "OK"

    server = make_server("127.0.0.1", 0, app, request_handler=QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with tempfile.TemporaryDirectory(dir=output, ignore_cleanup_errors=True) as profile:
            result = subprocess.run([
                chrome, "--headless=new", "--no-first-run", "--no-default-browser-check",
                f"--user-data-dir={profile}", "--dump-dom", "--virtual-time-budget=15000",
                f"http://127.0.0.1:{server.server_port}/?effects={effects}&fault={int(fault)}&candidate={int(candidate)}",
            ], capture_output=True, timeout=70, check=True)
    finally:
        server.shutdown()
        thread.join()
    match = re.search(r'<pre id="result">(.*?)</pre>', result.stdout.decode("utf-8"), re.DOTALL)
    if not match or not match.group(1):
        raise SystemExit(f"Chrome produced no results for {output}")
    summary = json.loads(html.unescape(match.group(1)))
    summary["missing_clip_requests"] = missing_clip_requests
    (output / "result.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=True))
    if summary["status"] != "PASS" or (fault and missing_clip_requests != 1):
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Current tree or frozen Git archive")
    parser.add_argument("output", type=Path, help="Keep frame artifacts in an ignored work directory")
    parser.add_argument("--effects", choices=("off", "on"), default="off")
    parser.add_argument("--fault", action="store_true", help="Return 404 for the Li pose atlas")
    parser.add_argument("--candidate", action="store_true", help="Assert release cue and new Li animation requirements")
    parser.add_argument("--chrome", default=os.environ.get("DAOBLADE_CHROME_BIN", r"C:\Program Files\Google\Chrome\Application\chrome.exe"))
    args = parser.parse_args()
    run(args.source, args.output, args.chrome, args.effects, args.fault, args.candidate or args.fault)

"""Exercise the real Afang entry in isolated Chrome and SQLite."""
import argparse
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time

from flask import request
from werkzeug.serving import WSGIRequestHandler, make_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class Quiet(WSGIRequestHandler):
    def log_request(self, *args, **kwargs):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--graybox", action="store_true")
    parser.add_argument("--mobile", action="store_true")
    parser.add_argument("--record", action="store_true")
    parser.add_argument("--baseline", type=Path, help="Read saved original 105 static files only in this loopback probe")
    parser.add_argument("--fault-gate", action="store_true")
    parser.add_argument("--reduced", action="store_true")
    opts = parser.parse_args()
    output = opts.output.resolve()
    output.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="daoblade-afang-", ignore_cleanup_errors=True) as scratch:
        temp = Path(scratch)
        database = temp / "local.sqlite3"
        os.environ["DAOBLADE_DATABASE"] = str(database)
        os.environ["SECRET_KEY"] = "disposable-afang-probe"
        from app import create_app
        import sword_cultivation
        app = create_app({"DATABASE": str(database), "TESTING": True, "GOLD_FIRE_TUNING_FIXTURE": True,
                          "GOLD_FIRE_SLAM_FIXTURE": True, "MAX_CONTENT_LENGTH": 32 * 1024 * 1024})
        def snapshot():
            with sqlite3.connect(database) as connection:
                return {table:connection.execute(f"SELECT * FROM {table} ORDER BY 1").fetchall()
                        for (table,) in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")
                        if table.startswith(("journey","save"))}

        if opts.baseline:
            from flask import send_from_directory
            original = opts.baseline.resolve() / "static"
            assert (original / "js/afang-experience.js").is_file()

            @app.before_request
            def original_assets():
                if request.method == "GET" and request.path.startswith("/static/"):
                    filename = request.path.removeprefix("/static/")
                    if filename in {"js/game.js", "js/scene-ui.js", "js/afang-experience.js",
                                    "css/afang-experience.css", "data/afang-experience.json"} or filename.startswith("sprites/afang-v1/"):
                        return send_from_directory(original, filename)
        writes = []
        frames = output / "frames"
        if opts.record:
            frames.mkdir(exist_ok=True)

        @app.before_request
        def audit():
            if auditing and request.method in ("POST","PUT","DELETE","PATCH") and request.path.startswith("/api/"):
                writes.append(request.path)

        @app.post("/_afang_sample_frames")
        def receive_frames():
            assert opts.record
            for image in request.files.getlist("frames"):
                assert image.filename.isdecimal() and image.mimetype=="image/png"
                image.save(frames/(image.filename+".png"))
            return "",204

        if opts.record:
            @app.post("/_afang_audit_jpg")
            def jpg_frames():
                if request.headers.get("X-Afang-Capture") != "local":
                    return "", 403
                for image in request.files.getlist("frames"):
                    if not image.filename.isdecimal() or image.mimetype != "image/jpeg":
                        return "", 400
                    image.save(output/f"frame{int(image.filename):05d}.jpg")
                return "", 204

        auditing = False
        with app.test_client() as client:
            loaded = client.get("/api/journey").get_json()
            build = loaded["state"][sword_cultivation.KEY]
            values = {key:build[key] for key in sword_cultivation.EDITABLE}
            values["slots"] = ["metal_thrust", "fire_brand", None, None]
            configured = client.post("/api/journey", json={"action":"cultivate","revision":loaded["revision"],
                                                            "owner_id":None,"cultivation_v2":values})
            assert configured.status_code==200, configured.get_json()
            started = client.post("/api/journey",json={"action":"start","revision":configured.get_json()["revision"],
                                                       "owner_id":None,"realm_id":"wood","map_id":"ridge"})
            assert started.status_code==200, started.get_json()
            expected = started.get_json()["state"]["active_trial"]["id"]
            assert client.get("/api/saves").status_code == 200

        initial = snapshot()
        auditing = True

        server = make_server("127.0.0.1",0,app,request_handler=Quiet,threaded=True)
        thread = threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        profile = temp / "chrome"
        chrome = os.environ.get("DAOBLADE_CHROME_BIN",r"C:\Program Files\Google\Chrome\Application\chrome.exe")
        try:
            with subprocess.Popen([chrome,"--headless=new","--no-first-run","--remote-debugging-port=0",
                                   f"--user-data-dir={profile}","about:blank"],
                                  stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as process:
                try:
                    active=profile/"DevToolsActivePort"
                    for _ in range(160):
                        if active.exists() and active.stat().st_size: break
                        time.sleep(.1)
                    mode="afang-graybox=1" if opts.graybox else "afang-test-gate=1" if opts.fault_gate else "afang-test-reduced=1" if opts.reduced else ""
                    url=f"http://127.0.0.1:{server.server_port}/"+("?"+mode if mode else "")
                    result=subprocess.run(["node","--experimental-websocket",str(ROOT/"tools/afang106.cjs"),
                                           active.read_text().splitlines()[0],url,str(output),
                                           str(int(opts.mobile)),str(int(opts.record)),expected],
                                          capture_output=True,encoding="utf8",timeout=720 if opts.record else 250)
                    if result.returncode: raise RuntimeError(result.stderr)
                finally:
                    process.terminate()
                    process.wait(timeout=15)
        finally:
            server.shutdown()
            thread.join(timeout=10)

        assert not writes,writes
        assert initial==snapshot(),"The Afang test changed official save contents or revision."
        proof=json.loads(result.stdout)
        proof["saved_trial_preserved"]=True
        proof["persistent_api_writes"]=writes
        (output/"audit.json").write_text(json.dumps(proof,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
        print(json.dumps(proof,ensure_ascii=False))


if __name__=="__main__":
    main()

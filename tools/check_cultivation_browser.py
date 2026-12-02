"""Chrome smoke for production entry points with a separate, disposable database."""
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


def check(output, older):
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
        probe = (ROOT / "tools/probes/cultivation071.js").read_text(encoding="utf-8")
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
                    subprocess.run(
                        ["node", "--experimental-websocket", str(ROOT / "tools/shanhe-cdp.cjs"),
                         port, f"http://127.0.0.1:{server.server_port}/", "1366", "768", str(output)],
                        check=True, timeout=75,
                    )
                finally:
                    if process.poll() is None:
                        process.terminate()
                        process.wait(timeout=10)
        finally:
            server.shutdown()


if __name__ == "__main__":
    destination = ROOT / "work/cultivation-071"
    destination.mkdir(parents=True, exist_ok=True)
    # An earlier run's screenshot may still be open in an image viewer on Windows.
    run = Path(tempfile.mkdtemp(prefix="run-", dir=destination))
    print(f"Chrome evidence: {run}", flush=True)
    check(run / "071-legacy.png", True)
    check(run / "071-fresh.png", False)

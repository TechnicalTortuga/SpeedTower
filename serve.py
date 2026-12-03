#!/usr/bin/env python3
"""Build and serve SpeedTower locally, independently of Codex."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import subprocess
import sys
import webbrowser


class LocalHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Always pick up the latest local build when refreshing the browser.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000,
                        help="local port (default: 8000)")
    parser.add_argument("--no-build", action="store_true",
                        help="serve the existing dist/ folder without Node/npm")
    parser.add_argument("--open", action="store_true",
                        help="open the game in your default browser")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")

    root = Path(__file__).resolve().parent
    dist = root / "dist"
    if not args.no_build:
        npm = shutil.which("npm")
        if npm is None:
            parser.error("npm was not found. Install Node.js, or use --no-build "
                         "if dist/ has already been built.")
        if not (root / "node_modules").is_dir():
            parser.error("Dependencies are missing. Run npm ci --ignore-scripts "
                         "in the project folder first.")
        print("Building SpeedTower…", flush=True)
        result = subprocess.run([npm, "--ignore-scripts", "run", "build"], cwd=root)
        if result.returncode:
            return result.returncode

    if not (dist / "index.html").is_file():
        parser.error("dist/index.html is missing. Run without --no-build first.")

    handler = partial(LocalHandler, directory=str(dist))
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    except OSError as error:
        parser.error(f"Could not start the server: {error}. "
                     "Try a different --port.")

    url = f"http://127.0.0.1:{args.port}/"
    print(f"\nSpeedTower is running at {url}", flush=True)
    print("Keep this Terminal open. Press Ctrl+C to stop.\n", flush=True)
    with server:
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped SpeedTower.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

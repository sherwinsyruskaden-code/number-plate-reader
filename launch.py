"""One local server and one supervised serial worker."""

import multiprocessing as mp
import os
import socket
import sys
import threading
from pathlib import Path

import uvicorn


def process_jobs():
    from worker import run

    run()


if __name__ == "__main__":
    os.chdir(Path(__file__).resolve().parent)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8010
    with socket.socket() as s:
        s.bind(("127.0.0.1", port))
    if not Path("frontend/dist/index.html").exists():
        raise SystemExit("Build the dashboard with npm --prefix frontend run build")
    from database import init

    init()
    server = uvicorn.Server(uvicorn.Config("api:app", host="127.0.0.1", port=port))
    worker = mp.Process(target=process_jobs, daemon=True)
    worker.start()

    def monitor():
        worker.join()
        if not server.should_exit:
            print(
                "Processing worker exited. Closing the API. Check the worker messages above.", flush=True
            )
            server.should_exit = True

    threading.Thread(target=monitor, daemon=True).start()
    try:
        server.run()
    finally:
        server.should_exit = True
        if worker.is_alive():
            worker.terminate()
        worker.join(timeout=10)

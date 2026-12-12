#!/usr/bin/env python3
"""最小 SPA 静态服务器：存在的文件直接返回，其余路径回退 index.html。"""
import functools
import http.server
import sys
from pathlib import Path


def main(root: str, port: int) -> None:
    root_path = Path(root).resolve()

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(root_path), **kwargs)

        def do_GET(self):  # noqa: N802
            path = self.path.split("?", 1)[0]
            candidate = (root_path / path.lstrip("/")).resolve()
            try:
                candidate.relative_to(root_path)
            except ValueError:
                self.send_error(403)
                return
            if path != "/" and candidate.is_file():
                return super().do_GET()
            self.path = "/index.html"
            return super().do_GET()

    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"serving {root_path} at http://127.0.0.1:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 8123)

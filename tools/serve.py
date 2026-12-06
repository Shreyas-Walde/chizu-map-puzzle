#!/usr/bin/env python3
"""Local dev server that never lets the browser cache files, so every reload shows your latest edits.

    python3 tools/serve.py          # http://localhost:5173 (and your LAN IP, for phones)
    python3 tools/serve.py 8000     # pick another port
"""
import http.server
import os
import socket
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def lan_ip():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(('10.255.255.255', 1))  # no packet is sent; this just picks the outgoing interface
            return s.getsockname()[0]
    except OSError:
        return None


if __name__ == '__main__':
    ip = lan_ip()
    print(f'Chizu Puzzle running at http://localhost:{PORT}' + (f'  (phone on same Wi-Fi: http://{ip}:{PORT})' if ip else ''))
    http.server.ThreadingHTTPServer(('0.0.0.0', PORT), NoCacheHandler).serve_forever()

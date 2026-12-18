"""Servidor demonstrativo, limitado ao próprio computador."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .service import InvalidAction, Pilot

ROOT = Path(__file__).resolve().parent
STATIC = {'/': ('index.html', 'text/html'), '/pilot.js': ('pilot.js', 'text/javascript'), '/pilot.css': ('pilot.css', 'text/css')}
CSP = "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"


def create_server(port=8765, db_path=None):
    pilot = Pilot(db_path if db_path is not None else ROOT / 'pilot.local.sqlite3')

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(5)

        def log_message(self, *args):
            pass

        def send_payload(self, status, data, content_type):
            self.send_response(status)
            self.send_header('Content-Type', content_type + '; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Security-Policy', CSP)
            self.send_header('Referrer-Policy', 'no-referrer')
            self.end_headers()
            self.wfile.write(data)

        def respond(self, status, data):
            self.send_payload(status, json.dumps(data, ensure_ascii=False).encode(), 'application/json')

        def allowed(self, for_write=False):
            host = self.headers.get('Host')
            port = self.server.server_port
            if host not in (f'127.0.0.1:{port}', f'localhost:{port}'):
                self.respond(403, {'error': 'Acesso restrito ao endereço local.'})
                return False
            origin = self.headers.get('Origin')
            if origin is not None and origin != 'http://' + host:
                self.respond(403, {'error': 'Origem não autorizada.'})
                return False
            if for_write and self.headers.get('Sec-Fetch-Site') in ('cross-site', 'same-site'):
                self.respond(403, {'error': 'Origem não autorizada.'})
                return False
            return True

        def do_GET(self):
            if not self.allowed():
                return
            if self.path == '/api/state':
                self.respond(200, pilot.state())
            elif self.path in STATIC:
                path, kind = STATIC[self.path]
                try:
                    data = (ROOT / path).read_bytes()
                except FileNotFoundError:
                    self.respond(404, {'error': 'Página indisponível.'})
                else:
                    self.send_payload(200, data, kind)
            else:
                self.respond(404, {'error': 'Rota não encontrada.'})

        def do_POST(self):
            if not self.allowed(for_write=True):
                return
            if self.path != '/api/action':
                self.respond(404, {'error': 'Rota não encontrada.'})
                return
            if self.headers.get_content_type() != 'application/json':
                self.respond(415, {'error': 'Use application/json.'})
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 1 <= length <= 512 or self.headers.get('Transfer-Encoding'):
                    raise InvalidAction('Pedido inválido ou acima do limite.')
                payload = json.loads(self.rfile.read(length))
                if not isinstance(payload, dict) or not isinstance(payload.get('action'), str):
                    raise InvalidAction('Informe uma ação válida.')
                allowed_keys = {'action','sector'} if payload['action']=='sector' else {'action'}
                if payload.keys()!=allowed_keys or ('sector' in payload and not isinstance(payload['sector'],str)):
                    raise InvalidAction('Campos não aceitos na demonstração.')
                self.respond(200, pilot.apply(payload['action'], payload.get('sector')))
            except (UnicodeError, ValueError) as exc:
                self.respond(400, {'error': str(exc) if isinstance(exc, InvalidAction) else 'Ação ou dados inválidos para esta etapa.'})

    return ThreadingHTTPServer(('127.0.0.1', port), Handler)


def main():
    parser = argparse.ArgumentParser(description='Piloto local com dados fictícios. Não envia e-mails.')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--db', type=Path, help='Arquivo SQLite local de uma sessão de teste.')
    args = parser.parse_args()
    with create_server(args.port, args.db) as server:
        print(f'Piloto local: http://127.0.0.1:{server.server_port}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()

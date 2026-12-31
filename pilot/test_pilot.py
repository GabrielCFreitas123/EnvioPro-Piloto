import http.client
import json
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path

from pilot.server import create_server
from pilot.service import InvalidAction, Pilot


class PilotTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'test.sqlite3'
        self.pilot = Pilot(self.path)

    def reviewed(self, sector='Imóveis'):
        self.pilot.apply('load')
        self.pilot.apply('sector', sector)
        return self.pilot.apply('review')

    def test_consent_idempotency_and_persistence(self):
        self.assertFalse(self.pilot.state()['loaded'])
        with self.assertRaises(InvalidAction):
            self.pilot.apply('campaign')
        s = self.reviewed()
        self.assertEqual(s['metrics'], dict(valid=4, eligible=2, attempts=0, returns=0))
        self.assertEqual(len(s['contacts']), 6)
        self.assertEqual(len([c for c in s['contacts'] if c['status']=='Repetido']), 1)
        self.assertEqual(len([c for c in s['contacts'] if c['status']=='Inválido']), 1)
        self.assertEqual(self.pilot.apply('campaign')['metrics']['attempts'], 2)
        self.assertEqual(self.pilot.apply('campaign')['metrics']['attempts'], 2)
        with self.assertRaises(InvalidAction):
            self.pilot.apply('sector', 'Veículos')
        s=self.pilot.apply('reply')
        self.assertEqual([p['email'] for p in s['pending']], ['ana@example.test'])
        self.assertTrue(any('automática' in m for m in s['history']))
        self.assertEqual(self.pilot.apply('reply'), s)
        s=self.pilot.apply('unsubscribe')
        self.assertEqual(s['metrics']['eligible'], 1)
        self.assertEqual(self.pilot.apply('unsubscribe'), s)
        s=self.pilot.apply('second')
        self.assertEqual(s['metrics']['attempts'], 3)
        self.assertIn('Ana Exemplo', s['history'][-1])
        self.assertNotIn('Bia Exemplo', s['history'][-1])
        self.assertEqual(self.pilot.apply('second'), s)
        self.assertEqual(Pilot(self.path).state(), s)

    def test_import_decisions_and_sector(self):
        """Um endereço válido não é necessariamente elegível para a campanha."""
        s = self.reviewed()
        self.assertEqual(
            [(c['name'], c['status'], c['reason']) for c in s['contacts']],
            [
                ('Ana Exemplo', 'Válido', 'Autorização fictícia'),
                ('Bia Exemplo', 'Válido', 'Autorização fictícia'),
                ('Caio Exemplo', 'Válido', 'Sem autorização'),
                ('Dani Exemplo', 'Válido', 'Autorização fictícia'),
                ('Ana Repetida', 'Repetido', 'E-mail duplicado'),
                ('Endereço Inválido', 'Inválido', 'Formato inválido'),
            ],
        )
        self.assertEqual(s['contacts'][0]['email'], s['contacts'][4]['email'])
        self.assertEqual(s['metrics']['valid'], 4)
        self.assertEqual(s['metrics']['eligible'], 2)

        # Mudar o setor não altera a qualidade da planilha, mas exige nova revisão.
        s = self.pilot.apply('sector', 'Veículos')
        self.assertEqual(s['metrics']['valid'], 4)
        self.assertEqual(s['metrics']['eligible'], 1)
        self.assertFalse(s['reviewed'])
        with self.assertRaises(InvalidAction):
            self.pilot.apply('campaign')

        self.pilot.apply('review')
        self.pilot.apply('campaign')
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute(
                'SELECT campaign, email FROM attempts ORDER BY campaign, email'
            ).fetchall(), [(1, 'dani@example.test')])

    def test_campaign_rollback_on_second_insert(self):
        """Uma falha na segunda gravação não deve deixar campanha parcial."""
        before = self.reviewed()
        # A falha é provocada apenas no SQLite temporário deste teste.
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("""
                CREATE TRIGGER simulate_failure BEFORE INSERT ON attempts
                WHEN NEW.email = 'bia@example.test'
                BEGIN
                    SELECT RAISE(ABORT, 'falha simulada');
                END
            """)

        with self.assertRaisesRegex(sqlite3.IntegrityError, 'falha simulada'):
            self.pilot.apply('campaign')

        # Nem tentativas nem histórico da campanha sobrevivem ao rollback.
        self.assertEqual(Pilot(self.path).state(), before)
        with closing(sqlite3.connect(self.path)) as db, db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM attempts').fetchone(), (0,))
            db.execute('DROP TRIGGER simulate_failure')

        # Corrigida a falha, uma nova execução grava as duas tentativas.
        retry = self.pilot.apply('campaign')
        self.assertEqual(retry['metrics']['attempts'], 2)
        self.assertEqual(self.pilot.apply('campaign'), retry)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute(
                'SELECT campaign, email FROM attempts ORDER BY campaign, email'
            ).fetchall(), [(1, 'ana@example.test'), (1, 'bia@example.test')])

    def test_reply_rollback_and_retry_when_followup_fails(self):
        """Uma resposta útil não pode ficar registrada sem o retorno de Ana."""
        self.reviewed()
        before = self.pilot.apply('campaign')

        # Só no banco temporário: simula a falha entre os eventos e a fila.
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("""
                CREATE TRIGGER fail_followup BEFORE INSERT ON followups
                BEGIN
                    SELECT RAISE(ABORT, 'falha na fila');
                END
            """)

        with self.assertRaisesRegex(sqlite3.IntegrityError, 'falha na fila'):
            self.pilot.apply('reply')

        # Se ana-util sobrevivesse, o piloto ignoraria a nova tentativa.
        self.assertEqual(Pilot(self.path).state(), before)
        with closing(sqlite3.connect(self.path)) as db, db:
            self.assertEqual(db.execute('SELECT id FROM events').fetchall(), [])
            self.assertEqual(db.execute('SELECT email FROM followups').fetchall(), [])
            db.execute('DROP TRIGGER fail_followup')

        retry = self.pilot.apply('reply')
        self.assertEqual([p['email'] for p in retry['pending']], ['ana@example.test'])
        self.assertEqual(len(retry['history']), len(before['history']) + 2)
        self.assertEqual(Pilot(self.path).apply('reply'), retry)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute(
                'SELECT id FROM events ORDER BY id'
            ).fetchall(), [('ana-util',), ('bia-auto',)])

    def test_read_only_sql_guide(self):
        """Reproduz as três consultas documentadas em pilot/README.md."""
        self.reviewed()
        for action in ('campaign', 'campaign', 'reply', 'unsubscribe', 'second', 'second'):
            self.pilot.apply(action)

        # Uma conexão independente, como a usada por quem consulta o relatório.
        with closing(sqlite3.connect(self.path.as_uri() + '?mode=ro', uri=True)) as db:
            self.assertEqual(db.execute(
                'SELECT campaign, COUNT(*) AS tentativas FROM attempts '
                'GROUP BY campaign ORDER BY campaign'
            ).fetchall(), [(1, 2), (2, 1)])
            self.assertEqual(db.execute(
                'SELECT a.campaign, a.email FROM attempts AS a '
                'JOIN blocked AS b ON b.email = a.email ORDER BY a.campaign, a.email'
            ).fetchall(), [(1, 'bia@example.test')])
            pending_sql = 'SELECT email FROM followups WHERE complete = 0 ORDER BY email'
            self.assertEqual(db.execute(pending_sql).fetchall(), [('ana@example.test',)])
            with self.assertRaisesRegex(sqlite3.OperationalError, "readonly"):
                db.execute('DELETE FROM attempts')
            # Uma tentativa de escrita rejeitada pode abrir uma transação.
            db.rollback()

            # O relatório acompanha mudanças persistidas sem alterar o histórico.
            self.pilot.apply('complete')
            self.assertEqual(db.execute(pending_sql).fetchall(), [])
            self.pilot.apply('reopen')
            self.assertEqual(db.execute(pending_sql).fetchall(), [('ana@example.test',)])
            self.assertEqual(db.execute('SELECT COUNT(*) FROM attempts').fetchone(), (3,))

    def test_followup_reopen_and_reset(self):
        self.reviewed()
        self.pilot.apply('campaign')
        self.pilot.apply('reply')
        s = self.pilot.apply('complete')
        self.assertEqual(s['pending'], [])
        self.assertEqual([p['email'] for p in s['completed']], ['ana@example.test'])
        self.assertEqual(self.pilot.apply('complete'), s)
        self.assertEqual(self.pilot.apply('reply'), s)
        s=self.pilot.apply('reopen')
        self.assertEqual(len(s['pending']), 1)
        self.assertEqual(s['completed'], [])
        self.assertEqual(self.pilot.apply('reopen'), s)
        s=self.pilot.apply('reset')
        self.assertEqual(s['metrics'], dict(valid=0, eligible=0, attempts=0, returns=0))
        self.assertEqual(s['history'], [])
        self.assertEqual(s['completed'], [])
        self.assertFalse(Pilot(self.path).state()['loaded'])

    def test_other_sector_and_guard(self):
        self.reviewed('Veículos')
        s=self.pilot.apply('campaign')
        self.assertEqual(s['metrics']['attempts'], 1)
        self.assertIn('Dani Exemplo', s['history'][-1])
        self.assertFalse(s['actions']['reply'])
        for action in ('reply','complete','second','unsubscribe'):
            with self.assertRaises(InvalidAction):
                self.pilot.apply(action)


class ApiTest(unittest.TestCase):
    def test_http_routes_and_permissions(self):
        with tempfile.TemporaryDirectory() as tmp, create_server(0, Path(tmp)/'http.sqlite3') as server:
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            try:
                port=server.server_port
                base=f'http://127.0.0.1:{port}'
                def req(method,path,body=None,headers=None):
                    conn=http.client.HTTPConnection('127.0.0.1',port,timeout=3)
                    try:
                        conn.request(method,path,body,headers or {})
                        response=conn.getresponse()
                        return response.status,json.loads(response.read())
                    finally:
                        conn.close()
                self.assertEqual(req('GET','/api/state')[0],200)
                self.assertEqual(req('GET','/pilot.local.sqlite3')[0],404)
                json_headers={'Content-Type':'application/json','Origin':base}
                self.assertEqual(req('POST','/api/action','{"action":"load"}',dict(json_headers,Origin='http://example.test'))[0],403)
                self.assertEqual(req('POST','/api/action','{"action":"load"}',{'Content-Type':'text/plain'})[0],415)
                self.assertEqual(req('POST','/api/action','{"action":"campaign"}',json_headers)[0],400)
                self.assertEqual(req('POST','/api/action','{"action":"load","email":"x"}',json_headers)[0],400)
                status,s=req('POST','/api/action','{"action":"load"}',json_headers)
                self.assertEqual(status,200)
                self.assertTrue(s['loaded'])
            finally:
                server.shutdown()
                thread.join(timeout=3)


    def test_rejected_http_actions_preserve_reviewed_campaign(self):
        """A API rejeita pedidos inválidos sem alterar a campanha fictícia revisada."""
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'rejected.sqlite3'
            with create_server(0, path) as server:
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    port = server.server_port
                    base = f'http://127.0.0.1:{port}'
                    json_headers = {'Content-Type': 'application/json', 'Origin': base}

                    def req(method, route, body=None, headers=None):
                        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=3)
                        try:
                            conn.request(method, route, body, headers or {})
                            response = conn.getresponse()
                            return response.status, json.loads(response.read())
                        finally:
                            conn.close()

                    for payload in (
                        {'action': 'load'},
                        {'action': 'sector', 'sector': 'Imóveis'},
                        {'action': 'review'},
                    ):
                        self.assertEqual(
                            req('POST', '/api/action', json.dumps(payload), json_headers)[0],
                            200,
                        )
                    status, before = req('GET', '/api/state')
                    self.assertEqual(status, 200)
                    self.assertTrue(before['reviewed'])
                    self.assertEqual(before['metrics']['attempts'], 0)

                    campaign = '{"action":"campaign"}'
                    invalid_requests = [
                        ('host externo', campaign, dict(json_headers, Host='example.test'), 403),
                        ('origem externa', campaign, dict(json_headers, Origin='http://example.test'), 403),
                        ('contexto cross-site', campaign, dict(json_headers, **{'Sec-Fetch-Site': 'cross-site'}), 403),
                        ('JSON incompleto', '{"action":', json_headers, 400),
                        ('campo extra', '{"action":"campaign","email":"ana@example.test"}', json_headers, 400),
                        ('corpo acima do limite', campaign + ' ' * 512, json_headers, 400),
                    ]
                    for name, body, headers, expected in invalid_requests:
                        with self.subTest(case=name):
                            status, result = req('POST', '/api/action', body, headers)
                            self.assertEqual(status, expected)
                            self.assertIn('error', result)
                            self.assertEqual(req('GET', '/api/state'), (200, before))

                    # A rejeição não bloqueia o uso legítimo da demonstração local.
                    status, after = req('POST', '/api/action', campaign, json_headers)
                    self.assertEqual(status, 200)
                    self.assertEqual(after['metrics']['attempts'], 2)
                    self.assertEqual(Pilot(path).state(), after)
                finally:
                    server.shutdown()
                    thread.join(timeout=3)


    def test_followup_survives_http_server_restart(self):
        """O estado da fila é recuperado do SQLite após reiniciar a API local."""
        from contextlib import contextmanager

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'restart.sqlite3'

            @contextmanager
            def running_api():
                with create_server(0, path) as server:
                    thread = threading.Thread(target=server.serve_forever, daemon=True)
                    thread.start()
                    port = server.server_port

                    def req(action=None, **fields):
                        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=3)
                        try:
                            if action is None:
                                conn.request('GET', '/api/state')
                            else:
                                conn.request(
                                    'POST', '/api/action',
                                    json.dumps(dict(action=action, **fields)),
                                    {'Content-Type': 'application/json',
                                     'Origin': f'http://127.0.0.1:{port}'},
                                )
                            response = conn.getresponse()
                            self.assertEqual(response.status, 200)
                            return json.loads(response.read())
                        finally:
                            conn.close()

                    try:
                        yield req
                    finally:
                        server.shutdown()
                        thread.join(timeout=3)

            with running_api() as req:
                req('load')
                req('sector', sector='Imóveis')
                req('review')
                req('campaign')
                pending = req('reply')
                self.assertEqual([p['email'] for p in pending['pending']], ['ana@example.test'])
                self.assertEqual(pending['metrics']['attempts'], 2)

            # Uma nova instância do servidor usa o mesmo arquivo, não a memória anterior.
            with running_api() as req:
                self.assertEqual(req(), pending)
                completed = req('complete')
                self.assertEqual(completed['pending'], [])
                self.assertEqual(completed['completed'], pending['pending'])
                self.assertEqual(completed['metrics']['returns'], 0)
                self.assertEqual(req('reply'), completed)
                self.assertEqual(req('complete'), completed)

            with running_api() as req:
                self.assertEqual(req(), completed)
                reopened = req('reopen')
                self.assertEqual(reopened['pending'], pending['pending'])
                self.assertEqual(reopened['completed'], [])
                self.assertEqual(reopened['metrics'], pending['metrics'])
                self.assertEqual(reopened['history'][:-2], pending['history'])
                self.assertEqual(req('reopen'), reopened)

            with running_api() as req:
                self.assertEqual(req(), reopened)
                self.assertEqual(req('reply'), reopened)
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute(
                    'SELECT email, complete FROM followups ORDER BY email'
                ).fetchall(), [('ana@example.test', 0)])
                self.assertEqual(db.execute(
                    'SELECT COUNT(*) FROM attempts'
                ).fetchone(), (2,))


    def test_concurrent_campaign_and_reply_are_idempotent(self):
        """Dois pedidos simultâneos não duplicam tentativas, eventos ou retornos."""
        from concurrent.futures import ThreadPoolExecutor

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'concurrent.sqlite3'
            with create_server(0, path) as server:
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                port = server.server_port

                def req(action=None, **fields):
                    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
                    try:
                        if action is None:
                            conn.request('GET', '/api/state')
                        else:
                            conn.request(
                                'POST', '/api/action',
                                json.dumps(dict(action=action, **fields)),
                                {'Content-Type': 'application/json',
                                 'Origin': f'http://127.0.0.1:{port}'},
                            )
                        response = conn.getresponse()
                        self.assertEqual(response.status, 200)
                        return json.loads(response.read())
                    finally:
                        conn.close()

                def simultaneous(action):
                    start = threading.Barrier(2)

                    def worker():
                        start.wait(timeout=5)
                        return req(action)

                    with ThreadPoolExecutor(max_workers=2) as pool:
                        first, second = (pool.submit(worker) for _ in range(2))
                        return first.result(), second.result()

                try:
                    req('load')
                    req('sector', sector='Imóveis')
                    before = req('review')

                    # Dois clientes HTTP pedem a mesma campanha fictícia.
                    first, second = simultaneous('campaign')
                    self.assertEqual(first, second)
                    self.assertEqual(first['metrics']['attempts'], 2)
                    self.assertEqual(len(first['history']), len(before['history']) + 1)
                    self.assertEqual(req(), first)

                    # Duas notificações da mesma resposta só geram um retorno.
                    first, second = simultaneous('reply')
                    self.assertEqual(first, second)
                    self.assertEqual([p['email'] for p in first['pending']], ['ana@example.test'])
                    self.assertEqual(first['metrics']['attempts'], 2)
                    self.assertEqual(len(first['history']), len(before['history']) + 3)
                    self.assertEqual(req(), first)

                    with closing(sqlite3.connect(path)) as db:
                        self.assertEqual(db.execute(
                            'SELECT campaign, email FROM attempts ORDER BY campaign, email'
                        ).fetchall(), [(1, 'ana@example.test'), (1, 'bia@example.test')])
                        self.assertEqual(db.execute(
                            'SELECT id FROM events ORDER BY id'
                        ).fetchall(), [('ana-util',), ('bia-auto',)])
                        self.assertEqual(db.execute(
                            'SELECT email, complete FROM followups'
                        ).fetchall(), [('ana@example.test', 0)])
                finally:
                    server.shutdown()
                    thread.join(timeout=3)


if __name__=='__main__':
    unittest.main()

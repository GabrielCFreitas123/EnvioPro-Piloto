import http.client
import json
import tempfile
import threading
import unittest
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


if __name__=='__main__':
    unittest.main()

"""Regras e estado persistente de uma campanha estritamente fictícia."""
import re
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path

from simulacao.importador_original import spreadsheet_contacts

FIXTURE = Path(__file__).resolve().parents[1] / 'public' / 'modelo-enviopro-consorcio.csv'
SECTORS = ('Imóveis', 'Veículos')
ANA, BIA = 'ana@example.test', 'bia@example.test'
ACTIONS = ('load', 'sector', 'review', 'campaign', 'reply', 'unsubscribe', 'second', 'complete', 'reopen', 'reset')
SCHEMA = '''
CREATE TABLE IF NOT EXISTS control(id INTEGER PRIMARY KEY CHECK(id=1), loaded INTEGER DEFAULT 0, sector TEXT, reviewed INTEGER DEFAULT 0);
INSERT OR IGNORE INTO control(id) VALUES (1);
CREATE TABLE IF NOT EXISTS attempts(campaign INTEGER NOT NULL, email TEXT NOT NULL, PRIMARY KEY(campaign,email));
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS blocked(email TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS followups(email TEXT PRIMARY KEY, complete INTEGER NOT NULL CHECK(complete IN (0,1)));
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, message TEXT NOT NULL);
'''

class InvalidAction(ValueError):
    pass


def fixture():
    rows, seen = [], set()
    sectors = {'imovel': 'Imóveis', 'veiculo': 'Veículos'}
    base = spreadsheet_contacts(FIXTURE.name, FIXTURE.read_bytes())
    for item in base:
        if not (item['name'] or item['email']):
            continue
        email = item['email']
        sector = sectors.get(item['asset_type'], 'A classificar')
        valid = bool(re.fullmatch(r'[^\s@,;<>]+@[^\s@,;<>]+\.test', email))
        duplicate = valid and email in seen
        if valid:
            seen.add(email)
        allowed = False
        try:
            date.fromisoformat(item['consent_at'])
            allowed = item['consent_source'] == 'formulário fictício'
        except ValueError:
            pass
        status, reason = ('Válido', 'Autorização fictícia')
        if not valid:
            status, reason = 'Inválido', 'Formato inválido'
        elif duplicate:
            status, reason = 'Repetido', 'E-mail duplicado'
        elif not allowed:
            reason = 'Sem autorização'
        rows.append(dict(name=item['name'], email=email, sector=sector, status=status, reason=reason))
    return rows


class Pilot:
    def __init__(self, path):
        self.path = str(path)
        self.rows = fixture()
        self.people = {c['email']: {'name': c['name'], 'email': c['email']} for c in self.rows if c['status'] == 'Válido'}
        with closing(self.connect()) as db:
            db.executescript(SCHEMA)

    def connect(self):
        return sqlite3.connect(self.path, timeout=5)

    def _state(self, db):
        loaded, sector, reviewed = db.execute('SELECT loaded,sector,reviewed FROM control WHERE id=1').fetchone()
        blocked = {e for e, in db.execute('SELECT email FROM blocked')}
        attempts = set(db.execute('SELECT campaign,email FROM attempts'))
        events = {e for e, in db.execute('SELECT id FROM events')}
        first = any(campaign == 1 for campaign, _ in attempts)
        second = any(campaign == 2 for campaign, _ in attempts)
        replies, opted = 'ana-util' in events, BIA in blocked
        contacts = [] if not loaded else [dict(c, reason='Descadastro registrado') if c['email'] in blocked and c['status']=='Válido' else dict(c) for c in self.rows]
        eligible = [c['email'] for c in contacts if c['sector']==sector and c['status']=='Válido' and c['reason']=='Autorização fictícia']
        pending = [self.people[email] for email, in db.execute('SELECT email FROM followups WHERE complete=0 ORDER BY email')]
        complete = [self.people[email] for email, in db.execute('SELECT email FROM followups WHERE complete=1 ORDER BY email')]
        actions = dict(load=not loaded, sector=bool(loaded and not first), review=bool(eligible and not first), campaign=bool(reviewed and eligible), reply=bool(first and sector=='Imóveis'), unsubscribe=replies, second=bool(opted and eligible), complete=bool(pending), reopen=bool(complete), reset=bool(loaded))
        phase = 'segunda' if second else 'descadastro' if opted else 'respostas' if replies else 'primeira' if first else 'revisada' if reviewed else 'lista' if loaded else 'inicial'
        state = dict(loaded=bool(loaded), sector=sector, reviewed=bool(reviewed), phase=phase, contacts=contacts,
                     metrics=dict(valid=sum(c['status']=='Válido' for c in contacts), eligible=len(eligible), attempts=len(attempts), returns=len(pending)),
                     pending=pending, completed=complete, history=[m for m, in db.execute('SELECT message FROM history ORDER BY id')], actions=actions)
        return state, eligible, events

    def state(self):
        with closing(self.connect()) as db, db:
            db.execute('BEGIN')
            return self._state(db)[0]

    @staticmethod
    def _log(db, message):
        db.execute('INSERT INTO history(message) VALUES(?)', (message,))

    def apply(self, action, sector=None):
        if action not in ACTIONS:
            raise InvalidAction('Ação desconhecida.')
        if (action == 'sector' and sector not in SECTORS) or (action != 'sector' and sector is not None):
            raise InvalidAction('Escolha Imóveis ou Veículos apenas na seleção de público.')
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            s, eligible, events = self._state(db)
            if action == 'reset':
                for stmt in ('DELETE FROM attempts','DELETE FROM events','DELETE FROM blocked','DELETE FROM followups','DELETE FROM history','UPDATE control SET loaded=0,sector=NULL,reviewed=0 WHERE id=1'):
                    db.execute(stmt)
            elif ((action=='load' and s['loaded'])
                    or (action=='sector' and s['loaded'] and sector==s['sector'])
                    or (action=='review' and s['reviewed'])):
                pass
            elif ((action=='complete' and not s['pending'] and s['completed'])
                    or (action=='reopen' and not s['completed'] and s['pending'])):
                pass
            elif not s['actions'][action]:
                raise InvalidAction('Ação indisponível neste ponto da demonstração.')
            elif action=='load':
                db.execute('UPDATE control SET loaded=1 WHERE id=1')
            elif action=='sector':
                db.execute('UPDATE control SET sector=?,reviewed=0 WHERE id=1', (sector,))
            elif action=='review':
                db.execute('UPDATE control SET reviewed=1 WHERE id=1')
            elif action in ('campaign','second'):
                number=1 if action=='campaign' else 2
                new=[]
                for email in eligible:
                    if db.execute('INSERT OR IGNORE INTO attempts VALUES(?,?)',(number,email)).rowcount:
                        new.append(self.people[email]['name'])
                if new:
                    self._log(db,f'Campanha {number} simulada: '+', '.join(new)+'. Nenhum e-mail foi enviado.')
            elif action=='reply' and 'ana-util' not in events:
                for key in ('ana-util','bia-auto'):
                    db.execute('INSERT INTO events VALUES(?)',(key,))
                db.execute('INSERT OR IGNORE INTO followups VALUES(?,0)',(ANA,))
                self._log(db,'Ana Exemplo · Resposta útil: retorno pendente.')
                self._log(db,'Bia Exemplo · Resposta automática: não entra na fila.')
            elif action=='unsubscribe':
                if db.execute('INSERT OR IGNORE INTO blocked VALUES(?)',(BIA,)).rowcount:
                    db.execute('INSERT INTO events VALUES(?)',('bia-sair',))
                    db.execute('DELETE FROM followups WHERE email=?',(BIA,))
                    self._log(db,'Bia Exemplo · Descadastro: bloqueada nas próximas campanhas.')
            elif action in ('complete','reopen'):
                is_complete = int(action=='complete')
                item=s['pending' if is_complete else 'completed'][0]
                db.execute('UPDATE followups SET complete=? WHERE email=?',(is_complete,item['email']))
                self._log(db,item['name']+(' · Retorno concluído.' if is_complete else ' · Retorno reaberto.'))
            return self._state(db)[0]

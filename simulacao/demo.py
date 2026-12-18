"""Demonstração local: apenas dados sintéticos; nenhuma conexão de rede."""
import sqlite3
from pathlib import Path

def banco():
    db = sqlite3.connect(":memory:")
    db.executescript(Path(__file__).with_name("schema.sql").read_text(encoding="utf-8"))
    return db

def simular(db, campanha):
    with db:
        return db.execute("""
            INSERT INTO tentativa (campanha_id, contato_id)
            SELECT c.id, p.id FROM campanha c JOIN contato p ON p.setor = c.setor
            WHERE c.id = ? AND c.revisada = 1 AND p.consentiu = 1 AND p.bloqueio IS NULL
            ON CONFLICT (campanha_id, contato_id) DO NOTHING
        """, (campanha,)).rowcount

def processar(db, chave, campanha, contato, tipo):
    with db:
        if not db.execute("SELECT 1 FROM tentativa WHERE campanha_id=? AND contato_id=?",
                          (campanha, contato)).fetchone():
            return "revisar vínculo"
        novo = db.execute("INSERT INTO evento VALUES (?, ?, ?, ?) ON CONFLICT(chave) DO NOTHING",
                          (chave, campanha, contato, tipo)).rowcount
        if not novo:
            return "duplicado"
        if tipo in ("descadastro", "falha_permanente"):
            db.execute("UPDATE contato SET bloqueio=? WHERE id=?", (tipo, contato))
            db.execute("DELETE FROM retorno WHERE contato_id=?", (contato,))
        elif tipo == "resposta":
            db.execute("""
                INSERT INTO retorno
                SELECT ?, id FROM contato WHERE id=? AND bloqueio IS NULL
                ON CONFLICT(campanha_id, contato_id) DO NOTHING
            """, (campanha, contato))
        return "registrado"

def exemplo(db):
    with db:
        db.executemany("INSERT INTO contato VALUES (?,?,?,?,NULL)", [
            (1,"ana@example.test","Agro",1), (2,"bia@example.test","Agro",1),
            (3,"caio@example.test","Agro",1), (4,"dani@example.test","Agro",1),
            (5,"eva@example.test","Veículos",1), (6,"gui@example.test","Agro",0),
        ])
        db.executemany("INSERT INTO campanha VALUES (?,?,?,?)", [
            (1,"Agro: campanha de exemplo","Agro",1), (2,"Agro: segunda campanha","Agro",0),
        ])

if __name__ == "__main__":
    with banco() as db:
        exemplo(db)
        print("Primeira campanha (tentativas simuladas):", simular(db, 1))
        print("Reexecução (novas tentativas):", simular(db, 1))
        for chave, contato, tipo in [
            ("e1",1,"resposta"), ("e2",2,"automatica"), ("e3",3,"descadastro"),
            ("e4",4,"falha_permanente"), ("e1",1,"resposta"), ("e5",5,"resposta"),
        ]:
            print(chave, tipo, "→", processar(db, chave, 1, contato, tipo))
        print("Contatos para retornar:", [x[0] for x in db.execute(
            "SELECT email FROM retorno JOIN contato ON contato.id = retorno.contato_id")])
        print("Segunda campanha sem revisão:", simular(db, 2))
        with db:
            db.execute("UPDATE campanha SET revisada=1 WHERE id=2")
        print("Segunda campanha revisada:", simular(db, 2))

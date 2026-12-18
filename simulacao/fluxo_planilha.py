"""Prova de integração por uma planilha fixa. Não usa dados reais nem rede."""
import re
from datetime import date
from pathlib import Path
from demo import banco, processar, simular
from importador_original import spreadsheet_contacts

ARQUIVO = Path(__file__).resolve().parents[1] / "public" / "modelo-enviopro-consorcio.csv"

def tem_autorizacao_ficticia(registro):
    try:
        date.fromisoformat(registro["consent_at"])
    except ValueError:
        return False
    return registro["consent_source"] == "formulário fictício"

def executar():
    registros = spreadsheet_contacts(ARQUIVO.name, ARQUIVO.read_bytes())
    setores = {"imovel": "Imóveis", "veiculo": "Veículos"}
    validos, invalidos, repetidos = {}, 0, 0
    for r in registros:
        if not any(r[k] for k in ("name", "email", "phone", "credit_range", "lead_source", "assigned_to", "consent_source", "consent_at")) and r["asset_type"] == "nao_informado" and r["lead_stage"] == "novo":
            continue
        email = r["email"]
        if not re.fullmatch(r"[^\s@,;<>]+@[^\s@,;<>]+\.test", email):
            invalidos += 1
        elif email in validos:
            repetidos += 1
        else:
            validos[email] = r
    db = banco()
    try:
        with db:
            db.execute("INSERT INTO campanha VALUES (1,'Exemplo de imóveis','Imóveis',1)")
            db.executemany("INSERT INTO contato (email,setor,consentiu) VALUES (?,?,?)", [
                (email, setores.get(r["asset_type"], "A classificar"), tem_autorizacao_ficticia(r))
                for email, r in validos.items()
            ])
        tentativas = simular(db, 1)
        ids = dict(db.execute("SELECT email,id FROM contato"))
        processar(db, "evento-ana", 1, ids["ana@example.test"], "resposta")
        processar(db, "evento-bia", 1, ids["bia@example.test"], "automatica")
        retornos = [r[0] for r in db.execute(
            "SELECT email FROM retorno JOIN contato ON contato.id = retorno.contato_id ORDER BY email"
        )]
        return dict(validos=len(validos), invalidos=invalidos, repetidos=repetidos,
                    tentativas=tentativas, novas_na_reexecucao=simular(db, 1), retornos=retornos)
    finally:
        db.close()

if __name__ == "__main__":
    import json
    print(json.dumps(executar(), indent=2, ensure_ascii=False))

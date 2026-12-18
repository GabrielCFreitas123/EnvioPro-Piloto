import unittest
from demo import banco, exemplo, processar, simular

class Fluxo(unittest.TestCase):
    def setUp(self):
        self.db = banco()
        self.addCleanup(self.db.close)
        exemplo(self.db)

    def test_selecao_e_reexecucao(self):
        self.assertEqual(simular(self.db, 1), 4)
        self.assertEqual(simular(self.db, 1), 0)
        self.assertEqual(self.db.execute("SELECT contato_id FROM tentativa ORDER BY contato_id").fetchall(),
                         [(1,), (2,), (3,), (4,)])

    def test_campanha_sem_revisao(self):
        self.assertEqual(simular(self.db, 2), 0)

    def test_resposta_auto_duplicacao_e_vinculo(self):
        simular(self.db, 1)
        self.assertEqual(processar(self.db, "r", 1, 1, "resposta"), "registrado")
        self.assertEqual(processar(self.db, "r", 1, 1, "resposta"), "duplicado")
        processar(self.db, "r2", 1, 1, "resposta")
        processar(self.db, "a", 1, 2, "automatica")
        self.assertEqual(processar(self.db, "x", 1, 5, "resposta"), "revisar vínculo")
        self.assertEqual(self.db.execute("SELECT contato_id FROM retorno").fetchall(), [(1,)])

    def test_descadastro_e_falha_bloqueiam_futuras_campanhas(self):
        simular(self.db, 1)
        processar(self.db, "r", 1, 3, "resposta")
        processar(self.db, "d", 1, 3, "descadastro")
        processar(self.db, "f", 1, 4, "falha_permanente")
        processar(self.db, "r2", 1, 3, "resposta")
        self.assertEqual(self.db.execute("SELECT * FROM retorno").fetchall(), [])
        with self.db:
            self.db.execute("UPDATE campanha SET revisada=1 WHERE id=2")
        self.assertEqual(simular(self.db, 2), 2)
        self.assertEqual(self.db.execute(
            "SELECT contato_id FROM tentativa WHERE campanha_id=2 ORDER BY contato_id"
        ).fetchall(), [(1,), (2,)])

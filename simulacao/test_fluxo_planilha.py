import unittest
from fluxo_planilha import executar

class PlanilhaCompartilhada(unittest.TestCase):
    def test_resultado_do_fluxo(self):
        self.assertEqual(executar(), {
            "validos": 4, "invalidos": 1, "repetidos": 1,
            "tentativas": 2, "novas_na_reexecucao": 0,
            "retornos": ["ana@example.test"],
        })

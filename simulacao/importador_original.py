import csv
import io
import re
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path


def normalized_column(value):
    plain = unicodedata.normalize("NFKD", str(value or ""))
    return "".join(character.lower() for character in plain if character.isalnum())


def mapped_value(value, aliases, default):
    normalized = normalized_column(value)
    return aliases.get(normalized, default)


def spreadsheet_contacts(filename, payload):
    extension = Path(filename).suffix.lower()
    if extension == ".csv":
        text_data = payload.decode("utf-8-sig")
        sample = text_data[:4096]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        table = list(csv.reader(io.StringIO(text_data), dialect))
    elif extension == ".xlsx":
        with zipfile.ZipFile(io.BytesIO(payload)) as workbook:
            if sum(item.file_size for item in workbook.infolist()) > 20_000_000:
                raise ValueError("Planilha descompactada muito grande")
            shared = []
            if "xl/sharedStrings.xml" in workbook.namelist():
                root = ET.fromstring(workbook.read("xl/sharedStrings.xml"))
                shared = ["".join(node.text or "" for node in item.iter() if node.tag.endswith("}t")) for item in root]
            sheets = sorted(name for name in workbook.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name))
            if not sheets:
                raise ValueError("Planilha sem abas")
            root = ET.fromstring(workbook.read(sheets[0]))
            table = []
            for row in (node for node in root.iter() if node.tag.endswith("}row")):
                values = {}
                for cell in (node for node in row if node.tag.endswith("}c")):
                    reference = cell.attrib.get("r", "A1")
                    letters = re.match(r"[A-Z]+", reference)
                    if not letters:
                        continue
                    column_index = 0
                    for letter in letters.group(0):
                        column_index = column_index * 26 + ord(letter) - 64
                    cell_type = cell.attrib.get("t")
                    text_nodes = [node.text or "" for node in cell.iter() if node.tag.endswith("}t")]
                    value_nodes = [node.text or "" for node in cell if node.tag.endswith("}v")]
                    value = "".join(text_nodes) if cell_type == "inlineStr" else (value_nodes[0] if value_nodes else "")
                    if cell_type == "s" and value.isdigit() and int(value) < len(shared):
                        value = shared[int(value)]
                    values[column_index - 1] = value
                if values:
                    table.append([values.get(index, "") for index in range(max(values) + 1)])
                if len(table) > 5001:
                    break
    else:
        raise ValueError("Formato não aceito")
    if not table:
        raise ValueError("Planilha vazia")
    headers = {normalized_column(value): index for index, value in enumerate(table[0])}
    def column(*names):
        return next((headers[name] for name in names if name in headers), None)
    name_index = column("nome", "name", "cliente", "lead")
    email_index = column("email", "correioeletronico")
    if name_index is None or email_index is None:
        raise ValueError("Cabeçalhos ausentes")
    indexes = {
        "phone": column("telefone", "celular", "whatsapp", "fone"),
        "asset_type": column("interesse", "tipodeconsorcio", "bem", "produto"),
        "credit_range": column("faixadecredito", "credito", "valorcredito", "cartadecredito"),
        "lead_stage": column("etapa", "etapacomercial", "status", "funil"),
        "lead_source": column("origem", "origemdolead", "canal"),
        "assigned_to": column("responsavel", "vendedor", "consultor"),
        "consent_source": column("origemconsentimento", "fontedoconsentimento", "provaconsentimento"),
        "consent_at": column("dataconsentimento", "consentidoem", "datadaautorizacao"),
    }
    asset_aliases = {"imovel": "imovel", "imoveis": "imovel", "casa": "imovel", "veiculo": "veiculo", "veiculos": "veiculo", "carro": "veiculo", "moto": "moto", "motocicleta": "moto", "servico": "servicos", "servicos": "servicos", "pesado": "pesados", "pesados": "pesados", "caminhao": "pesados"}
    stage_aliases = {"novo": "novo", "novolead": "novo", "contatado": "contatado", "simulacao": "simulacao", "simulacaoenviada": "simulacao", "negociacao": "negociacao", "emnegociacao": "negociacao", "fechado": "fechado", "vendafechada": "fechado", "ganho": "fechado", "perdido": "perdido"}
    def cell(row, key, limit):
        index = indexes[key]
        return str(row[index] if index is not None and index < len(row) else "").strip()[:limit]
    result = []
    for row in table[1:5001]:
        name = str(row[name_index] if name_index < len(row) else "").strip()[:120]
        email = str(row[email_index] if email_index < len(row) else "").strip().lower()[:254]
        result.append({
            "name": name, "email": email, "phone": cell(row, "phone", 30),
            "asset_type": mapped_value(cell(row, "asset_type", 80), asset_aliases, "nao_informado"),
            "credit_range": cell(row, "credit_range", 80),
            "lead_stage": mapped_value(cell(row, "lead_stage", 80), stage_aliases, "novo"),
            "lead_source": cell(row, "lead_source", 120), "assigned_to": cell(row, "assigned_to", 120),
            "consent_source": cell(row, "consent_source", 180), "consent_at": cell(row, "consent_at", 40),
        })
    return result

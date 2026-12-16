#!/usr/bin/env python3
"""
Gera src/data/taco.json a partir da Tabela Brasileira de Composição de
Alimentos (TACO) — NEPA/UNICAMP, 4ª edição revisada e ampliada (2011).

Fonte oficial:
  https://www.nepa.unicamp.br/publicacoes/tabela-taco-excel/
  Planilha: https://www.nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/Taco-4a-Edicao.xlsx

Licença da obra (ficha catalográfica da TACO):
  "É permitida a reprodução parcial ou total desta obra, desde que citada a fonte."
  © 2011 Núcleo de Estudos e Pesquisas em Alimentação – NEPA/UNICAMP.

Como citar:
  NÚCLEO DE ESTUDOS E PESQUISAS EM ALIMENTAÇÃO (NEPA). Tabela Brasileira de
  Composição de Alimentos (TACO). 4. ed. rev. e ampl. Campinas: NEPA-UNICAMP, 2011.

Uso:
  python scripts/import-taco/import_taco.py                 # tenta a planilha oficial e usa o espelho normalizado se necessário
  python scripts/import-taco/import_taco.py --csv arquivo.csv
  python scripts/import-taco/import_taco.py --xlsx Taco-4a-Edicao.xlsx   # requer openpyxl

O CSV espelho (brolesi/taco, dados derivados da TACO) é usado apenas como
conveniência de download quando o site do NEPA limita requisições; os valores
são os da TACO 4ª edição, arredondados para 1 casa decimal na saída.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import sys
import urllib.request
from datetime import date

OFFICIAL_XLSX = "https://www.nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/Taco-4a-Edicao.xlsx"
MIRROR_CSV = "https://raw.githubusercontent.com/brolesi/taco/main/data/processed/taco/taco_composicao.csv"
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "src", "data", "taco.json")

CITATION = (
    "NEPA/UNICAMP. Tabela Brasileira de Composição de Alimentos (TACO). "
    "4. ed. rev. e ampl. Campinas: NEPA-UNICAMP, 2011."
)
LICENSE = (
    "É permitida a reprodução parcial ou total desta obra, desde que citada a fonte. "
    "© 2011 NEPA/UNICAMP."
)


def download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Shotsy import-taco)"})
    with urllib.request.urlopen(req, timeout=60) as response:
        return response.read()


def num(value) -> float:
    if value is None:
        return 0.0
    text = str(value).strip().replace(",", ".")
    if not text or text.lower() in {"na", "nd", "-", "tr", "trace"}:
        return 0.0
    try:
        return round(float(text), 1)
    except ValueError:
        return 0.0


def normalize_name(name: str) -> str:
    return " ".join(str(name).strip().split())


def parse_csv(text: str):
    reader = csv.DictReader(io.StringIO(text))
    items = []
    for index, row in enumerate(reader, start=1):
        name = normalize_name(row.get("descricao") or row.get("descrição") or "")
        if not name:
            continue
        items.append(
            {
                "id": f"taco-{index:03d}",
                "name": name,
                "category": normalize_name(row.get("categoria") or "Outros"),
                "kcal": num(row.get("energia_kcal")),
                "protein": num(row.get("proteina_g")),
                "carbs": num(row.get("carboidrato_g")),
                "fat": num(row.get("lipideos_g")),
                "fiber": num(row.get("fibra_g")),
            }
        )
    return items


def parse_xlsx(path: str):
    try:
        from openpyxl import load_workbook  # type: ignore
    except Exception as exc:  # pragma: no cover
        raise SystemExit("openpyxl não instalado. Rode: pip install openpyxl (ou use --csv).") from exc

    workbook = load_workbook(path, read_only=True, data_only=True)
    sheet = workbook[workbook.sheetnames[0]]
    rows = list(sheet.iter_rows(values_only=True))
    header_index = None
    columns: dict[str, int] = {}
    for index, row in enumerate(rows[:20]):
        labels = [str(cell or "").strip().lower() for cell in row]
        if any("descrição" in label or "descricao" in label for label in labels):
            header_index = index
            for col, label in enumerate(labels):
                if "descrição" in label or "descricao" in label:
                    columns["name"] = col
                elif "categoria" in label:
                    columns["category"] = col
                elif "energia" in label and "kcal" in label:
                    columns["kcal"] = col
                elif "proteína" in label or "proteina" in label:
                    columns["protein"] = col
                elif "carboidrato" in label:
                    columns["carbs"] = col
                elif "lipídeos" in label or "lipidios" in label:
                    columns["fat"] = col
                elif "fibra" in label:
                    columns["fiber"] = col
            break
    if header_index is None or "name" not in columns:
        raise SystemExit("Cabeçalho da planilha oficial não reconhecido; use --csv.")

    items = []
    for row in rows[header_index + 1 :]:
        raw_name = row[columns["name"]] if columns["name"] < len(row) else None
        if not raw_name:
            continue
        name = normalize_name(raw_name)
        if not name:
            continue
        index = len(items) + 1
        get = lambda key: row[columns[key]] if key in columns and columns[key] < len(row) else None
        items.append(
            {
                "id": f"taco-{index:03d}",
                "name": name,
                "category": normalize_name(get("category") or "Outros"),
                "kcal": num(get("kcal")),
                "protein": num(get("protein")),
                "carbs": num(get("carbs")),
                "fat": num(get("fat")),
                "fiber": num(get("fiber")),
            }
        )
    return items


def main():
    parser = argparse.ArgumentParser(description="Importa a TACO 4ª edição para src/data/taco.json")
    parser.add_argument("--csv", help="caminho de um CSV normalizado da TACO")
    parser.add_argument("--xlsx", help="caminho da planilha oficial Taco-4a-Edicao.xlsx (requer openpyxl)")
    args = parser.parse_args()

    source = "TACO 4ª edição (NEPA/UNICAMP, 2011)"
    if args.csv:
        with open(args.csv, encoding="utf-8-sig") as handle:
            items = parse_csv(handle.read())
    elif args.xlsx:
        items = parse_xlsx(args.xlsx)
    else:
        try:
            data = download(OFFICIAL_XLSX)
            tmp = os.path.join(os.environ.get("TEMP", "/tmp"), "Taco-4a-Edicao.xlsx")
            with open(tmp, "wb") as handle:
                handle.write(data)
            items = parse_xlsx(tmp)
            source = "Planilha oficial Taco-4a-Edicao.xlsx (NEPA/UNICAMP, 2011)"
        except (Exception, SystemExit) as exc:
            print(f"Aviso: planilha oficial indisponível ({exc}); usando espelho normalizado da TACO.", file=sys.stderr)
            raw = download(MIRROR_CSV)
            items = parse_csv(raw.decode("utf-8-sig"))
            source = "TACO 4ª edição via CSV normalizado (valores NEPA/UNICAMP, 2011)"

    payload = {
        "source": source,
        "citation": CITATION,
        "license": LICENSE,
        "generatedAt": date.today().isoformat(),
        "count": len(items),
        "items": items,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
    print(f"TACO: {len(items)} alimentos -> {os.path.relpath(OUT)}")


if __name__ == "__main__":
    main()

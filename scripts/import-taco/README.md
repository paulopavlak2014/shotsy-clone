# Importação da TACO

Gera `src/data/taco.json` (carregado sob demanda pela tela **Alimentação**) a partir da
**Tabela Brasileira de Composição de Alimentos (TACO)** — NEPA/UNICAMP, 4ª edição
revisada e ampliada, 2011.

## Fonte e licença

- Página oficial: https://www.nepa.unicamp.br/publicacoes/tabela-taco-excel/
- Planilha oficial: https://www.nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/Taco-4a-Edicao.xlsx
- Licença (ficha catalográfica da obra): *“É permitida a reprodução parcial ou total desta obra,
  desde que citada a fonte.”* © 2011 NEPA/UNICAMP.
- Citação: **NEPA/UNICAMP. Tabela Brasileira de Composição de Alimentos (TACO). 4. ed. rev. e ampl.
  Campinas: NEPA-UNICAMP, 2011.**
- A citação e a licença aparecem em **Ajustes → Sobre** e nos relatórios.

O script tenta baixar a planilha oficial; quando o site do NEPA limita requisições, usa como
conveniência o CSV normalizado do repositório `brolesi/taco` (valores derivados da TACO 4ª
edição). Os valores não são inventados nem editados manualmente.

## Como regenerar

```bash
# opção 1: planilha oficial (requer openpyxl: pip install openpyxl)
python scripts/import-taco/import_taco.py --xlsx Taco-4a-Edicao.xlsx

# opção 2: CSV normalizado da TACO
python scripts/import-taco/import_taco.py --csv taco_composicao.csv

# opção 3: automático (tenta a oficial e cai no espelho normalizado)
python scripts/import-taco/import_taco.py
```

Campos gerados por 100 g: `kcal`, `protein`, `carbs`, `fat`, `fiber`, além de `name` e `category`.

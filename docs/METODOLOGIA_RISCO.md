# Metodologia de risco e regras de alerta (versão 1.0)

> **O que é:** um indicador de **prioridade de atenção** por município, calculado de forma transparente a partir dos focos de calor do INPE.
> **O que não é:** uma previsão de que um incêndio vai ocorrer, um modelo de aprendizado de máquina, nem um índice validado cientificamente. Pesos e limites abaixo são **parâmetros iniciais escolhidos pela equipe**, sem calibração contra dados históricos de incêndios. Precisam ser revisados com especialistas antes de qualquer uso operacional.

Código: `backend/app/risk/engine.py` (cálculo) e `backend/app/risk/config.py` (parâmetros). Testes: `backend/tests/test_risk.py`.

## Quais municípios são classificados
Apenas municípios com **ao menos um foco nos últimos 7 dias**. A janela é fixa (7 dias, comparada aos 7 dias anteriores) e **não muda com o período escolhido nos filtros** — a interface informa isso.

## Fatores
Cada fator é normalizado para 0–1 (`valor ÷ teto`, limitado a 1).

| Fator | Como é medido | Teto (100%) | Peso padrão |
|---|---|---|---|
| Volume | focos nos últimos 7 dias | 30 focos | 0,35 |
| Concentração 24 h | focos nas últimas 24 h | 10 focos | 0,15 |
| Tendência | crescimento % dos últimos 7 dias sobre os 7 anteriores | +100 % | 0,15 |
| Risco de fogo (INPE) | média do campo `risco_fogo` dos focos dos últimos 7 dias | 1,0 | 0,25 |
| Dias sem chuva (INPE) | média de `numero_dias_sem_chuva` dos focos recentes | 15 dias | 0,10 |

**Fórmula:** `pontuação = 100 × Σ(peso × fator) ÷ Σ(pesos dos fatores disponíveis)`

### Fatores indisponíveis
Se um fator não puder ser calculado, ele é **omitido e os pesos restantes são renormalizados** (nunca é preenchido com zero ou valor inventado). Cada resultado mostra quais fatores foram usados e a limitação correspondente:
- **Tendência** exige pelo menos 3 focos nos 7 dias anteriores (parâmetro `min_focos_periodo_anterior`). Sem isso, não é calculada — o que é comum nas primeiras semanas após começar a coletar dados.
- **Risco de fogo / dias sem chuva**: ignoram valores ausentes ou sentinela (`-999`, negativos, fora de 0–1).

### O que NÃO está integrado
Histórico longo da região, dados meteorológicos independentes, áreas protegidas, uso do solo, relevo. Citados na especificação do projeto, **não são usados** e a interface não os apresenta como disponíveis.

## Categorias (pontuação 0–100)
| Categoria | Faixa |
|---|---|
| Baixo | < 25 |
| Moderado | 25 a < 50 |
| Alto | 50 a < 75 |
| Muito alto | ≥ 75 |

Os limites e pesos podem ser alterados por administradores em **Configurações → Análise de risco**; cada mudança é validada (limites crescentes, pesos não negativos) e gravada na **auditoria** com valores anteriores e novos.

## Confiança do resultado
- **alta**: os 5 fatores disponíveis e ≥ 3 focos.
- **média**: ≥ 4 fatores e ≥ 3 focos.
- **baixa**: demais casos (por exemplo, menos de 3 focos).

## Regras de alerta
Geradas após cada sincronização que inseriu registros novos. Um alerta por regra, município e dia (UTC); alertas existentes não são recriados.

| Regra | Condição | Prioridade |
|---|---|---|
| `risco_categoria` | categoria de risco ∈ níveis configurados (padrão: alto, muito alto) | muito alto → crítica; alto → alta |
| `surto_24h` | ≥ N focos em 24 h no município (N padrão: 10) | ≥ N → alta; ≥ 2N → crítica |

Cada alerta guarda motivo, fonte, região, data, estado (aberto/lido/resolvido) e histórico de alterações. Alertas **não são confirmação de incêndio**.

## Limitações gerais
- Foco de calor ≠ incêndio confirmado; um foco pode cobrir até ~5 km; vários focos podem ser o mesmo evento; ausência de foco não prova ausência de fogo (FAQ do INPE).
- Satélites diferentes têm sensibilidades diferentes; a mistura de satélites afeta contagens e comparações.
- Municípios grandes tendem a acumular mais focos sem que isso signifique maior risco relativo (não há normalização por área).
- O INPE pode corrigir ou complementar registros; o Anhangá não reprocessa dias antigos além do dia anterior ao último arquivo diário lido.

## Evolução para aprendizado de máquina
A arquitetura permite trocar `compute_risk_areas` por outro modelo mantendo o formato de saída. Só faz sentido com: série histórica longa (anos) de focos **e** de ocorrências/área queimada para validação; separação temporal entre treino e teste; métricas comparadas com este baseline. Até lá, este indicador é o baseline.

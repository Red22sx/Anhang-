# Estratégia de sincronização

Código: `backend/app/services/sync.py`, `runner.py`, `backend/app/ingestion/inpe.py`.

## Quando roda
- **Automática**: tarefa de segundo plano no processo da API, a cada `SYNC_INTERVAL_MINUTES` (mínimo efetivo 10 — periodicidade dos arquivos do INPE). Desative com `SYNC_ENABLED=false`.
- **Manual**: administradores, em Configurações → Dados do INPE (`POST /api/v1/admin/sync`, retorna 202) ou `python -m app.cli sync`.
- A interface **nunca** dispara importação: ela só lê o que já está no banco.

## O que baixa
1. Lista os arquivos diários e de 10 min (HTML de diretório).
2. **Diários**: dos últimos `BACKFILL_DAYS` dias na 1ª execução; depois, do **dia anterior ao último diário lido** em diante (arquivos recentes podem ter sido parciais — o do dia corrente era bem menor que os anteriores).
3. **10 min** (se `SYNC_USE_10MIN=true`): apenas arquivos mais novos que o último processado, no máximo 300 por execução.

## Validação e deduplicação
- Linhas fora de `MONITORED_STATES` contam como "fora do escopo" (comparação sem acentos/caixa).
- Coordenadas fora da faixa, não numéricas ou data inválida → linha **inválida**, contada e descartada.
- Chave natural = satélite + lat/lon (4 casas) + instante; índice único no banco. Repetições dentro do arquivo e entre arquivos (10 min × diário) **não duplicam**.

## Garantias
- Um arquivo = uma transação. Falha em um arquivo não afeta os já gravados.
- O marcador de progresso só avança enquanto os arquivos têm sucesso em sequência; um arquivo com erro é **refeito** na próxima rodada.
- Fonte fora do ar → rodada `failed`; **dados anteriores permanecem** e a interface mostra "Fonte indisponível" + última sincronização bem-sucedida.
- Só uma sincronização por vez (trava no processo + verificação de rodada `running` no banco). Rodadas `running` há mais de 30 min são marcadas como falha (processo morto).
- Tentativas HTTP: 3, com espera crescente; 4xx (exceto 429) não são repetidos.

## Estados exibidos
`atualizado` (última rodada ok há ≤ `STALE_AFTER_MINUTES`), `desatualizado`, `parcial`, `indisponível` (última rodada falhou), `sem sincronização`, `demonstração`.

## Três horários distintos
| Campo | Significado |
|---|---|
| `observed_at` | horário do registro na fonte (UTC) |
| `collected_at` | quando o Anhangá coletou |
| `last_success_at` | fim da última sincronização sem erros |

A interface evita o termo "tempo real": mostra a defasagem real (última sincronização e registro mais recente).

## Limitações
- No plano gratuito do Render o serviço hiberna após ~15 min ocioso: o agendador só roda com o serviço acordado e retoma na próxima ativação (o marcador de progresso evita buracos; a janela de 10 min cobre até 300 arquivos ≈ 50 h). Um ping externo em `/api/v1/health` reduz o problema.
- Não verificado: acesso do Render ao servidor do INPE.
- Vários processos da API (ex.: `--workers 4`) teriam agendadores concorrentes; a verificação no banco reduz, mas não elimina corridas. Para o MVP, use um único processo.
- Reprocessamento de dias antigos corrigidos pelo INPE não é feito.

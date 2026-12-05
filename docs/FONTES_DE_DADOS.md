# Fontes de dados

## INPE – Programa Queimadas (focos de calor)
- Portal: https://data.inpe.br/queimadas/
- Dados abertos: https://data.inpe.br/queimadas/dados-abertos/
- FAQ: https://data.inpe.br/queimadas/faq/

### O que foi verificado (em 20/10/2026)
Por listagem de diretório e leitura de um arquivo real, no servidor de dados abertos:

| Produto | Endereço base (`INPE_BASE_URL`) | Padrão de arquivo |
|---|---|---|
| Focos a cada 10 min | `…/focos/csv/10min/` | `focos_10min_AAAAMMDD_HHMM.csv` |
| Focos diário (Brasil) | `…/focos/csv/diario/Brasil/` | `focos_diario_br_AAAAMMDD.csv` |

`INPE_BASE_URL` padrão: `https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv`. Existem também os produtos mensal e anual (não usados no MVP).

**Colunas observadas** (separador vírgula; lat/lon com espaços à esquerda):
`id, lat, lon, data_hora_gmt, satelite, municipio, estado, pais, municipio_id, estado_id, pais_id, numero_dias_sem_chuva, precipitacao, risco_fogo, bioma, frp`

Só `lat`, `lon` e `data_hora_gmt` são obrigatórios para o Anhangá; o restante é aproveitado quando existe. `numero_dias_sem_chuva = -999` indica sem informação (vira nulo). `frp` pode vir vazio (ex.: alguns satélites). `data_hora_gmt` é UTC.

### O que a documentação do INPE diz (FAQ)
- Novas detecções entram na base ~a cada 10 minutos após controle de qualidade; algumas estatísticas atualizam até 4×/dia porque há dados que chegam depois.
- O satélite de referência (AQUA/MODIS) é usado para séries de longo prazo; **o Anhangá usa todos os satélites listados nos arquivos**, então suas contagens **não são comparáveis** à série de referência do INPE.
- Um foco **não é** um incêndio; um incêndio grande gera muitos focos; o mesmo evento pode ser detectado por vários satélites; um foco pode cobrir até ~5 km.
- Dados livres; citar conforme ABNT NBR 6023 ("INPE – Banco de Dados de Queimadas", com data de acesso).

### Lacunas conhecidas
- A página de dados abertos não traz dicionário de colunas nem termos de uso detalhados; os campos acima foram inferidos de um arquivo real. Confirme com o INPE antes de publicar.
- O leitor automático bloqueado pelo `robots.txt` do portal `data.inpe.br` não foi contornado; as páginas do portal foram consultadas por busca e pelo FAQ, e os arquivos pelo servidor `dataserver-coids.inpe.br`.
- Neste ambiente de desenvolvimento (nuvem) o shell **não alcançou** o servidor do INPE (bloqueio de rede). **A ingestão foi testada com respostas simuladas, e ainda não foi executada contra o INPE de verdade.** Veja `README.md` → "Primeira sincronização real".

## Mapa-base
OpenStreetMap (`tile.openstreetmap.org`), com atribuição exibida no mapa. Respeite a política de uso de tiles do OSM (https://operations.osmfoundation.org/policies/tiles/); para uso intenso/publicação, use um provedor próprio.

## Dados de demonstração
`python -m app.cli seed-demo` + `DEMO_MODE=true`. Registros marcados `is_demo`, fonte "DEMONSTRAÇÃO — DADOS FICTÍCIOS", municípios "DEMO – ÁREA nn". Nesse modo, os dados reais ficam **ocultos** (e vice-versa); há faixa de aviso permanente na interface e no CSV.

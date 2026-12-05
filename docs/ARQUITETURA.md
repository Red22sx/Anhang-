# Arquitetura

```
 INPE (CSV 10 min / diário)
        │  HTTP (httpx, 3 tentativas)
        ▼
 ingestion/inpe.py ──► services/sync.py ──► SQLite (data/anhanga.db)
   (cliente + parser)    (plano, dedup,        ▲   (SQLAlchemy; troca por
                          transações)          │    PostgreSQL via DATABASE_URL)
                                               │
 risk/engine.py ◄── services/analytics.py ◄────┤
 services/alerts.py                            │
        ▲                                      │
        └────────────── api/* (FastAPI, /api/v1) ◄── frontend (React + Vite)
                                                       services/api.ts → páginas
```

## Camadas (backend/app)
| Pasta | Responsabilidade |
|---|---|
| `core/` | configuração (.env), banco, migrações, segurança, tempo |
| `models/` | tabelas SQLAlchemy |
| `schemas/` | modelos Pydantic de entrada/saída |
| `ingestion/` | **só** falar com o INPE e interpretar CSV (sem banco) |
| `services/` | sincronização, consultas/filtros, análises, alertas, demo, agendador |
| `risk/` | metodologia de risco e seus parâmetros |
| `api/` | rotas finas: validam parâmetros e chamam os serviços |
| `cli.py` | manutenção (init-db, sync, hash-password, seed-demo) |

## Frontend (frontend/src)
`services/` (único ponto de contato com a API + tipos) → `hooks/` (`useAsync`) → `context/` (tema, preferências, autenticação, status) → `components/` reutilizáveis → `pages/` + `features/` (mapa, gráficos) → `layouts/`. Estilos: `styles/tokens.css` define **todas** as cores nos temas claro/escuro; componentes só usam variáveis. O mapa (Leaflet) é carregado sob demanda (`lazy`).

## Decisões e motivos
- **SQLite + SQLAlchemy**: zero instalação local; `DATABASE_URL` permite PostgreSQL depois (o código evita SQL específico). Datas em UTC, sem fuso.
- **Migrações próprias (`core/migrations.py`)**: tabela `schema_migrations` + funções numeradas; suficiente para o MVP e substituível por Alembic.
- **Ingestão fora da API de leitura**: abrir uma página nunca baixa dados; a interface funciona com o INPE fora do ar.
- **Agendador no próprio processo** (asyncio): evita Redis/Celery; custo: um único processo da API (ver `ESTRATEGIA_SINCRONIZACAO.md`).
- **Risco em pandas sobre 14 dias de focos**: simples e explicável; recalculado a cada consulta (sem cache). Se ficar lento com todo o Brasil, adicionar cache/tabela materializada.
- **Token HMAC próprio em vez de JWT/OAuth**: sem dependência extra para um único administrador; trocar por biblioteca madura se houver mais usuários.
- **Fuso**: armazenamento UTC; exibição e agrupamento diário no fuso escolhido (padrão `America/Manaus`).
- **Recharts 2.x** (a 3.x existe; mantida a 2.x por estabilidade da API usada).

## Pontos de extensão
- Novos estados: `MONITORED_STATES`. Novas camadas do mapa: componente em `features/monitoring` + endpoint próprio.
- Novos modelos de risco: substituir `compute_risk_areas` mantendo o formato.
- Notificações: consumir `generate_alerts` (retorna os alertas criados) — **ainda não implementado**.

## Hospedagem (Render)
Um único serviço web: o `uvicorn` serve a API em `/api/v1/*` e, por último, o frontend compilado (`frontend/dist`) com fallback para `index.html` nas rotas do React (`app/web.py`). Em produção o banco é PostgreSQL (`DATABASE_URL`, normalizada para `postgresql+psycopg://`); em desenvolvimento, SQLite. O agendador roda dentro do processo da API, portanto use **um único processo**. Ver `render.yaml` e `render-build.sh`.

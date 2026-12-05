# Plano de testes e resultados

## Como executar
```powershell
# Backend (pasta backend/, venv ativo)
python -m pytest
# Frontend (pasta frontend/)
npm test
npm run typecheck
npm run build
```

## Resultados da última execução (20–21/10/2026, ambiente Linux, Python 3.13, Node 22)
| Suíte | Resultado |
|---|---|
| Backend `pytest` | **51 passaram** |
| Frontend `vitest` | **51 passaram** (6 arquivos) |
| `tsc` (tipos) | sem erros |
| `vite build` | gerado com sucesso |
| Fumaça manual | API real em modo demonstração + frontend no Chromium: 7 endpoints 200; páginas renderizam em tema claro, escuro e 390 px, sem erros de console |

**Não executado ainda:** ingestão contra o servidor real do INPE (rede bloqueada no ambiente de desenvolvimento); teste no Windows/PowerShell/VS Code; teste em dispositivos móveis reais; auditoria automática de acessibilidade (axe/Lighthouse); teste de carga.

## Resultados (versão 0.2.0)
- Backend: **70 testes** passando em SQLite e **70 passando em PostgreSQL 16 real** (`TEST_DATABASE_URL`).
- Frontend: **51 testes** (Vitest), `tsc --noEmit` e `vite build` sem erros.
- Servidor em modo produção (comando do Render, `PORT`, Postgres 16): `/api/v1/health`, rotas do React, 404 de arquivo/rota inexistente, CSP e HSTS conferidos; no Chromium (Playwright) sem violações de CSP.
- **Não testado:** deploy real no Render; sincronização real com o INPE; Windows; navegadores além do Chromium.

## Cobertura por tema
- `test_web.py`: rotas do SPA, 404 de API/arquivos, travessia de diretório, cabeçalhos, HSTS só em produção, SECRET_KEY fraca recusada, URL do Postgres normalizada, `DATA_DIR`, seed de demonstração sem duplicar.
**Backend**
- `test_parser.py`: normalização, sentinelas (-999) → nulo, linhas inválidas, filtro de estado sem acentos, duplicatas no arquivo, colunas ausentes, página HTML de erro, conteúdo vazio.
- `test_sync.py` (servidor INPE simulado): inserção por estado, **sem duplicar** na 2ª rodada, fonte fora do ar preserva dados, arquivo inválido → "parcial" sem avançar marcador, trava de concorrência, rodada travada antiga é recuperada, janela de backfill, 10 min desligável.
- `test_risk.py`: limites das categorias, pontuação conferida à mão, renormalização de pesos, municípios sem foco recente, isolamento demo × real, validação de configuração, auditoria, alertas criados uma vez.
- `test_security.py` e `test_api.py`: hash/token (expiração, adulteração), todas as rotas admin exigem autenticação, limite de tentativas de login, 503 sem hash configurado, filtros/paginação, 422 para parâmetros inválidos, CSV (cabeçalho, metadados), comparação recusada com histórico curto, estados de atualização, banco vazio, modo demonstração, erro 500 sem vazar detalhes.

**Frontend**
- Tema: automático (claro/escuro), troca imediata, persistência, escolha explícita vence o sistema, reação a mudança do sistema, valor inválido, localStorage com erro.
- Preferências: persistência, restauração, JSON corrompido, atributos de acessibilidade, reset.
- API: query, erro de rede, 401/403/422/500/404, corpo não-JSON, token só quando necessário.
- Páginas: navegação, 404, painel (dados / vazio / erro + tentar novamente / servidor fora do ar / comparação indisponível), filtros enviam parâmetros certos, camadas do mapa, risco com limitações, exportação CSV e erro, alertas (visitante, administrador, permissão negada, preferências), configurações (login, sincronização manual, recursos indisponíveis).

## Critérios de aceitação — situação
Ver `README.md` → "Critérios de aceitação".

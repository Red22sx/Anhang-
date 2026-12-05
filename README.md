# Anhangá

Plataforma web de **inteligência ambiental** para monitorar focos de calor, acompanhar sua evolução e apontar municípios que merecem atenção na Amazônia. Região piloto: **Amazonas**. Projeto para o **Desafio Saul Benchimol 2026**.

Fonte de dados: [INPE – Programa Queimadas](https://data.inpe.br/queimadas/). Mapa-base: © colaboradores do OpenStreetMap.

> ⚠️ **Foco de calor detectado por satélite não equivale a incêndio confirmado**, e a ausência de foco não prova ausência de fogo. A classificação de risco é um indicador de **prioridade de atenção**, não uma previsão.

## Estado atual (versão 0.2.0)

| Área | Situação |
|---|---|
| Painel, mapa, risco, histórico, alertas, configurações | ✅ implementados e testados |
| Ingestão do INPE (CSV de 10 min e diário) | ✅ implementada; ✅ testada com respostas simuladas; ⚠️ **ainda não executada contra o servidor real do INPE** (ver "Primeira sincronização real") |
| Classificação de risco (heurística transparente) | ✅ documentada em `docs/METODOLOGIA_RISCO.md`; ⚠️ pesos/limites **sem validação científica** |
| Área administrativa | ✅ um administrador, configurado no servidor |
| Logo oficial em **SVG** | ⚠️ recebi apenas o **PNG** de pré-visualização — ver "Logo" |
| Notificações por e-mail/navegador, camadas de áreas protegidas e limites municipais, dados meteorológicos próprios, aprendizado de máquina | ❌ **não implementados** (a interface os identifica como indisponíveis) |
| Hospedagem no **Render** (`render.yaml`) | ✅ preparada e testada localmente em modo produção (build, servidor, PostgreSQL 16 real); ⚠️ **o deploy real no Render não foi executado por mim** e ⚠️ não sei se o Render alcança o servidor do INPE (veja "Publicar no Render") |
| Testado no Windows / VS Code | ⚠️ **não** — desenvolvido e testado em Linux; comandos para PowerShell abaixo foram escritos com cuidado, mas não executados no Windows |

## Requisitos
- **Python 3.11+** (testado com 3.13) — https://www.python.org/downloads/ (marque "Add python.exe to PATH")
- **Node.js 20+** (testado com 22) — https://nodejs.org/
- **Git** e **Visual Studio Code** (não o Visual Studio tradicional)
- Internet para baixar dados do INPE e os tiles do mapa

## Instalação (PowerShell, no terminal integrado do VS Code)

Abra a pasta `anhanga` no VS Code (*Arquivo → Abrir Pasta*) e use *Terminal → Novo Terminal*.

```powershell
# 1) Variáveis de ambiente
Copy-Item .env.example .env

# 2) Backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1        # se der erro de política de execução:
                                    #   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install -r requirements-dev.txt
python -m app.cli init-db           # cria o banco SQLite em data/anhanga.db
cd ..

# 3) Frontend
cd frontend
npm install
cd ..
```

Linux/macOS: troque `Copy-Item` por `cp` e a ativação por `source .venv/bin/activate`.

### Configurar o administrador (opcional, necessário para sincronização manual)
```powershell
cd backend
python -m app.cli hash-password                     # copie a linha ADMIN_PASSWORD_HASH=... para o .env
python -c "import secrets; print(secrets.token_urlsafe(48))"   # cole em SECRET_KEY= no .env
```
Sem `ADMIN_PASSWORD_HASH`, a área administrativa fica desativada (não existe senha padrão).

## Executar

**Terminal 1 — API** (pasta `backend`, venv ativo):
```powershell
uvicorn app.main:app --reload --port 8000
```
Documentação interativa (só em desenvolvimento): http://127.0.0.1:8000/docs

**Terminal 2 — interface** (pasta `frontend`):
```powershell
npm run dev
```
Abra http://localhost:5173 . Em desenvolvimento, o Vite encaminha `/api` para a porta 8000.

No VS Code também há tarefas prontas: *Terminal → Executar tarefa… → "Anhangá: iniciar tudo"* (arquivo `.vscode/tasks.json`; não testadas no seu VS Code).

### Primeira sincronização real
Com a API rodando e internet liberada para `dataserver-coids.inpe.br`, ela sincroniza sozinha ~3 s após iniciar e a cada 30 min. Para ver o resultado imediatamente:
```powershell
cd backend
python -m app.cli sync
```
Saída esperada: `Sincronização success: N novos, 0 duplicados, … arquivos`. Se aparecer `failed` ou `partial`, leia as mensagens em **Configurações → Dados do INPE** (como administrador) e me envie o texto: é a primeira execução real e podem existir diferenças de formato que os testes simulados não cobrem.

### Ver a interface sem dados reais (modo demonstração)
Dados **fictícios**, isolados dos reais e **desativados por padrão**:
```powershell
cd backend
python -m app.cli seed-demo
```
Depois defina `DEMO_MODE=true` no `.env` e reinicie a API. Uma faixa permanente avisa que os dados são fictícios; os dados reais ficam ocultos. Para sair: `DEMO_MODE=false` (e, se quiser, `python -m app.cli clear-demo`).

## Publicar no Render

O projeto roda como **um único serviço**: a API (FastAPI) também entrega o frontend compilado. O arquivo `render.yaml` cria o serviço web e um banco PostgreSQL gratuito.

1. Gere o hash da senha de administrador (na pasta `backend/`, com o venv ativo): `python -m app.cli hash-password` e copie o resultado.
2. Envie o projeto para um repositório no GitHub (o `.gitignore` já exclui `.env`, `node_modules`, `dist` e `data/`).
3. No Render: **New → Blueprint** → escolha o repositório → o Render lê o `render.yaml`.
4. Quando pedir, cole o hash em **`ADMIN_PASSWORD_HASH`**. `SECRET_KEY` é gerada automaticamente e `DATABASE_URL` vem do banco criado.
5. Aguarde o build e abra a URL `*.onrender.com`. Verifique `/api/v1/health` e, em **Configurações**, o status da fonte de dados.

**Para a apresentação sem depender do INPE:** altere `DEMO_MODE=true` e `DEMO_AUTOSEED=true` no painel do serviço. O site mostrará dados **fictícios, rotulados como demonstração**.

### Limites do plano gratuito (importante)
- O serviço **hiberna após ~15 min sem acesso** e a primeira visita seguinte leva cerca de um minuto. A sincronização automática só roda **enquanto o serviço está acordado**; ao voltar, ela recupera o que falta (arquivos de 10 min recentes e diários).
- O disco é efêmero, por isso o projeto usa PostgreSQL (não SQLite) no Render. O banco gratuito **expira em 30 dias** e não tem backup — adequado para o desafio, não para uso contínuo.
- Um serviço externo de monitoramento (ex.: UptimeRobot) chamando `/api/v1/health` a cada 10 min evita a hibernação.
- ⚠️ Não verifiquei, de dentro do Render, se `dataserver-coids.inpe.br` está acessível. Se a sincronização falhar, a mensagem aparece em **Configurações → Dados do INPE**.

## Testes
```powershell
cd backend ; python -m pytest            # 70 testes
cd ..\frontend ; npm test                # 51 testes
npm run typecheck ; npm run build
```
Resultados e cobertura: `docs/PLANO_DE_TESTES.md`.

## Logo
O logo oficial (cervo com olhos vermelhos) é usado **sem alterações**, sobre um selo claro (o traço é preto, então precisa de fundo claro no tema escuro).

Recebi apenas `anhanga-logo-oficial-preview.png` (900×997, fundo transparente), copiado para `frontend/public/images/anhanga-logo.png`. O componente `Logo.tsx` tenta primeiro `frontend/public/images/anhanga-logo.svg` e, se não existir, usa o PNG automaticamente. **Para usar o SVG oficial, basta copiá-lo para esse caminho** — nenhum código precisa mudar. Não redesenhei nem vetorizei a logo.

## Configurações disponíveis
Aparência (claro/escuro/automático, persistente), mapa (camadas, agrupamento, região e período padrão), dados do INPE (estado, última sincronização, sincronização manual e registro de erros — admin), alertas (níveis e regiões exibidos), análise de risco (metodologia; pesos, limites e níveis de alerta editáveis — admin, com auditoria), relatórios (período padrão, metadados no CSV), preferências gerais (formato de data, fuso, reduzir animações, texto maior, restaurar padrão), conta (login/logout do administrador) e sobre. Preferências pessoais ficam no navegador; opções ainda inexistentes aparecem como **indisponíveis**.

## Solução de problemas
| Sintoma | Causa provável / solução |
|---|---|
| Faixa "Servidor indisponível" | API não está rodando na porta 8000 (Terminal 1) |
| `pip` / `python` não encontrado | Python fora do PATH; reinstale marcando "Add to PATH" |
| `Activate.ps1` bloqueado | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Painel vazio "Ainda não há dados" | rode `python -m app.cli sync` ou use o modo demonstração |
| Status "Fonte indisponível" | INPE fora do ar ou sem internet; os últimos dados válidos continuam visíveis |
| Mapa cinza sem fundo | sem acesso a `tile.openstreetmap.org`; os pontos continuam aparecendo |
| Admin responde 503 | falta `ADMIN_PASSWORD_HASH` no `.env` |
| Porta ocupada | use `--port 8001` e, no frontend, `$env:VITE_BACKEND_URL="http://127.0.0.1:8001"; npm run dev` |

## Documentação
`docs/ARQUITETURA.md` · `docs/FONTES_DE_DADOS.md` · `docs/METODOLOGIA_RISCO.md` · `docs/ESTRATEGIA_SINCRONIZACAO.md` · `docs/SEGURANCA.md` · `docs/PLANO_DE_TESTES.md`

## Critérios de aceitação (verificados um a um)

| # | Critério | Situação |
|---|---|---|
| 1 | Frontend inicia localmente | ✅ verificado (Linux) |
| 2 | Backend inicia localmente | ✅ verificado (Linux) |
| 3 | Frontend consulta a API | ✅ verificado no navegador (proxy do Vite) |
| 4 | Banco funciona | ✅ migrações, gravação e consultas testadas |
| 5 | Ingestão real implementada ou limitações documentadas | 🟡 implementada e testada com respostas simuladas; **não rodada contra o INPE real** (documentado) |
| 6 | Dados carregados aparecem no painel e no mapa | 🟡 verificado com dados de **demonstração**; com dados reais do INPE, não verificado |
| 7 | Filtros coerentes | ✅ testes automatizados |
| 8 | Risco com critérios documentados | ✅ (sem validação científica — declarado) |
| 9 | Exportação CSV | ✅ endpoint verificado (HTTP 200, ~435 KB) e download testado; clique real no navegador não verificado |
| 10 | Tema claro/escuro em todas as telas | 🟡 verificado por captura em Visão geral, Monitoramento, Risco, Configurações e Histórico (escuro); Alertas só no claro |
| 11 | Preferências persistem | ✅ testes automatizados |
| 12 | Configurações com efeito real | 🟡 testadas (tema, acessibilidade, alertas, admin); efeito visual de região inicial do mapa/fuso não conferido manualmente |
| 13 | Funciona em vários tamanhos | 🟡 conferido a 1366 px e 390 px (Visão geral, Histórico); tablet e aparelhos reais não testados |
| 14 | Testes críticos executados e documentados | ✅ 52 + 51 passando (`docs/PLANO_DE_TESTES.md`) |
| 15 | Instruções atualizadas | 🟡 escritas, **não executadas no Windows** |

## Limitações conhecidas
- Foco ≠ incêndio; um foco pode cobrir até ~5 km; mistura de satélites; sem normalização por área do município.
- Histórico começa quando o Anhangá passa a coletar (a comparação entre períodos é recusada enquanto faltar dado) — não é a série histórica do INPE.
- Risco: heurística inicial; usa só `risco_fogo` e `dias_sem_chuva` informados pelo INPE.
- Um administrador; sem 2FA/recuperação de senha. Veja `docs/SEGURANCA.md`.
- Use **um único processo** da API (agendador embutido).
- O pacote JS principal é grande (~800 kB; o mapa é carregado sob demanda).

## Próximas etapas sugeridas
1. Rodar a primeira sincronização real e corrigir o que ela revelar.
2. Colocar o SVG oficial da logo.
3. Testar no Windows/VS Code e em celular.
4. Rever pesos e limites do risco com especialista; normalizar por área.
5. Camadas de áreas protegidas e limites municipais; notificações.
6. Auditoria de acessibilidade (axe/Lighthouse) e revisão de desempenho com meses de dados.

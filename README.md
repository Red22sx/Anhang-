<div align="center">

# Anhangá

**A lenda vigia, e a tecnologia protege.**

Plataforma web para monitorar focos de calor e queimadas na Amazônia com dados abertos do INPE.

[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-backend-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-frontend-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-produção-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Testes](https://img.shields.io/badge/testes-70%20backend%20%2B%2051%20frontend-00A181)](docs/PLANO_DE_TESTES.md)

</div>

---

## Sobre

O **Anhangá** (nome do espírito protetor da floresta na tradição indígena) reúne, em um painel único, os focos de calor detectados por satélite, o histórico recente e uma classificação de **prioridade de atenção** por município. A região piloto é o **Amazonas**.

A ideia que guia o projeto: o alerta de satélite aponta uma *área*, não um fogo confirmado. O Anhangá organiza esse alerta para quem precisa decidir onde olhar primeiro. Uma etapa futura, **ainda não existente**, prevê confirmar o foco no local com drone térmico antes de enviar uma brigada.

Projeto acadêmico do Bacharelado em Inteligência Artificial da **Universidade do Estado do Amazonas (UEA)**, na disciplina de Transformação Digital, e do Desafio Saul Benchimol 2026.

> ⚠️ **Foco de calor detectado por satélite não equivale a incêndio confirmado**, e a ausência de foco não prova ausência de fogo. A classificação de risco é um indicador de prioridade de atenção, não uma previsão.

**Dados:** [INPE – Programa Queimadas](https://data.inpe.br/queimadas/). **Mapa-base:** © colaboradores do OpenStreetMap.

## Funcionalidades

- **Visão geral:** totais, tendência e municípios com mais focos.
- **Monitoramento:** mapa interativo (Leaflet) com filtros por região, período e agrupamento.
- **Análise de risco:** classificação por município com critérios documentados em [`docs/METODOLOGIA_RISCO.md`](docs/METODOLOGIA_RISCO.md).
- **Histórico e alertas:** evolução dos focos e níveis de alerta configuráveis.
- **Exportação:** CSV dos dados filtrados.
- **Configurações:** tema claro/escuro/automático, acessibilidade (texto maior, reduzir animações), preferências do mapa e da análise.
- **Área administrativa:** um administrador, para sincronização manual e ajuste de pesos e limites do risco (com auditoria).
- **Modo demonstração:** dados **fictícios**, isolados dos reais e sempre sinalizados por uma faixa na tela.

## Estado atual (v0.2.0)

Seja claro sobre o que existe e o que não existe:

| Área | Situação |
|---|---|
| Painel, mapa, risco, histórico, alertas, configurações | ✅ implementados e testados |
| Ingestão do INPE (CSV de 10 min e diário) | ✅ implementada e testada **com respostas simuladas**. ⚠️ **Ainda não confirmada contra o servidor real do INPE em produção** |
| Classificação de risco | ✅ heurística transparente. ⚠️ Pesos e limites **sem validação científica** |
| Hospedagem no Render (`render.yaml`) | ✅ testada localmente em modo produção (build, servidor, PostgreSQL 16). ⚠️ Não sabemos se o Render alcança o servidor do INPE; o status aparece em *Configurações* |
| Notificações, áreas protegidas, limites municipais, dados meteorológicos próprios, aprendizado de máquina | ❌ não implementados (a interface os marca como indisponíveis) |
| **Drone térmico e confirmação no local** | ❌ **não existe**; é hipótese a validar |
| Windows / VS Code | ⚠️ desenvolvido e testado em Linux; os comandos de PowerShell abaixo não foram executados no Windows |
| Logo oficial em SVG | ⚠️ apenas o PNG está no projeto |

## Tecnologia

| Camada | Escolha |
|---|---|
| Interface | React 18, TypeScript, Vite, Leaflet, Recharts, Vitest |
| Servidor | Python, FastAPI, SQLAlchemy 2, Pydantic v2, pandas, httpx |
| Banco de dados | SQLite (desenvolvimento) · PostgreSQL (produção) |
| Segurança | Token HMAC, senha com PBKDF2, CSP e cabeçalhos de segurança |
| Hospedagem | Render (um único serviço: a API também entrega o frontend compilado) |

## Estrutura

```
Anhang-/
├── backend/          # API FastAPI, ingestão do INPE, risco, testes
├── frontend/         # Interface React + TypeScript
├── docs/             # Arquitetura, metodologia, segurança, testes
├── scripts/
├── render.yaml       # Blueprint de publicação no Render
├── render-build.sh   # Build usado pelo Render
└── .env.example      # Modelo de variáveis de ambiente
```

## Como executar

### Requisitos
- **Python 3.11+** (testado com 3.13)
- **Node.js 20+**
- **Git** e **Visual Studio Code**
- Internet, para os dados do INPE e os tiles do mapa

### Instalação (PowerShell)

```powershell
git clone https://github.com/Red22sx/Anhang-.git
cd Anhang-

Copy-Item .env.example .env

# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1      # se bloquear: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install -r requirements-dev.txt
python -m app.cli init-db         # cria data/anhanga.db
cd ..

# Frontend
cd frontend
npm install
cd ..
```

Linux/macOS: use `cp .env.example .env` e `source .venv/bin/activate`.

### Administrador (opcional)

Necessário para a sincronização manual. Sem `ADMIN_PASSWORD_HASH`, a área administrativa fica desativada; não existe senha padrão.

```powershell
cd backend
python -m app.cli hash-password
python -c "import secrets; print(secrets.token_urlsafe(48))"   # use como SECRET_KEY
```
Cole `ADMIN_PASSWORD_HASH=...` e `SECRET_KEY=...` no `.env`.

### Executar

```powershell
# Terminal 1: API (pasta backend, venv ativo)
uvicorn app.main:app --reload --port 8000

# Terminal 2: interface (pasta frontend)
npm run dev
```
Abra <http://localhost:5173>. Documentação da API (só em desenvolvimento): <http://127.0.0.1:8000/docs>.

### Primeira sincronização real

```powershell
cd backend
python -m app.cli sync
```
Saída esperada: `Sincronização success: N novos, 0 duplicados…`. Se aparecer `failed` ou `partial`, veja as mensagens em **Configurações → Dados do INPE**. Esta é a primeira execução real e podem existir diferenças de formato que os testes simulados não cobrem.

### Modo demonstração (dados fictícios)

```powershell
cd backend
python -m app.cli seed-demo
```
Defina `DEMO_MODE=true` no `.env` e reinicie a API. Para sair: `DEMO_MODE=false`.

## Publicar no Render

1. Gere o hash da senha: `python -m app.cli hash-password` (em `backend/`).
2. No Render: **New → Blueprint**, escolha este repositório; o Render lê o `render.yaml` e cria o serviço web e um PostgreSQL gratuito.
3. Cole o hash em `ADMIN_PASSWORD_HASH`. `SECRET_KEY` é gerada sozinha e `DATABASE_URL` vem do banco.
4. Abra a URL `*.onrender.com` e verifique `/api/v1/health`.

**Limites do plano gratuito:**
- O serviço hiberna após ~15 min sem acesso, e a primeira visita seguinte demora cerca de um minuto. A sincronização só roda enquanto está acordado.
- O banco gratuito **expira em 30 dias** e não tem backup. Serve para demonstração, **não** para operação.

## Testes

```powershell
cd backend ; python -m pytest        # 70 testes
cd ..\frontend ; npm test            # 51 testes
npm run typecheck ; npm run build
```
Detalhes em [`docs/PLANO_DE_TESTES.md`](docs/PLANO_DE_TESTES.md). Testes automatizados não substituem teste em campo.

## Solução de problemas

| Sintoma | Causa provável |
|---|---|
| Faixa "Servidor indisponível" | API fora do ar na porta 8000 |
| `Activate.ps1` bloqueado | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Painel vazio | rode `python -m app.cli sync` ou use o modo demonstração |
| "Fonte indisponível" | INPE fora do ar ou sem internet; os últimos dados válidos continuam visíveis |
| Mapa cinza | sem acesso a `tile.openstreetmap.org`; os pontos continuam aparecendo |
| Admin responde 503 | falta `ADMIN_PASSWORD_HASH` no `.env` |

## Limitações conhecidas

- Foco não é incêndio; um foco pode cobrir cerca de 5 km, e há mistura de satélites.
- O histórico começa quando o Anhangá passa a coletar; não é a série histórica do INPE.
- O risco usa apenas `risco_fogo` e `dias_sem_chuva` informados pelo INPE, sem normalizar por área.
- Um único administrador, sem 2FA nem recuperação de senha ([`docs/SEGURANCA.md`](docs/SEGURANCA.md)).
- Use **um único processo** da API (o agendador é embutido).

## Próximas etapas

1. Confirmar a sincronização real com o INPE no site publicado.
2. Adicionar o logo oficial em SVG.
3. Testar no Windows e em celular.
4. Validar pesos e limites do risco com especialista.
5. Camadas de áreas protegidas e limites municipais; notificações.
6. Piloto de campo com drone, **somente após** regularização (ANAC, seguro, autorização de voo) e acordo com uma brigada local.

## Documentação

[`ARQUITETURA`](docs/ARQUITETURA.md) · [`FONTES_DE_DADOS`](docs/FONTES_DE_DADOS.md) · [`METODOLOGIA_RISCO`](docs/METODOLOGIA_RISCO.md) · [`ESTRATEGIA_SINCRONIZACAO`](docs/ESTRATEGIA_SINCRONIZACAO.md) · [`SEGURANCA`](docs/SEGURANCA.md) · [`PLANO_DE_TESTES`](docs/PLANO_DE_TESTES.md)

## Equipe

Eduardo, Fernanda, Ramayana, Rayan e Samuel, estudantes de Inteligência Artificial da UEA.

## Licença

Ainda não definida. Até que uma licença seja adicionada, todos os direitos ficam reservados à equipe.

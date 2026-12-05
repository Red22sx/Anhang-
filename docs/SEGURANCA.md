# Segurança

## Modelo atual
- **Público (sem login):** leitura de focos, risco, histórico, alertas, status, exportação CSV.
- **Administrador (um usuário, definido no servidor):** sincronização manual, marcar alertas como lidos/resolvidos, alterar parâmetros de risco, ver registro de sincronizações e auditoria.
- Permissões são verificadas **no servidor** (`require_admin`); esconder botões na interface não é a proteção.

## Autenticação
- Senha guardada **apenas como hash** PBKDF2-SHA256 (310 000 iterações, sal aleatório) em `ADMIN_PASSWORD_HASH`. Gere com `python -m app.cli hash-password`.
- Login devolve um token assinado (HMAC-SHA256, expira em `TOKEN_TTL_MINUTES`). `SECRET_KEY` vem do ambiente; se ausente, é gerada a cada start (sessões caem ao reiniciar) e um aviso é registrado.
- Limite de 5 tentativas de login por minuto por IP (em memória, por processo). Tentativas falhas e bem-sucedidas vão para a auditoria.
- Sem `ADMIN_PASSWORD_HASH`, os endpoints administrativos respondem **503** — não existe senha padrão.
- No navegador, o token fica em `sessionStorage` (some ao fechar a aba).

## Outras proteções
- Segredos só em `.env` (ignorado pelo Git); `.env.example` sem valores reais.
- Validação de todos os parâmetros (Pydantic/`Query`); consultas via SQLAlchemy (parametrizadas).
- Erros inesperados: resposta genérica ao cliente, detalhes só no log. `/docs` desativado com `APP_ENV=production`.
- CORS restrito a `CORS_ORIGINS`, métodos e cabeçalhos mínimos.
- Textos vindos da fonte (nomes de município) são inseridos no mapa via `textContent`, não como HTML.

## Limitações — não pronto para produção pública
- Um único administrador; sem cadastro, troca de senha, recuperação ou 2FA.
- Token sem revogação individual (vale até expirar).
- Limite de tentativas em memória (zera ao reiniciar; não funciona entre vários processos).
- HTTPS é fornecido pela hospedagem (Render); a API não termina TLS por conta própria.
- Cabeçalhos implementados (`app/web.py`, testados em `test_web.py`): CSP restritiva (`script-src 'self'`, sem scripts inline; tiles do OpenStreetMap permitidos em `img-src`), `X-Content-Type-Options`, `X-Frame-Options: DENY`, HSTS (somente em produção) e `Cache-Control: no-store` na API. A CSP permite `style-src 'unsafe-inline'` por causa de estilos dinâmicos do Leaflet/Recharts.
- Em `APP_ENV=production` a API **recusa iniciar** sem `SECRET_KEY` de ao menos 32 caracteres, e `/docs` fica desativado.
- O endpoint público de exportação aceita até 500 000 linhas por consulta; sem limite de taxa.

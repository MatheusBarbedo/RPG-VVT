# RPG VTT (Virtual Tabletop) — Node + Socket.IO + SQLite (Vanilla Front)

Um VTT leve para RPG de mesa com **campanhas/salas compartilhadas**, **chat em tempo real**, **rolagens de dado**, **mapa com grid/snap**, **tokens**, **desenhos**, **fog of war** e **snapshots**.

> Stack:
> - Front: HTML/CSS/JS (vanilla)
> - Back: Node.js + Express
> - DB: SQLite
> - Real-time: Socket.IO
> - Upload: Multer (arquivos em `./data/uploads`)

---

## Recursos

### Autenticação / Usuários
- Cadastro, login e logout de usuário
- Identificação do usuário para permissões (GM/Player), banimentos e ownership de tokens (`owner_user_id`)

### Campanhas / Acesso
- Campanhas/salas compartilhadas
- GM pode **deletar campanha**
- GM pode **remover / banir / desbanir** membros
- Página de campanha: **membros + handouts + chat + dice**

### Chat + Dados (real-time)
- Chat em tempo real (Socket.IO)
- Comando `/roll ...` (ex.: `/roll 1d20+5`)

### Cenário / Mapa
- Grid + Snap configurável
- Zoom (wheel) + Pan (segure **Space** e arraste)
- Camadas: mapa, grid, desenhos, tokens, fog
- Desenhos (GM): caneta / retângulo / círculo / texto
- Fog of War (GM): pincel de revelar (mask salva)
- Ping (todos)
- Régua / medir distância
- Token:
  - imagem via upload de asset
  - HP bar
  - `owner_user_id` por usuário

### Permissões
- **GM**
  - edita mapa, fog, drawings, snapshots
  - adiciona/remove tokens
  - salva estado completo
- **Player**
  - move apenas tokens do próprio `owner_user_id` (ou tokens sem dono)

### Snapshots (GM)
- criar/restaurar snapshots do estado

---

## Começando

### Requisitos
- Node.js 18+ (recomendado)
- npm

### Instalação
```bash
npm install
npm run dev
```

Abra:
- http://localhost:3001

---

## Autenticação, Cadastro e Login

O VTT possui fluxo de **cadastro e login** para identificar usuários e aplicar permissões (GM/Player, dono do token, banimentos, etc.).

### Fluxo
- **Cadastro**: cria um usuário com `username`/`email` (opcional) e `password`.
- **Login**: autentica e cria uma sessão/token do usuário.
- **Logout**: encerra a sessão/token.
- A identificação do usuário é usada para:
  - definir quem é **GM** (criador/owner da campanha)
  - controlar **membros**, **banimentos** e **permissões**
  - restringir movimentação de tokens por `owner_user_id`

### Como a autenticação funciona (resumo)

#### Opção A — Sessão via Cookie (Express Session)
- Após o login, o servidor cria uma **sessão** e envia um **cookie HttpOnly**.
- Em chamadas REST e no Socket.IO, o servidor valida a sessão para saber quem é o usuário.
- Em produção: configure `secure`, `sameSite` e um store de sessão (ex.: Redis) se necessário.

#### Opção B — JWT (Token Bearer)
- Após o login, o servidor retorna um **JWT**.
- O frontend envia o token em `Authorization: Bearer <token>` nas requisições.
- No Socket.IO, o token pode ser enviado no `auth` do client (ex.: `io({ auth: { token } })`) e validado no handshake.

### Rotas (exemplo)

- `POST /api/auth/register` — cadastro
- `POST /api/auth/login` — login
- `POST /api/auth/logout` — logout
- `GET  /api/auth/me` — dados do usuário autenticado (útil para “remember session”)

### Segurança de senha
- Senhas devem ser armazenadas com hash (ex.: **bcrypt**).
- Nunca salve senha em texto puro no SQLite.

### Socket.IO (real-time)
Após autenticar, o Socket.IO usa o usuário identificado para:
- entrar nas salas da campanha
- enviar mensagens no chat com `user_id`
- validar ações (ex.: mover token só se `owner_user_id` permitir)
- impedir ações de usuários banidos

---

## Configuração

### Uploads e dados
- Uploads ficam em: `./data/uploads`
- Banco SQLite fica em: `./data/*.sqlite` (ou equivalente conforme seu projeto)

### Variáveis de ambiente (opcional)
Se você usa `.env`, crie a partir do `.env.example`.

Exemplo:
```env
PORT=3001
SQLITE_PATH=./data/app.sqlite
UPLOAD_DIR=./data/uploads
SESSION_SECRET=change-me
```

---

## Estrutura sugerida do projeto (exemplo)

```
.
├── server/
│   ├── index.js            # Express + Socket.IO
│   ├── db/
│   │   ├── sqlite.js       # conexão/queries
│   │   └── migrations/     # schema inicial
│   ├── routes/             # rotas REST
│   ├── sockets/            # eventos Socket.IO
│   ├── middleware/         # auth, permissões etc
│   └── services/           # regras do jogo/VTT
├── public/
│   ├── index.html
│   ├── assets/
│   ├── css/
│   └── js/
├── data/
│   ├── uploads/            
│   └── .gitkeep
├── .env.example
├── package.json
├── README.md
└── LICENSE
```
---

## Licença

Este projeto é distribuído sob a licença **MIT**.
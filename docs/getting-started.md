# Getting Started with jovVix

This guide explains how to run jovVix locally for development. The repository provides two workflows:

- **Docker Compose (recommended):** runs the complete stack, including the frontend, API, database, authentication, cache, and email inbox.
- **Source development:** runs the API and frontend from source while Docker Compose provides the supporting services.

## Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Git | Recent version | [git-scm.com](https://git-scm.com/downloads) |
| Docker Desktop | Recent version | [docs.docker.com/get-docker](https://docs.docker.com/get-docker/) |
| Node.js | 24.x | [nodejs.org](https://nodejs.org/) |
| Go | 1.27.3 or compatible 1.27.x release | [go.dev/dl](https://go.dev/dl/) |

Docker Desktop includes the Compose v2 plugin. Use `docker compose` with a space; the older `docker-compose` command is not required.

## Docker Compose setup (recommended)

```bash
# 1. Clone the repository
git clone https://github.com/Improwised/jovVix.git
cd jovVix

# 2. Start all services
docker compose up --build

# 3. Open in browser:
#    App:      http://127.0.0.1:5000
#    API:      http://127.0.0.1:3000/api/v1/docs
#    Mailpit:  http://127.0.0.1:8025
```

To run the services in the background, use `docker compose up --build -d`. Keep the development environment files free of real credentials and API keys.

### Docker Services

| Service | Port | Purpose |
|---------|------|---------|
| `web` | 5000 | Nuxt frontend |
| `api` | 3000 | Go backend API |
| `db` | 5432 | PostgreSQL database |
| `redis` | 6379 | Valkey/Redis cache |
| `kratos` | 4433 | Ory Kratos auth (public) |
| `kratos` | 4434 | Ory Kratos admin API |
| `mailpit` | 8025 | Email testing UI |
| `mailpit` | 1025 | SMTP server |

Use Mailpit to open verification and password-recovery emails during local development. No external SMTP account is required for the Docker workflow.

Only `web`, `api` and the Kratos public port (4433) listen on all host interfaces. The database, Redis, the Kratos admin API and Mailpit listen on `127.0.0.1`, so you reach them only from the machine that runs the stack.

### Stop the Docker stack

```bash
docker compose down
```

To remove local database and cache data as well, use `docker compose down --volumes`.

## Source development workflow

This workflow is useful when you are actively changing Go or Nuxt code. Docker still provides PostgreSQL, Redis, Ory Kratos, and Mailpit unless you have provisioned equivalent services yourself.

### 1. Configure the environment

```bash
cp api/.env.example api/.env
cp app/.env.example app/.env
```

On Windows PowerShell, use `Copy-Item api/.env.example api/.env` and `Copy-Item app/.env.example app/.env`.

Review the copied files before starting. In particular, set the API SMTP host to `127.0.0.1` when using local Mailpit.

### 2. Start supporting services

The API Compose file starts PostgreSQL, Redis, Ory Kratos, and Mailpit. It does not start the Go API or Nuxt frontend.

```bash
cd api
docker compose -f docker-compose.yaml up -d
docker compose -f docker-compose.yaml ps
```

### 3. Start the API

In a new terminal:

```bash
cd api
go mod download
go run app.go migrate up
go run app.go api
```

The API listens on `http://127.0.0.1:3000`.

### 4. Start the frontend

```bash
cd app
npm install
npm run dev
```

The frontend listens on `http://127.0.0.1:5000`.

## Essential Variables to Change

| Variable | File | Default | Change To |
|----------|------|---------|-----------|
| `JWT_SECRET` | `api/.env` | `ThisIsKey` | A random secret string |
| `DB_PASSWORD` | `api/.env` | `jovvix` | A strong password |
| `SMTP_HOST` | `api/.env` | `your-ip-address` | Your SMTP server |
| `EMAIL_FROM` | `api/.env` | `example@gmail.com` | Your email address |
| `AI_TEMPERATURE` | `api/.env` | `0.4` | Controls generation creativity (0.0–2.0) |
| `AI_TIMEOUT_SECONDS` | `api/.env` | `90` | AI request timeout (keep below the frontend's 120s) |
| `AI_MAX_QUESTIONS` | `api/.env` | `20` | Max questions per generation (capped at 50) |
| `AI_JSON_MODE` | `api/.env` | `true` | Enforce JSON response format |

## Verifying the Setup

1. Open `http://127.0.0.1:5000` — jovVix homepage
2. Open `http://127.0.0.1:3000/api/v1/docs` — Swagger API docs
3. Open `http://127.0.0.1:8025` — Mailpit email UI
4. Try registering (check Mailpit for verification email)

## Running Tests

```bash
cd app && npm run test    # Frontend tests
cd api && go test ./...   # Backend tests
cd app && npm run lint    # Frontend linting
cd api && golangci-lint run  # Backend linting
```

## Troubleshooting

### Docker is not installed or the command is not found

Install Docker Desktop, start it, and open a new terminal. Verify both commands:

```bash
docker --version
docker compose version
```

### Port Already in Use
```bash
lsof -i :5000
```

On Windows PowerShell, inspect a port with `Get-NetTCPConnection -LocalPort 5000`. Repeat with `3000`, `5432`, `6379`, `8025`, `4433`, or `4434` as needed.

### Database Connection Refused
```bash
docker compose ps
docker compose logs --tail=100 db
```

### Migration Errors
```bash
cd api
go run app.go migrate down
go run app.go migrate up
```

### Frontend Build Errors
```bash
cd app
npm install
npm run dev
```

If generated Nuxt files are corrupted, remove `.nuxt` and `.output` before reinstalling. On PowerShell, use `Remove-Item -Recurse -Force .nuxt, .output`.

## Next Steps

- [Architecture Overview](./architecture.md)
- [API Development Guide](./api-development.md)
- [Frontend Development Guide](./frontend-development.md)
- [Coding Standards](./coding-standards.md)
- [CSV Formatting Guide](./csv-formatting-guide.md)
- [AI Quiz Generation Guide](./ai-quiz-generation.md)
- [Contributing Guide](../CONTRIBUTING.md)

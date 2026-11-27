# KanbanFlow

Внутренний трекер задач для проектной команды (3–15 человек): проекты, канбан-доски, карточки, комментарии, вложения, история изменений и реалтайм-обновления через SSE.

## Стек

- **Frontend:** React 18 + TypeScript + Vite, dnd-kit
- **Backend:** Node.js 20 + Express + TypeScript
- **БД:** PostgreSQL 16 + Prisma ORM
- **Реалтайм:** Server-Sent Events (SSE)
- **Валидация:** Zod
- **Аутентификация:** JWT (access + refresh), bcrypt
- **Хранение файлов:** локальная директория сервера / Railway Volume
- **Инфраструктура:** Docker, Docker Compose, Railway

## Быстрый запуск (Docker Compose)

Требования: Docker и Docker Compose.

```bash
docker compose up --build
```

После запуска:

- Frontend: http://localhost:5173
- Backend API: http://localhost:4000
- Swagger: http://localhost:4000/api-docs

При первом старте backend применяет миграции Prisma автоматически.

## Локальная разработка

### 1. База данных

```bash
docker compose up -d db
```

### 2. Backend

```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev
npm run dev
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

## Переменные окружения backend

См. `backend/.env.example`.

| Переменная | Описание |
| --- | --- |
| `PORT` | Порт API (по умолчанию 4000, на Railway задаётся платформой) |
| `DATABASE_URL` | Строка подключения PostgreSQL |
| `JWT_ACCESS_SECRET` | Секрет access-токена |
| `JWT_REFRESH_SECRET` | Секрет refresh-токена |
| `ACCESS_TOKEN_TTL` | TTL access-токена, например `15m` |
| `REFRESH_TOKEN_TTL` | TTL refresh-токена, например `7d` |
| `UPLOAD_DIR` | Директория для вложений |
| `CORS_ORIGIN` | Origin фронтенда; можно несколько через запятую |

## Основные возможности MVP

- Регистрация/вход, JWT access+refresh, выход с инвалидацией refresh-токена.
- Восстановление пароля: ссылка выводится в лог сервера (MVP).
- Проекты, роли (admin/editor/viewer), пригласительная ссылка.
- Доски и колонки (дефолтные To Do / In Progress / Done).
- Задачи: CRUD, drag-and-drop, порядок на сервере, фильтры/поиск.
- Карточка: описание Markdown, комментарии, вложения (до 50 МБ, до 10 файлов), история.
- SSE-события: `task.created`, `task.updated`, `task.moved`, `task.deleted`, `comment.added`, `column.updated`.
- Уведомления-колокольчик: упоминание, назначение, дедлайн за 24 часа.

## Тесты

```bash
cd backend
npm test
```

## Деплой на Railway

Рекомендуемая схема: **2 сервиса из одного GitHub-репозитория** (backend и frontend) + **PostgreSQL**.

### 1. Репозиторий

- Залейте проект в GitHub как есть (монорепо: `backend/`, `frontend/`).
- Не коммитьте `.env`, `node_modules`, `dist`, `uploads/*`.

### 2. PostgreSQL

- Добавьте **PostgreSQL** в Railway-проект.
- Скопируйте `DATABASE_URL` из переменных PostgreSQL-сервиса.

### 3. Backend service

- New Service → Deploy from GitHub Repo → выберите репозиторий.
- **Root Directory**: `backend` (Railway использует `backend/Dockerfile`).
- Переменные окружения:

| Переменная | Значение |
| --- | --- |
| `DATABASE_URL` | из PostgreSQL Railway |
| `JWT_ACCESS_SECRET` | длинный случайный секрет |
| `JWT_REFRESH_SECRET` | длинный случайный секрет |
| `ACCESS_TOKEN_TTL` | `15m` |
| `REFRESH_TOKEN_TTL` | `7d` |
| `UPLOAD_DIR` | `/app/uploads` |
| `CORS_ORIGIN` | URL фронтенда, напр. `https://your-frontend.up.railway.app` |
| `NODE_ENV` | `production` |

- `PORT` задаёт Railway автоматически.
- Миграции применяются при старте контейнера: `npx prisma migrate deploy`.
- Для вложений подключите Railway Volume и смонтируйте в `/app/uploads`.

### 4. Frontend service

- New Service → Deploy from GitHub Repo → тот же репозиторий.
- **Root Directory**: `frontend` (Railway использует `frontend/Dockerfile`).
- Переменная окружения / build:

| Переменная | Значение |
| --- | --- |
| `VITE_API_URL` | публичный URL backend, напр. `https://your-backend.up.railway.app` |

- `PORT` задаёт Railway автоматически; контейнер отдаёт статику через `serve`.
- `CORS_ORIGIN` в backend должен содержать точный URL фронтенда.

### 5. Проверка после деплоя

- `GET /health` → `{ "ok": true }`
- `/api-docs` — Swagger
- Регистрация/вход, создание проекта/задач, DnD, SSE между вкладками.

## Примечания

- Вне скоупа MVP: email-рассылки, Telegram-бот, S3, мобильные приложения, аналитика, диаграммы Ганта.
- Для production замените dev-секреты JWT и ограничьте CORS конкретным доменом фронтенда.
- Вложения хранятся на локальном диске; на Railway нужен Volume или S3-совместимое хранилище.

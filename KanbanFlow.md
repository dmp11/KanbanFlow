```markdown
# Техническое задание

**Проект:** KanbanFlow — трекер задач для проектной команды  
**Тип:** веб‑приложение (SPA)  
**Дата:** 26.11.2026  
**Версия документа:** 1.0  

---

## 1. Общие сведения

**Назначение.** Внутренний трекер задач для команды 3–15 человек: постановка задач, канбан‑доска, отслеживание статусов. Замена Trello/Jira без избыточных функций.

**Стек:**
- Фронтенд: React 18 + TypeScript + Vite
- Drag‑and‑drop: dnd‑kit
- Бэкенд: Node.js 20 + Express + TypeScript
- БД: PostgreSQL 16 + Prisma ORM
- Реал‑тайм: Server‑Sent Events (SSE)
- Валидация: Zod
- Аутентификация: JWT (access + refresh)
- Хранение файлов: локальная директория сервера
- Инфраструктура: Docker Compose

**Поставка:** исходный код в Git, docker‑compose.yml, миграции Prisma, README с инструкцией запуска.

---

## 2. Роли и права

| Роль | Права |
| --- | --- |
| Администратор проекта | Всё: управление проектом, колонками, участниками, удаление задач |
| Редактор | Создание и редактирование задач, комментариев, перемещение карточек |
| Наблюдатель | Только просмотр доски и карточек |

Роль назначается на уровне проекта администратором.

---

## 3. Функциональные требования

### 3.1. Аутентификация
- Регистрация: email + пароль (минимум 8 символов, хеширование bcrypt), имя.
- Вход по email/паролю; JWT access‑токен (15 мин) + refresh‑токен (7 дней).
- Восстановление пароля через ссылку на email (для MVP допускается вывод ссылки в лог сервера вместо реальной отправки).
- Выход: инвалидация refresh‑токена.

### 3.2. Проекты
- Создание, переименование, удаление проекта.
- Приглашение участников по email (для MVP — генерация пригласительной ссылки, активирующей аккаунт с ролью «редактор»).
- В каждом проекте — минимум одна доска; создание дополнительных досок (например, «Разработка», «Дизайн»).

### 3.3. Канбан‑доска
- Колонки: создание, переименование, удаление, изменение порядка. При создании проекта автоматически создаются колонки «To Do», «In Progress», «Done».
- Карточки: создание, редактирование, удаление, перемещение между колонками и внутри колонки (drag‑and‑drop на dnd‑kit).
- Порядок карточек хранится на сервере (поле `order`) — порядок сохраняется после перезагрузки страницы.
- На карточке отображаются: название, приоритет (цветная метка), дедлайн, аватар исполнителя, счётчик комментариев и вложений.
- Фильтры по исполнителю, приоритету, дедлайну; поиск по названию и описанию.
- Если у карточки дедлайн в прошлом — красная индикация.

### 3.4. Карточка задачи
**Поля:** название (обязательное), описание (Markdown), приоритет (low / medium / high), дедлайн (дата), исполнитель (из участников проекта), колонка.

**Вкладки карточки:**
- «Комментарии»: текстовые комментарии с именем автора и временем; упоминания `@имя` (для MVP — без подсветки уведомлением, просто отображение).
- «Вложения»: файлы до 50 МБ, до 10 файлов на карточку; предпросмотр изображений; скачивание.
- «История»: лог изменений — кто, когда, какое поле изменил (старое → новое значение), перемещения карточки.

### 3.5. Реал‑тайм (SSE)
- Эндпоинт `GET /events/stream?projectId=...` — поток событий по проекту.
- События: `task.created`, `task.updated`, `task.moved`, `task.deleted`, `comment.added`, `column.updated`.
- При получении события доска обновляется у всех открытых сессий проекта без перезагрузки.
- Фронтенд использует оптимистичные обновления: изменение применяется сразу, при ошибке API — откат.

### 3.6. Уведомления (MVP‑минимум)
- Внутренний колокольчик в шапке: упоминание в комментарии, назначение исполнителем, приближение дедлайна (за 24 часа).
- Email/Telegram‑интеграции — вне скоупа MVP.

---

## 4. Модель данных (Prisma‑схема)

```prisma
model User {
  id        String   @id @default(uuid())
  email     String   @unique
  password  String
  name      String
  createdAt DateTime @default(now())
}

model Project {
  id        String   @id @default(uuid())
  name      String
  ownerId   String
  owner     User     @relation(fields: [ownerId], references: [id])
  boards    Board
  members   ProjectMember
}

model ProjectMember {
  id        String   @id @default(uuid())
  projectId String
  userId    String
  role      String   // admin | editor | viewer
  project   Project  @relation(fields: [projectId], references: [id])
  user      User     @relation(fields: [userId], references: [id])
}

model Board {
  id        String   @id @default(uuid())
  name      String
  projectId String
  project   Project  @relation(fields: [projectId], references: [id])
  columns   Column
}

model Column {
  id        String   @id @default(uuid())
  name      String
  order     Int
  boardId   String
  board     Board    @relation(fields: [boardId], references: [id])
  tasks     Task
}

model Task {
  id          String       @id @default(uuid())
  title       String
  description String?
  priority    String       @default("medium") // low | medium | high
  deadline    DateTime?
  order       Int
  columnId    String
  column      Column       @relation(fields: [columnId], references: [id])
  assigneeId  String?
  assignee    User?        @relation(fields: [assigneeId], references: [id])
  comments    Comment
  history     TaskHistory
}

model Comment {
  id        String   @id @default(uuid())
  text      String
  authorId  String
  author    User     @relation(fields: [authorId], references: [id])
  taskId    String
  task      Task     @relation(fields: [taskId], references: [id])
  createdAt DateTime @default(now())
}

model TaskHistory {
  id        String   @id @default(uuid())
  taskId    String
  task      Task     @relation(fields: [taskId], references: [id])
  action    String   // created | updated | moved | commented
  changes   Json?
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  createdAt DateTime @default(now())
}
```

---

## 5. API (REST, JSON)

Единый формат ответа: `{ "success": boolean, "data": ..., "error": string? }`.

| Метод | Путь | Назначение |
| --- | --- | --- |
| POST | /auth/register | Регистрация, возврат токенов |
| POST | /auth/login | Вход, возврат токенов |
| POST | /auth/refresh | Обновление access‑токена |
| GET | /projects | Список проектов пользователя |
| POST | /projects | Создать проект |
| PATCH | /projects/:id | Обновить проект |
| DELETE | /projects/:id | Удалить проект (только админ) |
| GET | /projects/:id/members | Участники проекта |
| POST | /projects/:id/invite | Создать пригласительную ссылку |
| GET | /boards/:boardId | Доска: колонки + задачи |
| POST | /boards | Создать доску |
| POST | /columns | Создать колонку |
| PATCH | /columns/:id | Переименовать колонку |
| PATCH | /columns/:id/order | Новый порядок колонок (массив ID) |
| POST | /tasks | Создать задачу |
| PATCH | /tasks/:id | Обновить задачу (в т.ч. перемещение через `columnId` + `order`) |
| DELETE | /tasks/:id | Удалить задачу |
| POST | /tasks/:id/comments | Добавить комментарий |
| GET | /tasks/:id/history | История изменений |
| POST | /tasks/:id/attachments | Загрузить файл (multipart/form‑data) |
| GET | /events/stream?projectId= | SSE‑поток событий |

Все эндпоинты, кроме `/auth/*`, требуют JWT. Проверка роли — на бэкенде (наблюдателю запрещены мутации).

---

## 6. Нефункциональные требования

- **Производительность:** ответ API ≤ 200 мс (p95) при 50 одновременных пользователях; первая отрисовка доски ≤ 1 сек.
- **Безопасность:** HTTPS (для dev — самоподписанный сертификат), bcrypt для паролей, защита от XSS и CSRF, rate limiting на `/auth/*` (например, 5 попыток в минуту), валидация всех входных данных через Zod.
- **Браузеры:** актуальные версии Chrome, Firefox, Edge, Safari.
- **Адаптив:** десктоп (1366×768 и выше) — полный функционал; мобильные — только просмотр доски и карточек.
- **Логи:** структурированные JSON‑логи (pino), уровни info/error.

---

## 7. Критерии приёмки

1. Пользователь может зарегистрироваться, создать проект, пригласить участника, создать доску с колонками.
2. Задачи создаются, редактируются, перемещаются drag‑and‑drop; порядок сохраняется после перезагрузки.
3. Изменения одного пользователя отображаются у другого без перезагрузки (SSE).
4. Комментарии, вложения и история изменений работают согласно разделу 3.4.
5. Наблюдатель не может выполнять мутации (проверяется на бэкенде).
6. Тесты проходят в CI; API документирован в Swagger; проект запускается командой `docker compose up`.

---

Вне скоупа MVP (не реализовывать на этом этапе): email‑рассылки, Telegram‑бот, S3‑хранилище, мобильные приложения, дашборды с аналитикой, Гант‑диаграммы.
```
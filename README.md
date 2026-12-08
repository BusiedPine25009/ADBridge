# ADBridge

ADBridge — платформа для рекламы у авторов и на городском транспорте. Сейчас доступны публичная витрина, регистрация, вход, рабочая главная, личный кабинет и каркас админки. Каталог, заявки, подбор площадок и сделки будут добавлены на следующих этапах.

## Запуск

Требуется Docker Desktop. Для Mac на Apple Silicon используются официальные multi-architecture образы Node.js и .NET с поддержкой `linux/arm64`.

```bash
cd /Users/elkhanmamedov/Documents/ADBridge
docker compose up --build -d
docker compose ps --all
```

- Сайт: <http://localhost:5173>
- API health: <http://localhost:8080/api/health>

SQLite хранится в Docker volume `adbridge_data` (в текущем проекте Compose — `adbridge_adbridge_data`). Обычный `docker compose down` сохраняет его. Не запускайте `docker compose down -v`, если нужно сохранить базу.

## Локальный администратор

Секреты не нужно записывать в файлы репозитория. Чтобы создать администратора через Compose, задайте email и пароль в текущем терминале и пересоздайте API:

```bash
export ADBRIDGE_ADMIN_EMAIL="admin@example.com"
export ADBRIDGE_ADMIN_PASSWORD="Задайте-свой-длинный-пароль-2026"
export ADBRIDGE_ADMIN_NAME="Администратор"
docker compose up --build -d --force-recreate api
unset ADBRIDGE_ADMIN_EMAIL ADBRIDGE_ADMIN_PASSWORD ADBRIDGE_ADMIN_NAME
```

Пароль должен содержать не менее 8 символов, заглавные и строчные буквы, а также цифру. При первом запуске API создаст аккаунт и назначит ему `Admin`. Если email уже зарегистрирован, API добавит ему роль `Admin`, пароль существующего пользователя не изменяется.

Для локального запуска API вне Docker храните значения в .NET User Secrets:

```bash
cd /Users/elkhanmamedov/Documents/ADBridge/src/ADBridge.Api
dotnet user-secrets set "Admin:Email" "admin@example.com"
dotnet user-secrets set "Admin:Password" "Задайте-свой-длинный-пароль-2026"
dotnet user-secrets set "Admin:Name" "Администратор"
dotnet run
```

## Аккаунты и доступ

Регистрация принимает имя, email и пароль. Публичный аккаунт всегда получает роль `User`; компании, частные лица и подрядчики используют один тип аккаунта. Вход сохраняется в HttpOnly cookie. Изменяющие запросы API защищены antiforgery-токеном.

- `GET /api/auth/csrf` — получить токен и установить cookie защиты.
- `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout` — регистрация, вход и выход; передавайте токен в `X-CSRF-TOKEN`.
- `GET /api/auth/me` — текущая сессия.
- `GET /api/admin/health` — закрытый пример административного API (`401` для гостя, `403` без роли `Admin`).

Миграции EF Core применяются при запуске API. Она добавляет таблицы Identity и сохраняет существующие таблицы SQLite.

## Проверка и остановка

```bash
curl -i http://localhost:8080/api/health
docker compose ps --all
docker compose down
```

`GET /api/health` должен вернуть HTTP 200. Чтобы сохранить аккаунты и данные, останавливайте сервисы без `-v`.

## Структура

- `src/ADBridge.Web` — React + TypeScript, лендинг и страницы аккаунта.
- `src/ADBridge.Api` — ASP.NET Core Identity, API и SQLite.
- `src/ADBridge.Api/Migrations` — миграции схемы базы.
- `docker-compose.yml` — запуск сайта, API и постоянного хранилища.

# ADBridge

ADBridge — платформа для размещения рекламы у авторов и в городе. Войдите, чтобы пользоваться каталогом площадок, публиковать свои площадки и вести рекламные заявки.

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

## Локальные демо-аккаунты

В рабочем клоне запустите Docker Compose, затем явно вызовите скрипт:

```bash
docker compose up --build -d
python3 scripts/prepare-demo.py
```

Команда доступна в режиме `Development`. Она добавляет двух пользователей, администратора и помеченные «Демо» площадки и заявки в текущий локальный том. Повторный запуск использует те же аккаунты и сохраняет их пароли, роли и отредактированные записи. Если стандартный адрес занят, назначается свободный адрес с суффиксом.

Логины и пароли записываются в локальный файл `DEMO-ACCOUNTS.local.md` с правами чтения и записи только для владельца. Сохраните этот файл для повторных запусков. Для демонстратора доступны <http://localhost:5173/login>, <http://localhost:5173/catalog>, <http://localhost:5173/requests> и, с ролью Admin, <http://localhost:5173/admin>.

## Аккаунты и доступ

Регистрация принимает имя, email и пароль. Публичный аккаунт всегда получает роль `User`; компании, частные лица и подрядчики используют один тип аккаунта. Вход сохраняется в HttpOnly cookie. Изменяющие запросы API защищены antiforgery-токеном.

- `GET /api/auth/csrf` — получить токен и установить cookie защиты.
- `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout` — регистрация, вход и выход; передавайте токен в `X-CSRF-TOKEN`.
- `GET /api/auth/me` — текущая сессия.
- `GET /api/admin/health` — закрытый пример административного API (`401` для гостя, `403` без роли `Admin`).

Миграции EF Core применяются при запуске API. Миграция этапа 4 добавляет таблицы площадок и заявок к существующей SQLite. База остаётся в том же Docker-томе.

## Каталог и заявки

- `/catalog` — каталог для вошедших пользователей. Поиск работает по названию, фильтры — по городу и формату. В разделе «Мои площадки» можно редактировать свои записи, скрывать их и публиковать повторно.
- `/requests` — личный список рекламных заявок. Активные заявки можно редактировать и отменять. Отменённые заявки остаются доступны их автору для просмотра.
- API каталога и заявок использует текущую сессию. Для изменяющих запросов передавайте `X-CSRF-TOKEN`. API проверяет владельца и данные на сервере.

## Подбор площадок и демонстрация ПМ7

Войдите как первый демонстрационный пользователь, откройте в «Моих заявках» заявку «Демо: продвижение городской кофейни» и нажмите «Подобрать площадки». Выберите баннер второго демонстрационного пользователя, откройте «Предложить размещение», проверьте сумму и даты и отправьте предложение. Под вторым пользователем примите его во «Входящих». Согласованные условия появятся в разделе «Сделки» у обоих участников. Личная заявка остаётся доступна её автору. Локальные логины находятся в `DEMO-ACCOUNTS.local.md`.

Для новой заявки достаточно названия. Если условия подбора пусты, выдача показывает до 30 опубликованных площадок в стабильном порядке. При указанной стране для блогера проверяются данные об аудитории, если они известны. Страну аудитории и доступность на даты при отсутствии данных нужно уточнить. Текущий каталог хранит ориентировочные цены, поэтому соответствие бюджету также уточняется.

API проверяет владельца заявки, читает опубликованные площадки из SQLite и передаёт отдельному C++-модулю JSON через stdin. Модуль возвращает в stdout ID и коды причин. Необязательные поля передаются как `null`. Длительность вычисляется только по двум датам.

Чтобы запустить **сам модуль** без веб-запроса, соберите образ API и передайте пример JSON отдельному процессу:

```bash
docker compose build api
docker compose run --rm -T --no-deps --entrypoint /app/adbridge-matcher api <<'JSON'
{
  "limit": 30,
  "request": { "cityKey": "АЛМАТЫ", "countryKey": null, "format": "banner", "budgetKzt": 30000, "days": 3 },
  "placements": [
    { "id": "daily-at-limit", "cityKey": "АЛМАТЫ", "format": "banner", "priceKzt": 10000, "priceUnit": "perDay", "countryKey": null, "audienceCountryKey": null },
    { "id": "daily-over-limit", "cityKey": "АЛМАТЫ", "format": "banner", "priceKzt": 10001, "priceUnit": "perDay", "countryKey": null, "audienceCountryKey": null },
    { "id": "estimate", "cityKey": "АЛМАТЫ", "format": "banner", "priceKzt": 45000, "priceUnit": "estimate", "countryKey": null, "audienceCountryKey": null }
  ]
}
JSON
```

В выводе будут `daily-at-limit` с причиной `within_budget` (10 000 ₸ × 3 дня = 30 000 ₸) и `estimate` с причиной `price_estimate`. Для тарифа `total` цена уже относится ко всему периоду. Период считается включительно по обеим датам. При `days: null` дневная ставка сохраняется в выдаче с причиной `period_required`, итоговая стоимость не вычисляется. Модуль сравнивает готовые ключи города и формата. API нормализует ключ города перед вызовом.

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

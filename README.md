# ADBridge

ADBridge — веб-платформа для размещения рекламы у блогеров и на городском транспорте. На первом этапе доступны публичная главная и основа API. Каталог, аккаунты, заявки, подбор площадок и сделки будут добавляться на следующих этапах.

## Запуск через Docker Compose

Требуется Docker Desktop. Образы Node.js и .NET официальные и публикуются для `linux/arm64`, поэтому запускаются на Mac с Apple Silicon, а также на `amd64`.

```bash
cd /Users/elkhanmamedov/Documents/ADBridge
docker compose up --build -d
```

Откройте сайт: <http://localhost:5173>. Vite dev server показывает главную и обновляет её при изменениях. Интерфейс запрашивает API по `VITE_API_BASE_URL` (в Compose это `http://localhost:8080`). При обычном локальном запуске можно скопировать `.env.example` в `.env.local` и изменить адрес API при необходимости.

## Проверка

```bash
curl -i http://localhost:8080/api/health
curl -i http://localhost:5173
```

Первый запрос должен вернуть `HTTP/1.1 200 OK` и JSON со статусом `ok`. На главной состояние соединения отображается рядом с вводным текстом.

## Остановка

```bash
docker compose down
```

SQLite хранится в постоянном томе `adbridge_data`. Обычная остановка его сохраняет. Чтобы удалить данные вместе с контейнерами, выполните `docker compose down -v`.

## Структура

- `src/ADBridge.Web` — React + TypeScript, Vite и маршруты сайта.
- `src/ADBridge.Api` — ASP.NET Core API и SQLite.
- `docker-compose.yml` — запуск сайта, API и хранилища.

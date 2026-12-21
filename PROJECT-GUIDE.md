# ADBridge — руководство по исходному коду

ADBridge — учебная платформа для поиска и размещения рекламы.

## 1. Архитектура проекта

```text
ADBridge/
├── src/
│   ├── ADBridge.Web/             # Интерфейс сайта (React + TypeScript)
│   │   ├── index.html           # HTML-документ, начальная тема и язык
│   │   ├── public/              # SVG-логотип, favicon, изображения демопримеров
│   │   └── src/
│   │       ├── main.tsx         # Запуск React и порядок подключения CSS
│   │       ├── App.tsx          # Таблица маршрутов всех страниц
│   │       ├── Authentication/ # Вход, регистрация, сессия, проверка маршрутов
│   │       ├── Users/          # Личный кабинет, профили, портфолио
│   │       ├── Admin/          # Обзор, модерация, жалобы, журнал
│   │       ├── Placements/     # Каталог, черновики, предложение размещения
│   │       ├── Requests/       # Личные и открытые заявки, публикация
│   │       ├── Records/        # Общие типы, карточки и формы площадок и заявок
│   │       ├── Deals/          # Предложения, сделки, сдача и приёмка, отзывы
│   │       ├── Chats/          # Диалоги, сообщения, файлы и результат работы
│   │       ├── Support/        # Обращения гостей, пользователей и администраторов
│   │       ├── Matching/       # Результаты подбора и отображение занятости
│   │       ├── Localization/   # Словари RU/KK/EN, язык, форматирование, ошибки
│   │       ├── Appearance/     # Темы и размер текста
│   │       ├── Landing/        # Лендинг, FAQ, карусель, публичная шапка и подвал
│   │       ├── Workspace/      # Боковое меню, шапка рабочего пространства и обзор
│   │       ├── Marketplace/    # Подписки и внутренние уведомления
│   │       ├── Trash/          # Корзина и восстановление
│   │       ├── Api/            # HTTP-клиент и общие состояния запросов
│   │       ├── Components/     # Общие переиспользуемые элементы интерфейса
│   │       └── Styles/         # Все CSS-файлы, сгруппированные по разделам
│   └── ADBridge.Api/            # ASP.NET Core, EF Core, SQLite и C++ модули
│       ├── Program.cs           # Настройка сервисов, БД, авторизации и API
│       ├── ADBridge.Api.csproj   # Версия .NET и зависимости NuGet
│       ├── Dockerfile           # Сборка сервера и обоих C++ модулей
│       ├── Database/
│       │   ├── AppDbContext.cs  # Контекст EF Core, таблицы и связи
│       │   ├── Models/          # Модели всех предметных областей
│       │   └── Migrations/      # История миграций SQLite и снимок модели
│       ├── Authentication/     # Identity, email/телефон, проверка доступа и CSRF
│       ├── Users/              # Профили, фотографии профиля, портфолио
│       ├── Admin/              # Модерация, ограничения, жалобы, журнал
│       ├── Placements/         # API площадок
│       ├── Requests/           # API личных и опубликованных заявок
│       ├── Deals/              # API предложений, сделок, результатов и отзывов
│       ├── Chats/              # API сообщений и файлов
│       ├── Support/            # API обращений, очередь на C# и C++
│       ├── Matching/           # API подбора, мост C# и алгоритм C++
│       ├── Localization/       # Коды ошибок для перевода
│       ├── Marketplace/        # Подписки, публикации и уведомления
│       ├── Photos/             # Хранение, проверка, выдача изображений
│       ├── Trash/              # Удаление, восстановление, очистка корзины
│       ├── Workspace/          # Общие маршруты площадок и заявок
│       ├── Common/             # Общие серверные функции поиска
│       ├── Development/        # Подготовка начального администратора и демоданных
│       └── data/               # Локальные данные при запуске API из этой папки
├── scripts/
│   ├── prepare-demo.py          # Подготовка демо-аккаунтов
│   └── test-support.py          # Автоматические проверки алгоритма поддержки C++
├── Dockerfile                   # Сборка образа web
├── docker-compose.yml           # Запуск web и API, подключение тома данных
├── package.json                 # Команды и зависимости фронтенда
├── tsconfig.app.json            # Настройки проверки TypeScript
├── vite.config.ts               # Корень фронтенда и dev-сервер Vite
├── README.md                    # Пользовательские сценарии и описание этапов
└── PROJECT-GUIDE.md             # Это руководство
```

Папки отражают функции платформы. Пространства имён существующих C# классов сохранены: модели по-прежнему находятся в `ADBridge.Api.Data`, многие обработчики — в `ADBridge.Api.Workspace`. Это сохраняет полные имена типов, используемые миграциями EF Core, и упрощает переход со старого кода. Классы `WorkspaceEndpoints` и `DealEndpoints` разделены с помощью `partial`, поэтому закрытые методы можно использовать в тематических частях одного класса.

### Что написано на каком языке

| Технология | Роль |
|---|---|
| TypeScript + React (TSX) | Страницы, кнопки, формы, компоненты, настройка интерфейса, обращения к API. |
| CSS | Сетка, цвета, отступы, адаптивность, анимации, тема и масштаб текста. |
| C# (.NET 10, ASP.NET Core) | HTTP API, авторизация, проверка прав, работа со сделками, данными SQLite и загрузками. |
| C# (EF Core) | Модели, связи сущностей, запросы к базе, согласованные изменения и миграции. |
| C++17 | Подбор и ранжирование рекламных площадок, учёт дат бронирований, сортировка и статистика очереди поддержки. |
| SQLite | Постоянное хранение аккаунтов, объявлений, заявок, сделок, сообщений, жалоб и обращений. |
| Python | Подготовка демонстрационных аккаунтов и запуск тестов алгоритма поддержки. |
| Docker Compose | Локальный запуск двух сервисов и сохранение данных в постоянном томе. |

### Схема взаимодействия

```mermaid
flowchart LR
    U[Пользователь] --> R[React / TypeScript]
    R <-->|HTTP + JSON / FormData| C[ASP.NET Core API / C#]
    C <-->|EF Core| D[(SQLite)]
    C <-->|Проверенные файлы| P[Каталог photos]
    C -->|JSON через stdin| M[C++ PlacementMatching]
    M -->|JSON через stdout| C
    C -->|JSON через stdin| S[C++ SupportQueueAlgorithm]
    S -->|JSON через stdout| C
```

На запрос интерфейса C# проверяет сессию, роль и принадлежность записи, получает разрешённые данные из SQLite и при необходимости запускает C++ как отдельный процесс. C++ выполняет вычисления над переданными числами и строками. C# проверяет итог и возвращает JSON для React. Фото хранятся как файлы и выдаются API по тем же правилам доступа, что и связанная запись.

## 2. База данных

- Исходный код моделей — [Database/Models](src/ADBridge.Api/Database/Models).
- Контекст — [AppDbContext.cs](src/ADBridge.Api/Database/AppDbContext.cs). Метод `OnModelCreating` определяет связи, индексы, уникальные ключи и ограничения.
- Миграции — [Database/Migrations](src/ADBridge.Api/Database/Migrations). Файлы `*.Designer.cs` и `AppDbContextModelSnapshot.cs` генерируются EF Core. Существующие идентификаторы миграций сохранены.
- В Docker SQLite находится по пути `/data/adbridge.db` внутри контейнера API, фотографии — `/data/photos`. Каталог `/data` подключён к тому `adbridge_data` (в проекте ADBridge физическое имя Docker-тома обычно `adbridge_adbridge_data`).
- При обычном запуске API из `src/ADBridge.Api` строка по умолчанию `Data Source=./data/adbridge.db`. Эта локальная база независима от базы в контейнере. Исходный код в `Database/` и пользовательские данные в `data/` имеют разные назначения.

Миграции применяет `Program.cs` при старте. Для сохранения данных используйте обычный `docker compose up --build -d`. Команда `docker compose down -v` удаляет том и данные.

| Модель | Файл в `src/ADBridge.Api/Database/Models/` |
|---|---|
| AppUser, PhoneChallenge | `AppUser.cs`, `PhoneChallenge.cs` |
| Placement, AdRequest, RecordPhoto | `PlacementRequestModels.cs` |
| PlacementOffer, PlacementDeal | `DealOfferModels.cs` |
| DealMessage, ChatAttachment | `ChatModels.cs` |
| DealSubmission, DealReview | `DealResultModels.cs` |
| PortfolioEntry, SharedPhoto | `PortfolioModels.cs`, `SharedPhoto.cs` |
| UserFollow, WorkspaceNotification | `SubscriptionModels.cs` |
| ModerationReport, ModerationAction, UserBlock | `ModerationModels.cs` |
| SupportTicket, SupportMessage, SupportEvent, SupportAttachment | `SupportModels.cs` |

## 3. Как найти нужную функцию на защите

Удобно открыть проект в редакторе, выбрать файл из таблицы и выполнить поиск по названию функции. Полные пути кликабельны.

| Что показать | React / TypeScript | C# / C++ |
|---|---|---|
| Вход и регистрация | [AuthPages.tsx](src/ADBridge.Web/src/Authentication/AuthPages.tsx) — `LoginPage`, `RegisterPage` | [AuthEndpoints.cs](src/ADBridge.Api/Authentication/AuthEndpoints.cs) — `MapAuthenticationEndpoints`; [Program.cs](src/ADBridge.Api/Program.cs) — параметры Identity |
| Cookie, CSRF и права | [ApiClient.ts](src/ADBridge.Web/src/Api/ApiClient.ts) — `apiRequest`; [RouteGuards.tsx](src/ADBridge.Web/src/Authentication/RouteGuards.tsx) | [AuthSecurity.cs](src/ADBridge.Api/Authentication/AuthSecurity.cs) — `ValidateCsrfAsync`, `UseAccountRestrictions` |
| Личный кабинет, аватар и портфолио | [ProfilePage.tsx](src/ADBridge.Web/src/Users/ProfilePage.tsx) — `ProfilePage`, `ProfileEditor`, `PortfolioEditor` | [ProfileEndpoints.cs](src/ADBridge.Api/Users/ProfileEndpoints.cs) — `GetProfile`, `SaveProfile`, `SaveEntry` |
| Каталог и черновики | [CatalogPage.tsx](src/ADBridge.Web/src/Placements/CatalogPage.tsx) — `CatalogPage`, `PlacementCard` | [PlacementEndpoints.cs](src/ADBridge.Api/Placements/PlacementEndpoints.cs) — `ListPlacements`, `CreatePlacement`, `SetPublication` |
| Создание заявки и площадки | [RecordPages.tsx](src/ADBridge.Web/src/Records/RecordPages.tsx) — `RecordEditor`, `RecordForm`, `submit` | [RequestEndpoints.cs](src/ADBridge.Api/Requests/RequestEndpoints.cs) — `CreateRequest`, `UpdateRequest`; [PlacementEndpoints.cs](src/ADBridge.Api/Placements/PlacementEndpoints.cs) |
| Мои и открытые заявки | [RequestsPage.tsx](src/ADBridge.Web/src/Requests/RequestsPage.tsx), [PublicRequestPages.tsx](src/ADBridge.Web/src/Requests/PublicRequestPages.tsx), [RequestPublication.tsx](src/ADBridge.Web/src/Requests/RequestPublication.tsx) | [RequestEndpoints.cs](src/ADBridge.Api/Requests/RequestEndpoints.cs), [PublicRequestEndpoints.cs](src/ADBridge.Api/Requests/PublicRequestEndpoints.cs) — `Visible`, `Publish` |
| Фотографии и их видимость | [RecordPhotos.tsx](src/ADBridge.Web/src/Components/RecordPhotos.tsx) — `PhotoEditor`, `PhotoGallery` | [RecordPhotoEndpoints.cs](src/ADBridge.Api/Photos/RecordPhotoEndpoints.cs), [SharedPhotoEndpoints.cs](src/ADBridge.Api/Photos/SharedPhotoEndpoints.cs), [PhotoStorage.cs](src/ADBridge.Api/Photos/PhotoStorage.cs) |
| Подбор и занятость площадок (ПМ7) | [PlacementMatches.tsx](src/ADBridge.Web/src/Matching/PlacementMatches.tsx), [MatchAvailability.tsx](src/ADBridge.Web/src/Matching/MatchAvailability.tsx) | [PlacementMatchingEndpoints.cs](src/ADBridge.Api/Matching/PlacementMatchingEndpoints.cs) — `Match`, `ReadBookings`; [PlacementMatcher.cs](src/ADBridge.Api/Matching/PlacementMatcher.cs) — `RunAsync`; [PlacementMatching.cpp](src/ADBridge.Api/Matching/PlacementMatching.cpp) — `intervalsOverlap`, `evaluatePlacement`, `rankMatches`, `findMatches` |
| Предложение и принятие | [PlacementOfferAction.tsx](src/ADBridge.Web/src/Placements/PlacementOfferAction.tsx), [OfferAndDealPages.tsx](src/ADBridge.Web/src/Deals/OfferAndDealPages.tsx) — `OfferForm`, `OfferCard` | [OfferEndpoints.cs](src/ADBridge.Api/Deals/OfferEndpoints.cs) — `Create`, `DecideOffer` |
| Завершение сделки, доработка, отзыв | [DealPage.tsx](src/ADBridge.Web/src/Deals/DealPage.tsx), [DealResultActions.tsx](src/ADBridge.Web/src/Deals/DealResultActions.tsx) — `SubmitResult`, `DecisionButtons` | [DealEndpoints.cs](src/ADBridge.Api/Deals/DealEndpoints.cs) — `ForMember`, `Submit`, `Decide`, `Review` |
| Чат и системные сообщения | [ChatsPage.tsx](src/ADBridge.Web/src/Chats/ChatsPage.tsx), [DealChat.tsx](src/ADBridge.Web/src/Chats/DealChat.tsx) — `DealChat`, `MessageBubble`, `ChatResultCard` | [ChatEndpoints.cs](src/ADBridge.Api/Chats/ChatEndpoints.cs) — `ListChats`, `ListMessages`, `SendMessage`, `MarkRead`, `SystemCode`; [ChatFiles.cs](src/ADBridge.Api/Chats/ChatFiles.cs) |
| Подписки и уведомления | [MarketplacePages.tsx](src/ADBridge.Web/src/Marketplace/MarketplacePages.tsx), [NotificationsPage.tsx](src/ADBridge.Web/src/Marketplace/NotificationsPage.tsx) | [SubscriptionEndpoints.cs](src/ADBridge.Api/Marketplace/SubscriptionEndpoints.cs) — `ListFeed`, `Notify` |
| Корзина | [TrashPage.tsx](src/ADBridge.Web/src/Trash/TrashPage.tsx), [TrashNotice.tsx](src/ADBridge.Web/src/Trash/TrashNotice.tsx) | [TrashEndpoints.cs](src/ADBridge.Api/Trash/TrashEndpoints.cs) — `MoveToTrash`, `RestorePlacement`, `RestoreRequest` |
| Администрирование и жалобы (ПМ8) | [AdminPages.tsx](src/ADBridge.Web/src/Admin/AdminPages.tsx) — `AdminOverview`, `AdminReports`, `AdminUsers`; [ReportPages.tsx](src/ADBridge.Web/src/Admin/ReportPages.tsx) | [AdminEndpoints.cs](src/ADBridge.Api/Admin/AdminEndpoints.cs) — `Restrict`, `Decide`, `HidePublication`, `Log`; [ReportEndpoints.cs](src/ADBridge.Api/Admin/ReportEndpoints.cs) |
| Обращение в техподдержку | [SupportPages.tsx](src/ADBridge.Web/src/Support/SupportPages.tsx) — `PublicSupport`, `TicketForm`, `TicketThread`, `AdminSupport` | [SupportEndpoints.cs](src/ADBridge.Api/Support/SupportEndpoints.cs) — `Create`, `GuestId`, `Reply`, `ChangeStatus`, `ChangePriority` |
| Очередь обращения и статистика (ПМ7) | [SupportPages.tsx](src/ADBridge.Web/src/Support/SupportPages.tsx) — `QueueStatistics` | [SupportQueueAlgorithm.cpp](src/ADBridge.Api/Support/SupportQueueAlgorithm.cpp) — `recommend`, `is_overdue`, `more_urgent`, `analyze`; [SupportQueue.cs](src/ADBridge.Api/Support/SupportQueue.cs) — `AnalyzeAsync`; [SupportRules.cs](src/ADBridge.Api/Support/SupportRules.cs) — `Analyze` |
| Изменение языка | [LanguageSettings.tsx](src/ADBridge.Web/src/Localization/LanguageSettings.tsx), [InterfaceTranslations.ts](src/ADBridge.Web/src/Localization/InterfaceTranslations.ts), [DisplayFormatting.ts](src/ADBridge.Web/src/Localization/DisplayFormatting.ts) | [ApiErrorCatalog.cs](src/ADBridge.Api/Localization/ApiErrorCatalog.cs) — `WithCodes` |
| Тема и размер текста | [AppearanceSettings.tsx](src/ADBridge.Web/src/Appearance/AppearanceSettings.tsx), [appearance.css](src/ADBridge.Web/src/Styles/appearance.css) | Настройки темы и языка сохраняются локально в браузере |

### Где искать кнопки, страницы и стили

- Все URL перечислены в [App.tsx](src/ADBridge.Web/src/App.tsx). Найдите в нём `<Route path="...">` и перейдите к указанному компоненту. Серверные маршруты начинаются в [Program.cs](src/ADBridge.Api/Program.cs), а маршруты площадок и заявок — в [WorkspaceRoutes.cs](src/ADBridge.Api/Workspace/WorkspaceRoutes.cs).
- Боковое меню находится в [WorkspaceLayout.tsx](src/ADBridge.Web/src/Workspace/WorkspaceLayout.tsx), публичная шапка и подвал — в [PublicLayout.tsx](src/ADBridge.Web/src/Landing/PublicLayout.tsx).
- Для конкретной кнопки русский текст находится в вызове `t("Название кнопки")` внутри TSX. Обработчик `onClick` выполняет действие, `onSubmit` отправляет форму. Запрос проходит через `apiRequest`; по URL запроса можно найти соответствующий `MapGet`, `MapPost`, `MapPut` или `MapDelete` в API.
- Стили находятся в [Styles](src/ADBridge.Web/src/Styles). Классы кнопок `button`, `button-red`, `button-outline` определены в `style.css`. Прочие основные файлы: `work-layout.css` — шапка, меню и обзор; `workspace-records.css` — каталог, заявки и формы; `collaboration.css` — сделки и портфолио; `chats.css` — чаты; `admin.css` — админка; `support.css` — поддержка; `appearance.css` — палитра и настройки темы; `placement-examples.css` — карусель примеров. Порядок импорта указан в [main.tsx](src/ADBridge.Web/src/main.tsx).
- Словарь [InterfaceTranslations.ts](src/ADBridge.Web/src/Localization/InterfaceTranslations.ts) хранит русский ключ, затем английский и казахский перевод. [LanguageSettings.tsx](src/ADBridge.Web/src/Localization/LanguageSettings.tsx) выбирает нужный перевод и сохраняет язык. [ApiErrorTranslations.ts](src/ADBridge.Web/src/Localization/ApiErrorTranslations.ts) связывает код серверной ошибки с ключом словаря.

## 4. Запуск и демонстрация

Из корня проекта (Docker Desktop должен быть запущен):

```bash
docker compose up --build -d
docker compose ps
curl -fsS http://localhost:8080/api/health
```

Сайт доступен по [http://localhost:5173](http://localhost:5173). Страницы для защиты: [каталог](http://localhost:5173/catalog), [мои заявки](http://localhost:5173/requests), [сделки](http://localhost:5173/deals), [чаты](http://localhost:5173/chats), [поддержка](http://localhost:5173/support), [админка](http://localhost:5173/admin). Для учебной демонстрации используйте уже подготовленные аккаунты в локальном файле `DEMO-ACCOUNTS.local.md`. При необходимости подготовки демоданных команда описана в [README.md](README.md).

Отдельные проверки компиляции из корня (при установленных Node.js 22 и .NET 10 SDK с актуальным исправляющим обновлением):

```bash
npm ci
npm run build
dotnet build src/ADBridge.Api/ADBridge.Api.csproj
```

API использует пакеты Identity и EF Core версии 10.0.16. Контейнер API использует ASP.NET Core 10.0.16. Зависимости React и TypeScript воспроизводятся по `package-lock.json`.

Для запуска вне Docker используют два терминала: `npm run dev` и `dotnet run --project src/ADBridge.Api/ADBridge.Api.csproj --urls http://localhost:8080`. При локальном запуске SQL-файл определяется рабочей папкой API и строкой `ConnectionStrings__Default`. Для использования C++ вне Docker дополнительно задайте пути к собранным модулям через `PlacementMatcher__Path` и `Support__Executable`.

### Служебные файлы и восстановление сборки

`node_modules/`, `bin/`, `obj/`, `dist/` и локальные кеши автоматически восстанавливаются командами установки и сборки. Они исключены из Git и контекстов Docker. Исходные миграции в `Database/Migrations/` остаются частью проекта. Файлы в `data/`, том `adbridge_data` и локальный файл демонстрационных логинов содержат пользовательские данные и сохраняются отдельно.

Оба Python-скрипта входят в проект. `prepare-demo.py` подготавливает демонстрационные данные, `test-support.py` проверяет расчёт очереди. Примеры запуска описаны ниже.

### Самостоятельный запуск C++ на Mac

Потребуются Apple Clang из Xcode Command Line Tools (при необходимости `xcode-select --install`) и заголовки nlohmann/json через Homebrew. Команды из корня проекта:

```bash
brew install nlohmann-json
clang++ -std=c++17 -O2 -Wall -Wextra -Wpedantic \
  -I "$(brew --prefix nlohmann-json)/include" \
  src/ADBridge.Api/Matching/PlacementMatching.cpp -o /tmp/adbridge-matcher

clang++ -std=c++17 -O2 -Wall -Wextra -Wpedantic \
  -I "$(brew --prefix nlohmann-json)/include" \
  src/ADBridge.Api/Support/SupportQueueAlgorithm.cpp -o /tmp/adbridge-support
```

**Подбор площадок.** Например, заявка на баннер в Алматы на три дня. У первой площадки бронирование начинается в последний день заявки, у второй — на следующий день. Дневная цена 10 000 ₸ укладывается в бюджет 30 000 ₸.

```bash
/tmp/adbridge-matcher <<'JSON'
{
  "limit": 10,
  "request": {"cityKey":"АЛМАТЫ","countryKey":null,"format":"banner","budgetKzt":30000,"days":3,"startDay":20000,"endDay":20002},
  "placements": [
    {"id":"busy","cityKey":"АЛМАТЫ","format":"banner","priceKzt":10000,"priceUnit":"perDay","countryKey":null,"audienceCountryKey":null,"bookings":[{"startDay":20002,"endDay":20006}]},
    {"id":"free","cityKey":"АЛМАТЫ","format":"banner","priceKzt":10000,"priceUnit":"perDay","countryKey":null,"audienceCountryKey":null,"bookings":[{"startDay":20003,"endDay":20006}]}
  ]
}
JSON
```

Ожидаемый вывод:

```json
{"matches":[{"availability":"busy","clarify":[],"id":"busy","reasons":["same_city","same_format","within_budget"]},{"availability":"no_overlap","clarify":[],"id":"free","reasons":["same_city","same_format","within_budget"]}]}
```

`intervalsOverlap` учитывает обе границы интервала. `evaluatePlacement` проверяет критерии и сопоставимость бюджета, `rankMatches` сортирует результаты. ID сравнивается при равных показателях. В рабочем API ориентировочная цена передаётся с единицей `estimate` и требует уточнения.

**Очередь поддержки.** Обращение A ждёт решения проблемы доступа сутки. Обращение B уже решено за час, первый ответ получен через 10 минут.

```bash
/tmp/adbridge-support <<'JSON'
{"now":1700172800,"tickets":[{"id":"A","category":"access","status":"new","priorityOverride":null,"createdAt":1700086400,"waitingSince":1700086400,"firstResponseAt":null,"resolvedAt":null},{"id":"B","category":"technical","status":"resolved","priorityOverride":null,"createdAt":1700169200,"waitingSince":1700169200,"firstResponseAt":1700169800,"resolvedAt":1700172800}]}
JSON
python3 scripts/test-support.py /tmp/adbridge-support
```

Ожидаемый вывод в JSON (порядок ключей несущественен):

```json
{"items":[{"id":"A","effectivePriority":"critical","recommendedPriority":"critical","overdue":true},{"id":"B","effectivePriority":"normal","recommendedPriority":"normal","overdue":false}],"stats":{"categoryCounts":{"access":1,"appeal":0,"deal":0,"login":0,"other":0,"platform":0,"technical":1},"statusCounts":{"closed":0,"new":1,"resolved":1,"review":0,"waiting":0},"overdueCount":1,"averageResponseMinutes":10.0,"averageResolutionMinutes":60.0}}
```

`recommend` повышает приоритет каждые 24 часа, `is_overdue` сравнивает ожидание с порогом, `more_urgent` задаёт порядок, `analyze` формирует очередь и подсчитывает статистику. Сервер может вручную сохранить эффективный приоритет. Если бинарный модуль поддержки недоступен или вывод не прошёл проверку, C# использует `SupportRules.Analyze`. Подробные правила и сведения о защите запросов есть в [README.md](README.md).

## 5. Таблица старых и новых путей

Таблицы ниже перечисляют перемещённые и разделённые исходники. Внутри каждого подраздела пути относительны к указанному каталогу проекта. Стандартные файлы конфигурации сохранили имена.

### ASP.NET Core и C++

Пути относительно `src/ADBridge.Api/`.

| Было | Стало |
|---|---|
| `Migrations/*.cs` | [`Database/Migrations/*.cs`](src/ADBridge.Api/Database/Migrations), имена файлов и содержимое сохранены |
| `Contracts/ApiErrorCatalog.cs` | [`Localization/ApiErrorCatalog.cs`](src/ADBridge.Api/Localization/ApiErrorCatalog.cs) |
| `Contracts/AuthContracts.cs` | [`Authentication/AuthContracts.cs`](src/ADBridge.Api/Authentication/AuthContracts.cs) |
| `Matching/matcher.cpp` | [`Matching/PlacementMatching.cpp`](src/ADBridge.Api/Matching/PlacementMatching.cpp) |
| `Program.cs` | [`Program.cs`](src/ADBridge.Api/Program.cs)<br>[`Authentication/AuthEndpoints.cs`](src/ADBridge.Api/Authentication/AuthEndpoints.cs)<br>[`Authentication/AuthSecurity.cs`](src/ADBridge.Api/Authentication/AuthSecurity.cs)<br>[`Development/AdminSeed.cs`](src/ADBridge.Api/Development/AdminSeed.cs) |
| `Support/SupportModels.cs` | [`Database/Models/SupportModels.cs`](src/ADBridge.Api/Database/Models/SupportModels.cs) |
| `Support/support.cpp` | [`Support/SupportQueueAlgorithm.cpp`](src/ADBridge.Api/Support/SupportQueueAlgorithm.cpp) |
| `Workspace/AdminEndpoints.cs` | [`Admin/AdminEndpoints.cs`](src/ADBridge.Api/Admin/AdminEndpoints.cs) |
| `Workspace/ChatFiles.cs` | [`Chats/ChatFiles.cs`](src/ADBridge.Api/Chats/ChatFiles.cs) |
| `Workspace/CollaborationModels.cs` | [`Database/Models/ChatModels.cs`](src/ADBridge.Api/Database/Models/ChatModels.cs)<br>[`Database/Models/DealResultModels.cs`](src/ADBridge.Api/Database/Models/DealResultModels.cs)<br>[`Database/Models/PortfolioModels.cs`](src/ADBridge.Api/Database/Models/PortfolioModels.cs)<br>[`Database/Models/SharedPhoto.cs`](src/ADBridge.Api/Database/Models/SharedPhoto.cs) |
| `Workspace/DealEndpoints.cs` | [`Deals/DealEndpoints.cs`](src/ADBridge.Api/Deals/DealEndpoints.cs)<br>[`Chats/ChatEndpoints.cs`](src/ADBridge.Api/Chats/ChatEndpoints.cs) |
| `Workspace/ModerationAccess.cs` | [`Admin/ModerationAccess.cs`](src/ADBridge.Api/Admin/ModerationAccess.cs) |
| `Workspace/ModerationModels.cs` | [`Database/Models/ModerationModels.cs`](src/ADBridge.Api/Database/Models/ModerationModels.cs) |
| `Workspace/OpenRequests.cs` | [`Requests/PublicRequestEndpoints.cs`](src/ADBridge.Api/Requests/PublicRequestEndpoints.cs) |
| `Workspace/PhoneChallenge.cs` | [`Database/Models/PhoneChallenge.cs`](src/ADBridge.Api/Database/Models/PhoneChallenge.cs) |
| `Workspace/PhoneEndpoints.cs` | [`Authentication/PhoneEndpoints.cs`](src/ADBridge.Api/Authentication/PhoneEndpoints.cs) |
| `Workspace/PhoneVerification.cs` | [`Authentication/PhoneVerification.cs`](src/ADBridge.Api/Authentication/PhoneVerification.cs) |
| `Workspace/PhotoEndpoints.cs` | [`Photos/RecordPhotoEndpoints.cs`](src/ADBridge.Api/Photos/RecordPhotoEndpoints.cs) |
| `Workspace/PhotoStorage.cs` | [`Photos/PhotoStorage.cs`](src/ADBridge.Api/Photos/PhotoStorage.cs) |
| `Workspace/ProfileEndpoints.cs` | [`Users/ProfileEndpoints.cs`](src/ADBridge.Api/Users/ProfileEndpoints.cs) |
| `Workspace/RecordRemoval.cs` | [`Trash/TrashEndpoints.cs`](src/ADBridge.Api/Trash/TrashEndpoints.cs) |
| `Workspace/ReportEndpoints.cs` | [`Admin/ReportEndpoints.cs`](src/ADBridge.Api/Admin/ReportEndpoints.cs) |
| `Workspace/RequestGeography.cs` | [`Requests/RequestGeography.cs`](src/ADBridge.Api/Requests/RequestGeography.cs) |
| `Workspace/SearchText.cs` | [`Common/SearchText.cs`](src/ADBridge.Api/Common/SearchText.cs) |
| `Workspace/SharedPhotoEndpoints.cs` | [`Photos/SharedPhotoEndpoints.cs`](src/ADBridge.Api/Photos/SharedPhotoEndpoints.cs) |
| `Workspace/SocialEndpoints.cs` | [`Marketplace/SubscriptionEndpoints.cs`](src/ADBridge.Api/Marketplace/SubscriptionEndpoints.cs) |
| `Workspace/SocialModels.cs` | [`Database/Models/SubscriptionModels.cs`](src/ADBridge.Api/Database/Models/SubscriptionModels.cs) |
| `Workspace/TradingEndpoints.cs` | [`Deals/OfferEndpoints.cs`](src/ADBridge.Api/Deals/OfferEndpoints.cs) |
| `Workspace/TradingModels.cs` | [`Database/Models/DealOfferModels.cs`](src/ADBridge.Api/Database/Models/DealOfferModels.cs) |
| `Workspace/WorkspaceEndpoints.cs` | [`Workspace/WorkspaceRoutes.cs`](src/ADBridge.Api/Workspace/WorkspaceRoutes.cs)<br>[`Placements/PlacementEndpoints.cs`](src/ADBridge.Api/Placements/PlacementEndpoints.cs)<br>[`Requests/RequestEndpoints.cs`](src/ADBridge.Api/Requests/RequestEndpoints.cs)<br>[`Matching/PlacementMatchingEndpoints.cs`](src/ADBridge.Api/Matching/PlacementMatchingEndpoints.cs) |
| `Workspace/WorkspaceModels.cs` | [`Database/Models/PlacementRequestModels.cs`](src/ADBridge.Api/Database/Models/PlacementRequestModels.cs) |
| `data/AppDbContext.cs` | [`Database/AppDbContext.cs`](src/ADBridge.Api/Database/AppDbContext.cs) |
| `data/AppUser.cs` | [`Database/Models/AppUser.cs`](src/ADBridge.Api/Database/Models/AppUser.cs) |

### React, TypeScript и CSS

Пути относительно `src/ADBridge.Web/src/`.

| Было | Стало |
|---|---|
| `AdminPages.tsx` | [`Admin/AdminPages.tsx`](src/ADBridge.Web/src/Admin/AdminPages.tsx) |
| `App.tsx` | [`App.tsx`](src/ADBridge.Web/src/App.tsx)<br>[`Authentication/AuthContext.tsx`](src/ADBridge.Web/src/Authentication/AuthContext.tsx)<br>[`Authentication/AuthPages.tsx`](src/ADBridge.Web/src/Authentication/AuthPages.tsx)<br>[`Authentication/RouteGuards.tsx`](src/ADBridge.Web/src/Authentication/RouteGuards.tsx)<br>[`Landing/PublicLayout.tsx`](src/ADBridge.Web/src/Landing/PublicLayout.tsx)<br>[`Landing/LandingPage.tsx`](src/ADBridge.Web/src/Landing/LandingPage.tsx)<br>[`Users/AccountPages.tsx`](src/ADBridge.Web/src/Users/AccountPages.tsx) |
| `Appearance.tsx` | [`Appearance/AppearanceSettings.tsx`](src/ADBridge.Web/src/Appearance/AppearanceSettings.tsx) |
| `Avatar.tsx` | [`Components/Avatar.tsx`](src/ADBridge.Web/src/Components/Avatar.tsx) |
| `Brand.tsx` | [`Components/Brand.tsx`](src/ADBridge.Web/src/Components/Brand.tsx) |
| `ChatsPage.tsx` | [`Chats/ChatsPage.tsx`](src/ADBridge.Web/src/Chats/ChatsPage.tsx) |
| `DealChat.tsx` | [`Chats/DealChat.tsx`](src/ADBridge.Web/src/Chats/DealChat.tsx) |
| `DealPage.tsx` | [`Deals/DealPage.tsx`](src/ADBridge.Web/src/Deals/DealPage.tsx) |
| `DealResultActions.tsx` | [`Deals/DealResultActions.tsx`](src/ADBridge.Web/src/Deals/DealResultActions.tsx) |
| `LandingFaq.tsx` | [`Landing/LandingFaq.tsx`](src/ADBridge.Web/src/Landing/LandingFaq.tsx) |
| `Marketplace.tsx` | [`Requests/PublicRequestPages.tsx`](src/ADBridge.Web/src/Requests/PublicRequestPages.tsx)<br>[`Marketplace/MarketplacePages.tsx`](src/ADBridge.Web/src/Marketplace/MarketplacePages.tsx)<br>[`Marketplace/NotificationsPage.tsx`](src/ADBridge.Web/src/Marketplace/NotificationsPage.tsx)<br>[`Placements/PlacementAnnouncement.tsx`](src/ADBridge.Web/src/Placements/PlacementAnnouncement.tsx)<br>[`Requests/RequestPublication.tsx`](src/ADBridge.Web/src/Requests/RequestPublication.tsx) |
| `MatchAvailability.tsx` | [`Matching/MatchAvailability.tsx`](src/ADBridge.Web/src/Matching/MatchAvailability.tsx) |
| `PhoneForms.tsx` | [`Authentication/PhoneForms.tsx`](src/ADBridge.Web/src/Authentication/PhoneForms.tsx) |
| `PlacementExamples.tsx` | [`Landing/PlacementExamples.tsx`](src/ADBridge.Web/src/Landing/PlacementExamples.tsx) |
| `PlacementMatches.tsx` | [`Matching/PlacementMatches.tsx`](src/ADBridge.Web/src/Matching/PlacementMatches.tsx) |
| `ProfilePage.tsx` | [`Users/ProfilePage.tsx`](src/ADBridge.Web/src/Users/ProfilePage.tsx) |
| `RecordConfirmDialog.tsx` | [`Components/RecordConfirmDialog.tsx`](src/ADBridge.Web/src/Components/RecordConfirmDialog.tsx) |
| `RecordPhotos.tsx` | [`Components/RecordPhotos.tsx`](src/ADBridge.Web/src/Components/RecordPhotos.tsx) |
| `Reports.tsx` | [`Admin/ReportPages.tsx`](src/ADBridge.Web/src/Admin/ReportPages.tsx) |
| `RequestCityFields.tsx` | [`Components/RequestCityFields.tsx`](src/ADBridge.Web/src/Components/RequestCityFields.tsx) |
| `SearchFilters.tsx` | [`Components/SearchFilters.tsx`](src/ADBridge.Web/src/Components/SearchFilters.tsx) |
| `SupportPages.tsx` | [`Support/SupportPages.tsx`](src/ADBridge.Web/src/Support/SupportPages.tsx) |
| `TradingPages.tsx` | [`Deals/OfferAndDealPages.tsx`](src/ADBridge.Web/src/Deals/OfferAndDealPages.tsx) |
| `TrashNotice.tsx` | [`Trash/TrashNotice.tsx`](src/ADBridge.Web/src/Trash/TrashNotice.tsx) |
| `TrashPage.tsx` | [`Trash/TrashPage.tsx`](src/ADBridge.Web/src/Trash/TrashPage.tsx) |
| `WorkLayout.tsx` | [`Workspace/WorkspaceLayout.tsx`](src/ADBridge.Web/src/Workspace/WorkspaceLayout.tsx) |
| `WorkspaceOverview.tsx` | [`Workspace/WorkspaceOverview.tsx`](src/ADBridge.Web/src/Workspace/WorkspaceOverview.tsx) |
| `WorkspaceRecords.tsx` | [`Records/RecordTypes.ts`](src/ADBridge.Web/src/Records/RecordTypes.ts)<br>[`Placements/PlacementState.ts`](src/ADBridge.Web/src/Placements/PlacementState.ts)<br>[`Api/ApiData.tsx`](src/ADBridge.Web/src/Api/ApiData.tsx)<br>[`Localization/DisplayFormatting.ts`](src/ADBridge.Web/src/Localization/DisplayFormatting.ts)<br>[`Placements/CatalogPage.tsx`](src/ADBridge.Web/src/Placements/CatalogPage.tsx)<br>[`Requests/RequestsPage.tsx`](src/ADBridge.Web/src/Requests/RequestsPage.tsx)<br>[`Placements/PlacementOfferAction.tsx`](src/ADBridge.Web/src/Placements/PlacementOfferAction.tsx)<br>[`Records/RecordPages.tsx`](src/ADBridge.Web/src/Records/RecordPages.tsx) |
| `admin.css` | [`Styles/admin.css`](src/ADBridge.Web/src/Styles/admin.css) |
| `api-errors.ts` | [`Localization/ApiErrorTranslations.ts`](src/ADBridge.Web/src/Localization/ApiErrorTranslations.ts) |
| `api.ts` | [`Api/ApiClient.ts`](src/ADBridge.Web/src/Api/ApiClient.ts) |
| `appearance.css` | [`Styles/appearance.css`](src/ADBridge.Web/src/Styles/appearance.css) |
| `chats.css` | [`Styles/chats.css`](src/ADBridge.Web/src/Styles/chats.css) |
| `collaboration.css` | [`Styles/collaboration.css`](src/ADBridge.Web/src/Styles/collaboration.css) |
| `i18n.tsx` | [`Localization/LanguageSettings.tsx`](src/ADBridge.Web/src/Localization/LanguageSettings.tsx) |
| `placement-examples.css` | [`Styles/placement-examples.css`](src/ADBridge.Web/src/Styles/placement-examples.css) |
| `style.css` | [`Styles/style.css`](src/ADBridge.Web/src/Styles/style.css) |
| `support.css` | [`Styles/support.css`](src/ADBridge.Web/src/Styles/support.css) |
| `translations.ts` | [`Localization/InterfaceTranslations.ts`](src/ADBridge.Web/src/Localization/InterfaceTranslations.ts) |
| `trash.ts` | [`Trash/TrashActions.ts`](src/ADBridge.Web/src/Trash/TrashActions.ts) |
| `useWriteAction.ts` | [`Api/useWriteAction.ts`](src/ADBridge.Web/src/Api/useWriteAction.ts) |
| `work-layout.css` | [`Styles/work-layout.css`](src/ADBridge.Web/src/Styles/work-layout.css) |
| `workspace-records.css` | [`Styles/workspace-records.css`](src/ADBridge.Web/src/Styles/workspace-records.css) |


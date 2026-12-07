<div align="center">

# RobRun Clan Kit

**Закрытый self-hosted веб-штаб и круглосуточный Discord-бот для кланов игры ROB RUN (Kefir)**

[![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs)](apps/web)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.base.json)
[![Discord.js](https://img.shields.io/badge/Discord.js-14-5865F2?style=flat-square&logo=discord&logoColor=white)](apps/bot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](packages/db)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](docker-compose.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](package.json)

[Скриншоты](#-скриншоты) · [Возможности](#-возможности) · [Архитектура](#-архитектура) · [Быстрый запуск](#-быстрый-запуск-через-docker) · [Документация](docs/user-guide.md) · [Обновление данных](#-обновление-игровых-данных-и-иконок)

</div>

---

**RobRun Clan Kit** — это автономный тактический штаб для клана в **ROB RUN**, который разворачивается за пару минут через `docker compose up -d --build`.  
Сайт и Discord-бот работают в единой связке: заявки в клан, сборы на ограбления/бизвары/конвои, тревога `/raid`, склад общака, смена рангов и вайп-сезоны синхронизируются в реальном времени.

> 📖 **Нужна инструкция для игроков и офицеров?** Откройте полное **[Руководство пользователя и офицера](docs/user-guide.md)** (права 4 рангов, репутация, разбор карт, поставок, инвентаря ограблений и всех 8 калькуляторов).

---

## 📸 Скриншоты

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/03-operations.webp" alt="Операции и проверенный инвентарь" />
      <br /><sub><b>Операции (`/operations`):</b> сборы, иллюстрации целей и разделение обязательного/опционального инвентаря</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/05-shipments-zoom.webp" alt="Дерево поставок в приближении и инспектор" />
      <br /><sub><b>Поставки Ленни (`/shipments`):</b> 4K-спрайты без замыливания и инспектор цепочки</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/07-maps-settlements.webp" alt="Карта Поселений" />
      <br /><sub><b>Карта «Поселения» (`/maps`):</b> 10 районов, 547 гексов и схемы 31 участка</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/10-discord-sync.webp" alt="Синхронизация с Discord-ботом" />
      <br /><sub><b>Discord-бот:</b> автосозданные роли, каналы и сборы с live-синхронизацией</sub>
    </td>
  </tr>
</table>

<details>
<summary><b>Показать остальные скриншоты (Вход, Главная, Вся схема поставок, Лути-Бей, Бухгалтерия, Калькуляторы)</b></summary>
<br />

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/01-login.webp" alt="Экран входа" />
      <br /><sub><b>Вход (`/login`):</b> закрытая авторизация через Discord OAuth2</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/02-dashboard.webp" alt="Главная панель штаба" />
      <br /><sub><b>Главная (`/`):</b> тревога <code>/raid</code>, казна, сервер сезона и ближайшие вылазки</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/04-shipments-tree.webp" alt="Общий вид дерева поставок" />
      <br /><sub><b>Дерево поставок (`/shipments`):</b> обзор всех 8 веток и 172 узлов</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/06-maps-looty-bay.webp" alt="Карта Лути-Бей" />
      <br /><sub><b>Лути-Бей (`/maps`):</b> 28 ограблений, 22 бизвара и точки лута</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/08-treasury.webp" alt="Бухгалтерия и общак" />
      <br /><sub><b>Бухгалтерия (`/treasury`):</b> чистая/грязная казна, отмыв и вещевой общак</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/09-calculators-raid.webp" alt="Тактические калькуляторы" />
      <br /><sub><b>Калькуляторы (`/calculators`):</b> 8 инструментов с игровыми иконками</sub>
    </td>
  </tr>
</table>

</details>

---

## ✨ Возможности

### 🔐 Закрытый доступ, рекрутинг и авто-кик
- **Только свой клан (Discord OAuth2):** вход на сайт разрешён только участникам кланового Discord-сервера с назначенной ролью (`Leader`, `Officer`, `Fighter`, `Recruit`).
- **Система заявок (`📝-apply` → `📋-applications-review`):** открытая панель с кнопкой и `/apply` для кандидатов; автоматическая подсветка истории прошлых исключений кандидата, одобрение офицером на сайте (`/roster`) или прямо в Discord с автовыдачей роли, отказ или перманентный бан (для `Leader`).
- **Двусторонний авто-кик, причины и пермбан (`Discord ↔ Сайт`):** снятие клановых ролей или кик в Discord мгновенно закрывает сессию на сайте; исключение через `/kick` или `/roster` требует обязательную причину, фиксируется в журнале («Исключённые и забаненные») и снимает роли / кикает в Discord; `Leader` может выдать или снять перманентный бан в Discord.
- **Строгая иерархия рангов (`Leader > Officer > Fighter > Recruit`):** управлять и исключать можно только участников строго ниже себя по рангу (`Officer` не может трогать другого `Officer` или `Leader`).
- **Контроль бизвар-допуска:** рекруты (`Recruit`) автоматически помечаются предупреждением при записи на бизвар (в соответствии с игровым ограничением ROB RUN).

### 🗺️ 5 тактических карт (`100%` выверенные координаты)
- **Лути-Бей:** переключение **Вектор (SVG) / Спутник (тайлы)**, 28 ограблений (с проверенным по клиенту игры инвентарём), 22 точки бизваров и `1006` объектов лута/сервисов.
- **Поселения:** 10 районов, `547` гексов (`510` участков + особые постройки с 4K-иконками в инспекторе), разметка владений (`Наш клан` / `Враг` / `Союзник` / `Цель`), налоги и типовые схемы на 31 участок.
- **Центр сбыта**, **Мотель Ленни** и **Тюрьма:** выверенные схемы локаций (Скупщик, Подозрительная дверь, вертолётные/автопарковки, клады и выходы).
- **Сезонные и постоянные метки:** сезонные метки очищаются при `/wipe`, постоянные живут вечно; за одобренную офицером метку автор получает `+10` репутации.

### 🎯 Операции и живая синхронизация (`Сайт ↔ Discord`)
- **Ограбления, Бизвары (`3v3` / `6v6` / `12v12`) и Конвои:** создание сборов на сайте с автопубликацией в `💰-heists-and-convoys` и `⚔️-bizwars`, опциональным **голосовым каналом в Discord** (автоматически удаляется после завершения и выхода участников), выбором часового пояса и относительными таймерами `<t:UNIX:R>`.
- **Выверенный инвентарь ограблений:** чёткое разделение обязательных ключей/инструментов (`Бур` только для Банка, `Ключ-карта` / `ID-карта` / `Ключи от комнат`) и опциональных (`Джеммер` только для угона Ламбы в Гранд-отеле, `Стеклорез` для экспонатов галереи, `Мини-бур` для сейфов).
- **Итоги и делёжка:** отметка явки/неявки/запаса, автоматический расчёт доли казны и выплаты на каждого явившегося бойца, фиксация ставок бизваров (`won` / `refunded` / `burned`).
- **Реалтайм без F5:** изменения из Discord (запись, отмена, `/raid`, состав, заявки, казна, поставки, карты, смена сезона) мгновенно обновляют веб-штаб через PostgreSQL `LISTEN/NOTIFY` + SSE.

### 💰 Бухгалтерия, поставки Ленни и калькуляторы
- **Двойная казна и общак (`/treasury`):** раздельные балансы **Чистой казны (Банк)** и **Грязных денег**, отмыв с учётом налога Поселений (`0%` своя база / `5%` аренда), учёт декодеров/фьюзов/буров и запросы ресурсов, синхронизированные с Discord.
- **Дерево поставок Ленни (`/shipments`):** единое интерактивное дерево всех **172 узлов** и **8 веток** с 4K-спрайтами, зумом до `250%` без замыливания, расчётом стоимости цепочки пререквизитов, пакетным открытием и отметками соклановцев.
- **8 калькуляторов (`/calculators`):** Рейд базы, Скупщик/Делёжка, Отмыв казны, Комплект бизвара, Доход базы/бизнеса, **TTK по всем 46 видам оружия** (с силуэтами), Срок до вайпа (потолок 40 лет/цикл) и Грузы (`Сбыт` vs `Верстак`).
- **Репутация, вайпы (`/wipe`) и стримы (`/stream`):** сезонная и общая репутация, подсказки повышения `Recruit → Fighter`, Доска почёта прошлых сезонов и опциональные анонсы стримов с напоминанием про `Streamer Mode`.

---

## 🏗️ Архитектура

```mermaid
flowchart LR
    User["Игрок / Офицер"] -->|"HTTPS / OAuth2 + SSE"| Web["@robrun/web (Next.js 15)"]
    Discord["Discord Сервер Клана"] <-->|"Slash Commands / Buttons"| Bot["@robrun/bot (discord.js)"]
    Web <-->|"Internal HTTP Bridge (:3001)"| Bot
    Web -->|"Drizzle ORM + LISTEN/NOTIFY"| PG[("PostgreSQL 16")]
    Bot -->|"Drizzle ORM + pg_notify"| PG
    Data["data/*.json + public/icons + public/tiles"] -.->|"Read-Only Volumes"| Web
```

### Структура монорепо

| Путь | Назначение |
|---|---|
| [`apps/web`](apps/web) | Веб-штаб на Next.js 15 App Router, Tailwind CSS и Leaflet (порт `3000`) |
| [`apps/bot`](apps/bot) | Discord-бот на `discord.js` v14 + внутренний HTTP-мост (порт `3001`) |
| [`packages/shared`](packages/shared) | Общие Zod-схемы, калькуляторы, права рангов, i18n (`RU`/`EN`), резолверы иконок и граф поставок |
| [`packages/db`](packages/db) | Схема Drizzle ORM, миграции (`drizzle/`), `LISTEN/NOTIFY` клиент |
| [`data`](data) | Игровые справочники JSON (`items`, `weapons`, `shipments`, `heists`, `businesses`, `barters`, `maps/*`) |
| [`discord/layout.json`](discord/layout.json) | Шаблон ролей, категорий и 8 каналов для автонастройки `/setup` |
| [`scripts`](scripts) | Скрипты синхронизации данных (`sync-data.ts`), 4K-иконок (`sync-icons.ts`), нарезки карт (`tile-maps.ts`) и валидации (`validate-data.ts`) |
| [`docs`](docs) | [Руководство пользователя](docs/user-guide.md), чеклист, девлог и трекер багов |

---

## 🚀 Быстрый запуск через Docker

### 1. Создайте приложение в Discord Developer Portal
1. Перейдите в [Discord Developer Portal](https://discord.com/developers/applications) и нажмите **New Application**.
2. В разделе **OAuth2 → Redirects** добавьте callback-URL вашего штаба:
   - Локально: `http://localhost:3000/api/auth/callback`
   - На сервере / домене: `https://your-domain-or-ip/api/auth/callback`
3. В разделе **Bot → Privileged Gateway Intents** обязательно включите **`SERVER MEMBERS INTENT`** (нужен для мгновенного авто-кика при снятии роли или кике с сервера).
4. В **OAuth2 → URL Generator** выберите scopes `bot` + `applications.commands` и права `Administrator` (или `Manage Roles`, `Manage Channels`, `Kick Members`, `Ban Members`, `Send Messages`, `Embed Links`, `Read Message History`, `Connect`, `Move Members`), затем пригласите бота на сервер клана.

### 2. Настройте `.env`
```bash
cp .env.example .env
```
Заполните обязательные переменные в `.env`:

| Переменная | Описание |
|---|---|
| `APP_URL` | Внешний URL сайта без слеша в конце (например, `http://192.168.5.110:3000` или `https://hq.myclan.gg`) |
| `POSTGRES_PASSWORD` и `DATABASE_URL` | Пароль БД и строка подключения `postgresql://robrun:<pass>@postgres:5432/robrun` |
| `SESSION_SECRET` | Случайная строка `32+` символов для шифрования сессий |
| `INTERNAL_BRIDGE_SECRET` | Случайный секрет `32+` символов для моста `web ↔ bot` |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | Данные из раздела OAuth2 приложения Discord |
| `DISCORD_BOT_TOKEN` | Токен бота из раздела Bot |
| `DISCORD_GUILD_ID` | ID вашего кланового Discord-сервера (включите режим разработчика в Discord → ПКМ по серверу → Копировать ID) |

*(Переменные `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY` опциональны — при их заполнении бот автоматически отслеживает начало и завершение эфиров Twitch/YouTube; без них доступна ручная команда `/stream`.)*

### 3. Подготовьте иконки (опционально, но рекомендуется)
Игровые `.webp`-спрайты исключены из Git и монтируются read-only томом в `docker-compose.yml` (`./apps/web/public/icons:/app/apps/web/public/icons:ro`). Если запускаете проект локально на машине с Node.js и установленным Steam-клиентом ROB RUN:
```bash
pnpm install
pnpm data:icons   # Извлечёт 4K-спрайты из ROB RUN_Data (или доберёт с robrunwiki.com)
```
> При отсутствии файлов в `apps/web/public/icons/` сайт остаётся полностью рабочим: компонент `GameIcon` автоматически отображает аккуратные векторные SVG-заглушки.

### 4. Запустите стек и выполните `/setup`
```bash
docker compose up -d --build
```
После старта контейнеров:
- Проверьте здоровье: `curl http://localhost:3000/api/health` → `{"ok":true,"db":"connected"}`.
- Войдите на сайт под аккаунтом владельца Discord-сервера (`Leader`) — откроется мастер **`/setup`**, либо выполните **`/setup`** прямо в Discord для автоматического создания ролей и каналов.

---

## 🔄 Обновление игровых данных и иконок

Игровые справочники в `data/` и ассеты полностью отделены от пользовательской БД PostgreSQL — при обновлении **ROB RUN** прогресс клана не теряется:

```bash
pnpm data:sync      # Сбор актуальных данных (MetaForge, ROB RUN Wiki, raw/*.csv) + генерация иконок
pnpm data:icons     # Только перегенерация WebP-спрайтов (добавьте -- --force для перезаписи)
pnpm data:tiles     # Перенарезка спутниковых тайлов карт Лути-Бей и Поселений
pnpm data:validate  # Проверка всех JSON-справочников по Zod-схемам
```

> Скрипт `sync-icons.ts` при наличии установленной игры (`ROBRUN_GAME_DIR` или `D:\SteamLibrary\steamapps\common\Rob Run`) и Python (`UnityPy`) извлекает оригинальные 4K-спрайты (`shipments/`, `weapons/`, `items/`, `buildings/`, `ui/`) в lossless WebP, а при отсутствии клиента автоматически подтягивает доступные иконки с `robrunwiki.com`.

---

## 🛠️ Локальная разработка и проверки

Требуется **Node.js >= 22** и **pnpm 12+**:

```bash
pnpm install        # Установка зависимостей монорепо
pnpm dev            # Параллельный запуск web + bot в dev-режиме
pnpm test           # Юнит-тесты (@robrun/shared + @robrun/db)
pnpm typecheck      # Проверка TypeScript во всех 4 пакетах
pnpm build          # Production-сборка shared, db, bot и web
```

---

## 📜 Атрибуция и лицензия

Некоммерческий open-source проект сообщества под лицензией **MIT**.
- Оригинальные игровые ассеты, спрайты и мир **ROB RUN**: **Kefir**.
- Данные предметов, карт и поставок: **[MetaForge](https://metaforge.app/rob-run)** и **[ROB RUN Wiki](https://robrunwiki.com/)** (с верификацией ключевых механик по клиенту игры).

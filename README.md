<div align="center">

# RobRun Clan Kit

**Закрытый self-hosted веб-штаб и круглосуточный Discord-бот для кланов игры ROB RUN (Kefir)**

[![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs)](apps/web)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.base.json)
[![Discord.js](https://img.shields.io/badge/Discord.js-14-5865F2?style=flat-square&logo=discord&logoColor=white)](apps/bot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](packages/db)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](docker-compose.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](package.json)

[Скриншоты](#-скриншоты) · [Возможности](#-возможности) · [Архитектура](#-архитектура) · [Быстрый запуск на VPS](#-быстрый-запуск-на-linux-vps-под-ключ) · [Документация](docs/user-guide.md) · [Обновление данных и релизы](#-обновление-игровых-данных-ассетов-и-релизов)

</div>

---

**RobRun Clan Kit** — это автономный тактический штаб для клана в **ROB RUN**, который разворачивается «под ключ» на чистом Linux VPS одной командой (`setup.sh`) с готовыми Docker-образами (GHCR), паком 4K-иконок/карт из GitHub Releases и опциональным авто-HTTPS (Caddy).  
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
| [`scripts`](scripts) | Скрипты синхронизации данных (`sync-data.ts`), 4K-иконок (`sync-icons.ts`), нарезки карт (`tile-maps.ts`), упаковки ассетов (`pack-assets.ts`) и валидации (`validate-data.ts`) |
| [`setup.sh`](setup.sh) / [`Caddyfile`](Caddyfile) | Интерактивный установщик/апдейтер «под ключ» для Linux VPS и конфиг авто-HTTPS (Caddy) |
| [`.github/workflows`](.github/workflows/release-images.yml) | CI-проверки, сборка и публикация Docker-образов в GHCR + релизы тегов `v*` |
| [`docs`](docs) | [Руководство пользователя](docs/user-guide.md), чеклист, девлог и трекер багов |

---

## 🚀 Быстрый запуск на Linux VPS (под ключ)

### Шаг 1. Подготовьте приложение в Discord Developer Portal
1. Перейдите в [Discord Developer Portal](https://discord.com/developers/applications) и нажмите **New Application**.
2. В разделе **OAuth2 → Redirects** добавьте callback-URL вашего штаба:
   - С доменом (рекомендуется для VPS): `https://hq.your-domain.com/api/auth/callback`
   - По IP без домена: `http://<PUBLIC_IP>:3000/api/auth/callback`
   - Локально: `http://localhost:3000/api/auth/callback`
3. В разделе **Bot → Privileged Gateway Intents** обязательно включите **`SERVER MEMBERS INTENT`** (нужен для мгновенного авто-кика при снятии роли или кике с сервера).
4. Скопируйте `Application ID` (`DISCORD_CLIENT_ID`), `Client Secret` (`DISCORD_CLIENT_SECRET`), токен бота (`DISCORD_BOT_TOKEN`) и ID вашего Discord-сервера (`DISCORD_GUILD_ID`).

---

### Вариант A. Установка в 1 команду (`setup.sh` — рекомендуется)

На чистом **Linux VPS** (Ubuntu / Debian, от `root` или пользователя с `sudo`) выполните:

```bash
curl -fsSL https://raw.githubusercontent.com/kobaltgit/robrun-clan-kit/main/setup.sh | bash
```

Интерактивный мастер **`setup.sh`** сделает всё автоматически:
1. Проверит и при необходимости установит Docker, Docker Compose v2, `git`, `curl`, `openssl`.
2. Предложит выбрать действие:
   - **`[1]` Первичная установка под ключ** (клонирование в `/opt/robrun`, подготовка ассетов и `.env`, запуск контейнеров);
   - **`[2]` Обновление проекта** (`git pull`, обновление образов и опционально ассетов — **без потери `.env` и БД клана**);
   - **`[3]` Обновление только пака иконок и карт** + автоматический `docker compose restart web`;
   - **`[4]` Статус и диагностика** (`docker compose ps`, `/api/health`, логи `web` и `bot`).
3. Скачает единый архив **`robrun-assets-pack.tar.gz`** (`icons` + `maps` + `tiles`) из последнего GitHub Release и проверит контрольную сумму `SHA-256` **до старта контейнеров** *(на VPS не нужны ни Steam, ни игра, ни Node.js)*.
4. Настроит доступ:
   - **Домен + авто-HTTPS (Caddy):** поднимет контейнер `caddy:2-alpine` (профиль `caddy`), сам выпустит бесплатный SSL-сертификат Let's Encrypt и направит трафик (включая SSE без буферизации) по `https://ваш-домен`.
   - **По IP без домена:** откроет `http://<VPS_IP>:3000`.
5. Сам сгенерирует криптографические секреты (`POSTGRES_PASSWORD`, `SESSION_SECRET`, `INTERNAL_BRIDGE_SECRET`), соберёт `.env`, запустит стек через **готовые образы GHCR** (`~20–30` сек, работает даже на VPS с 1 ГБ RAM) или локально через `--build`.
6. Проверит `/api/health` и выведет **готовую ссылку-приглашение бота** на ваш Discord-сервер со всеми правами (`Manage Roles`, `Manage Channels`, `Kick Members`, `Ban Members`, `Connect`, `Move Members` и т.д.).

> После приглашения бота откройте сайт (или выполните **`/setup`** в Discord), чтобы автоматически создать клановые роли и каналы и получить ранг `Leader`.

---

### Вариант B. Ручное развёртывание через Docker Compose

Если вы настраиваете сервер вручную:

1. **Скачайте и настройте конфиг:**
```bash
git clone https://github.com/kobaltgit/robrun-clan-kit.git && cd robrun-clan-kit
cp .env.example .env
```
Заполните в `.env`:

| Переменная | Описание |
|---|---|
| `APP_URL` | Публичный URL без слеша в конце (`https://hq.myclan.gg` или `http://<IP>:3000`) |
| `POSTGRES_PASSWORD` и `DATABASE_URL` | Надёжный пароль БД и строка `postgresql://robrun:<pass>@postgres:5432/robrun` |
| `SESSION_SECRET` / `INTERNAL_BRIDGE_SECRET` | Случайные строки `32+` символов (`openssl rand -hex 32`) |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` / `DISCORD_BOT_TOKEN` / `DISCORD_GUILD_ID` | Ключи из Discord Developer Portal и ID сервера |
| `COMPOSE_PROFILES` / `CADDY_SITE_ADDRESS` / `WEB_BIND_IP` | По умолчанию `WEB_BIND_IP=127.0.0.1`. *(Для домена и авто-HTTPS)*: `COMPOSE_PROFILES=caddy`, `CADDY_SITE_ADDRESS=hq.myclan.gg` *(для доступа по IP без Caddy задайте `WEB_BIND_IP=0.0.0.0`)* |

*(Переменные `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY` опциональны — при их заполнении бот автоматически отслеживает начало и завершение эфиров Twitch/YouTube; без них доступна ручная команда `/stream`.)*

2. **Подготовьте ассеты (`icons/`, `maps/`, `tiles/`):**  
Скачайте `robrun-assets-pack.tar.gz` из [GitHub Releases](https://github.com/kobaltgit/robrun-clan-kit/releases/latest) и распакуйте в корень репозитория (`tar -xzf robrun-assets-pack.tar.gz`), либо соберите на машине с игрой (`pnpm data:icons && pnpm data:tiles`).
> При отсутствии файлов в `apps/web/public/icons/` компонент `GameIcon` подставит векторные SVG-заглушки, но для 5 интерактивных карт обязательно нужны `maps/` и `tiles/`.

3. **Запустите стек:**
```bash
# Быстрый старт из готовых образов GHCR:
docker compose pull web bot && docker compose up -d

# Либо локальная сборка из исходников (для форков / разработки):
docker compose up -d --build

# Локальная разработка без ручной настройки паролей БД и секретов (НЕ для продакшена):
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```
Проверьте здоровье: `curl http://localhost:3000/api/health` → `{"ok":true,"db":"connected"}`.

---

## 🔄 Обновление игровых данных, ассетов и релизов

Игровые справочники в `data/` и ассеты полностью отделены от пользовательской БД PostgreSQL — при обновлении **ROB RUN** прогресс клана не теряется:

```bash
pnpm data:sync      # Сбор актуальных данных (MetaForge, ROB RUN Wiki, raw/*.csv) + генерация иконок
pnpm data:icons     # Только перегенерация WebP-спрайтов (добавьте -- --force для перезаписи)
pnpm data:tiles     # Перенарезка спутниковых тайлов карт Лути-Бей и Поселений
pnpm data:validate  # Проверка всех JSON-справочников по Zod-схемам
pnpm data:pack      # Упаковка public/{icons,maps,tiles} в dist-release/robrun-assets-pack.tar.gz + .sha256
```

- **Автосборка GHCR (`.github/workflows/release-images.yml`):** при `push` в `main` или тега `v*` GitHub Actions прогоняет проверки и публикует образы `ghcr.io/kobaltgit/robrun-clan-kit-web` и `ghcr.io/kobaltgit/robrun-clan-kit-bot`, а для тегов `v*` создаёт GitHub Release *(не забудьте после первой публикации переключить видимость обоих пакетов GHCR в `Public` в настройках GitHub)*.
- **Загрузка Asset Pack в релиз:** на локальной машине с извлечёнными иконками/картами выполните `pnpm data:pack -- --upload v0.2.0` (требуется `gh` CLI) или загрузите файлы из `dist-release/` в релиз на GitHub вручную.
- При обновлении только ассетов на работающем VPS не забудьте выполнить `docker compose restart web` (пункт `[3]` в `setup.sh` делает это сам), чтобы Next.js переиндексировал новые файлы в `public/`.

> Скрипт `sync-icons.ts` при наличии установленной игры (`ROBRUN_GAME_DIR` или `D:\SteamLibrary\steamapps\common\Rob Run`) и Python (`UnityPy`) извлекает оригинальные 4K-спрайты (`shipments/`, `weapons/`, `items/`, `buildings/`, `ui/`) в lossless WebP, а при отсутствии клиента автоматически подтягивает доступные иконки с `robrunwiki.com`.

---

## 🛠️ Локальная разработка и проверки

Требуется **Node.js >= 22** и **pnpm 12+**:

```bash
pnpm install        # Установка зависимостей монорепо
pnpm dev            # Параллельный запуск web + bot в dev-режиме
pnpm test           # Юнит-тесты (@robrun/shared, @robrun/db, @robrun/web, @robrun/bot)
pnpm typecheck      # Проверка TypeScript во всех 4 пакетах
pnpm build          # Production-сборка shared, db, bot и web
```

---

## 📜 Атрибуция и лицензия

Некоммерческий open-source проект сообщества под лицензией **MIT**.
- Оригинальные игровые ассеты, спрайты и мир **ROB RUN**: **Kefir**.
- Данные предметов, карт и поставок: **[MetaForge](https://metaforge.app/rob-run)** и **[ROB RUN Wiki](https://robrunwiki.com/)** (с верификацией ключевых механик по клиенту игры).

#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# RobRun Clan Kit — Turnkey Linux VPS Installer & Updater
# One-liner:
#   curl -fsSL https://raw.githubusercontent.com/kobaltgit/robrun-clan-kit/main/setup.sh | bash
# ==============================================================================

DEFAULT_REPO="${ROBRUN_REPO:-kobaltgit/robrun-clan-kit}"
ASSETS_ARCHIVE="robrun-assets-pack.tar.gz"
ASSETS_SHA="robrun-assets-pack.tar.gz.sha256"
BOT_PERMISSIONS_INT="288582678"

LANG_UI="ru"
REPO_SLUG="$DEFAULT_REPO"
TARGET_DIR=""

if [ -t 1 ]; then
  C_RESET="\033[0m"
  C_BOLD="\033[1m"
  C_GREEN="\033[32m"
  C_YELLOW="\033[33m"
  C_RED="\033[31m"
  C_CYAN="\033[36m"
else
  C_RESET=""
  C_BOLD=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
  C_CYAN=""
fi

msg() {
  local ru="$1"
  local en="$2"
  if [ "$LANG_UI" = "en" ]; then
    printf "%b\n" "$en"
  else
    printf "%b\n" "$ru"
  fi
}

info()  { printf "%b[*]%b %s\n" "$C_CYAN" "$C_RESET" "$1"; }
ok()    { printf "%b[OK]%b %s\n" "$C_GREEN" "$C_RESET" "$1"; }
warn()  { printf "%b[!]%b %s\n" "$C_YELLOW" "$C_RESET" "$1"; }
err()   { printf "%b[ERR]%b %s\n" "$C_RED" "$C_RESET" "$1" >&2; }

ensure_tty() {
  if [ ! -r /dev/tty ]; then
    err "Interactive terminal (/dev/tty) is required to run this setup script."
    exit 1
  fi
}

prompt_read() {
  local __var="$1"
  local label="$2"
  local default_val="${3:-}"
  local input=""
  if [ -n "$default_val" ]; then
    printf "%b%s%b [%s]: " "$C_BOLD" "$label" "$C_RESET" "$default_val" >/dev/tty
  else
    printf "%b%s%b: " "$C_BOLD" "$label" "$C_RESET" >/dev/tty
  fi
  IFS= read -r input </dev/tty || true
  if [ -z "$input" ] && [ -n "$default_val" ]; then
    input="$default_val"
  fi
  printf -v "$__var" '%s' "$input"
}

prompt_secret() {
  local __var="$1"
  local label="$2"
  local existing_val="${3:-}"
  local input=""
  if [ -n "$existing_val" ]; then
    printf "%b%s%b [Enter = keep current]: " "$C_BOLD" "$label" "$C_RESET" >/dev/tty
  else
    printf "%b%s%b: " "$C_BOLD" "$label" "$C_RESET" >/dev/tty
  fi
  IFS= read -rs input </dev/tty || true
  printf "\n" >/dev/tty
  if [ -z "$input" ] && [ -n "$existing_val" ]; then
    input="$existing_val"
  fi
  printf -v "$__var" '%s' "$input"
}

run_priv() {
  if [ "${EUID:-$(id -u)}" -eq 0 ]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    err "$(msg "Требуются права root или sudo для: $*" "Root privileges or sudo required for: $*")"
    exit 1
  fi
}

parse_env_val() {
  local file="$1"
  local key="$2"
  if [ ! -f "$file" ]; then
    return 0
  fi
  local line
  line="$(grep -E "^${key}=" "$file" | tail -n 1 || true)"
  if [ -n "$line" ]; then
    local val="${line#*=}"
    val="${val#\"}"
    val="${val%\"}"
    val="${val#\'}"
    val="${val%\'}"
    printf "%s" "$val"
  fi
}

extract_github_slug() {
  local url="$1"
  # Supports https://github.com/owner/repo.git and git@github.com:owner/repo.git
  url="${url%.git}"
  url="${url#*github.com/}"
  url="${url#*github.com:}"
  if printf "%s" "$url" | grep -Eq '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'; then
    printf "%s" "$url"
  fi
}

install_system_deps() {
  local missing=()
  for cmd in curl tar git openssl grep awk; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
      missing+=("$cmd")
    fi
  done

  if [ "${#missing[@]}" -gt 0 ]; then
    info "$(msg "Установка базовых утилит: ${missing[*]}..." "Installing base utilities: ${missing[*]}...")"
    if command -v apt-get >/dev/null 2>&1; then
      run_priv apt-get update -qq
      run_priv apt-get install -y -qq "${missing[@]}" ca-certificates
    elif command -v dnf >/dev/null 2>&1; then
      run_priv dnf install -y "${missing[@]}" ca-certificates
    elif command -v apk >/dev/null 2>&1; then
      run_priv apk add --no-cache "${missing[@]}" ca-certificates bash
    else
      err "$(msg "Установите вручную: ${missing[*]}" "Please install manually: ${missing[*]}")"
      exit 1
    fi
  fi

  if ! command -v docker >/dev/null 2>&1; then
    warn "$(msg "Docker не установлен." "Docker is not installed.")"
    local install_docker=""
    prompt_read install_docker "$(msg "Установить Docker автоматически через get.docker.com? (y/n)" "Install Docker automatically via get.docker.com? (y/n)")" "y"
    if [ "$install_docker" = "y" ] || [ "$install_docker" = "Y" ]; then
      curl -fsSL https://get.docker.com | run_priv sh
      if command -v systemctl >/dev/null 2>&1; then
        run_priv systemctl enable --now docker || true
      fi
    else
      err "$(msg "Без Docker установка невозможна." "Docker is required.")"
      exit 1
    fi
  fi

  if ! docker compose version >/dev/null 2>&1; then
    warn "$(msg "Плагин 'docker compose' v2 не найден. Попытка установки docker-compose-plugin..." "'docker compose' v2 plugin missing. Attempting install...")"
    if command -v apt-get >/dev/null 2>&1; then
      run_priv apt-get update -qq
      run_priv apt-get install -y -qq docker-compose-plugin
    else
      err "$(msg "Установите Docker Compose v2 и повторите запуск." "Install Docker Compose v2 and re-run.")"
      exit 1
    fi
  fi

  ok "Docker & Docker Compose v2 ready."
}

detect_target_dir() {
  if [ -f "./docker-compose.yml" ] && [ -d "./apps/web" ]; then
    TARGET_DIR="$PWD"
  else
    prompt_read TARGET_DIR "$(msg "Каталог установки на сервере" "Target install directory")" "/opt/robrun"
  fi
}

resolve_repo_slug() {
  if [ -d "${TARGET_DIR}/.git" ]; then
    local origin_url
    origin_url="$(git -C "$TARGET_DIR" remote get-url origin 2>/dev/null || true)"
    local detected
    detected="$(extract_github_slug "$origin_url" || true)"
    if [ -n "$detected" ]; then
      REPO_SLUG="$detected"
    fi
  fi
}

sync_repo_code() {
  local mode="$1" # install | update
  if [ -d "${TARGET_DIR}/.git" ]; then
    resolve_repo_slug
    if [ "$mode" = "update" ]; then
      info "$(msg "Обновление репозитория в ${TARGET_DIR}..." "Updating repository in ${TARGET_DIR}...")"
      if ! git -C "$TARGET_DIR" pull --ff-only origin main; then
        warn "$(msg "Не удалось выполнить fast-forward git pull (возможно есть локальные правки). Продолжаем с текущими файлами." "Fast-forward git pull failed (local edits may exist). Continuing with current files.")"
      fi
    fi
  else
    info "$(msg "Клонирование https://github.com/${REPO_SLUG}.git в ${TARGET_DIR}..." "Cloning https://github.com/${REPO_SLUG}.git into ${TARGET_DIR}...")"
    run_priv mkdir -p "$TARGET_DIR"
    if [ "${EUID:-$(id -u)}" -ne 0 ]; then
      run_priv chown -R "$(id -u):$(id -g)" "$TARGET_DIR"
    fi
    git clone --depth 1 "https://github.com/${REPO_SLUG}.git" "$TARGET_DIR"
  fi
}

download_and_extract_assets() {
  local tag_or_url="${ROBRUN_ASSETS_URL:-}"
  local base_url="https://github.com/${REPO_SLUG}/releases/latest/download"

  if [ -n "$tag_or_url" ]; then
    base_url="${tag_or_url%/}"
  fi

  local archive_url="${base_url}/${ASSETS_ARCHIVE}"
  local sha_url="${base_url}/${ASSETS_SHA}"
  if [ -n "$tag_or_url" ] && printf "%s" "$tag_or_url" | grep -q '\.tar\.gz$'; then
    archive_url="$tag_or_url"
    sha_url="${tag_or_url}.sha256"
  fi

  mkdir -p "${TARGET_DIR}/apps/web/public/icons" \
           "${TARGET_DIR}/apps/web/public/maps" \
           "${TARGET_DIR}/apps/web/public/tiles"

  local tmp_dir
  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "$tmp_dir"' RETURN

  info "$(msg "Скачивание пака иконок и карт: ${archive_url}..." "Downloading icons & maps asset pack: ${archive_url}...")"
  if ! curl -fL --retry 3 --connect-timeout 10 -o "${tmp_dir}/${ASSETS_ARCHIVE}" "$archive_url"; then
    warn "$(msg "Не удалось скачать ${ASSETS_ARCHIVE} из ${archive_url}." "Could not download ${ASSETS_ARCHIVE} from ${archive_url}.")"
    warn "$(msg "Если релиз на GitHub ещё не опубликован, сайт всё равно запустится с SVG-заглушками, но без подложек карт. Позже вы сможете загрузить ассеты пунктом [3] меню." "If the GitHub Release asset pack isn't published yet, the site will still run with SVG fallbacks, and you can install the asset pack later via menu option [3].")"
    return 1
  fi

  if curl -fsSL --retry 2 --connect-timeout 10 -o "${tmp_dir}/${ASSETS_SHA}" "$sha_url" 2>/dev/null; then
    info "$(msg "Проверка контрольной суммы SHA-256..." "Verifying SHA-256 checksum...")"
    (cd "$tmp_dir" && sha256sum -c "$ASSETS_SHA")
  else
    warn "$(msg "Файл .sha256 не найден рядом с архивом — пропуск сверки хэша." ".sha256 file not found alongside archive — skipping checksum verification.")"
  fi

  info "$(msg "Распаковка ассетов в ${TARGET_DIR}/apps/web/public/..." "Extracting assets into ${TARGET_DIR}/apps/web/public/...")"
  tar -xzf "${tmp_dir}/${ASSETS_ARCHIVE}" -C "$TARGET_DIR"
  chmod -R a+rX "${TARGET_DIR}/apps/web/public"
  ok "$(msg "Иконки и карты готовы." "Icons and maps are ready.")"
  return 0
}

detect_public_ipv4() {
  local ip=""
  ip="$(curl -fsS --max-time 4 https://api.ipify.org 2>/dev/null || true)"
  if [ -z "$ip" ]; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  fi
  printf "%s" "${ip:-127.0.0.1}"
}

configure_env_file() {
  local env_file="${TARGET_DIR}/.env"
  local is_update="${1:-no}"

  if [ "$is_update" = "yes" ] && [ -f "$env_file" ]; then
    local edit_env=""
    prompt_read edit_env "$(msg "Файл .env уже существует. Изменить настройки? (y/n)" ".env already exists. Reconfigure settings? (y/n)")" "n"
    if [ "$edit_env" != "y" ] && [ "$edit_env" != "Y" ]; then
      ok "$(msg "Сохраняем текущий .env без изменений." "Keeping existing .env untouched.")"
      return 0
    fi
  fi

  local cur_app_url cur_port cur_bind cur_pg_user cur_pg_pass cur_pg_db cur_sess cur_bridge
  local cur_cid cur_csec cur_bot cur_gid cur_tw_id cur_tw_sec cur_yt cur_domain cur_profiles
  cur_app_url="$(parse_env_val "$env_file" "APP_URL")"
  cur_port="$(parse_env_val "$env_file" "WEB_PORT")"
  cur_bind="$(parse_env_val "$env_file" "WEB_BIND_IP")"
  cur_pg_user="$(parse_env_val "$env_file" "POSTGRES_USER")"
  cur_pg_pass="$(parse_env_val "$env_file" "POSTGRES_PASSWORD")"
  cur_pg_db="$(parse_env_val "$env_file" "POSTGRES_DB")"
  cur_sess="$(parse_env_val "$env_file" "SESSION_SECRET")"
  cur_bridge="$(parse_env_val "$env_file" "INTERNAL_BRIDGE_SECRET")"
  cur_cid="$(parse_env_val "$env_file" "DISCORD_CLIENT_ID")"
  cur_csec="$(parse_env_val "$env_file" "DISCORD_CLIENT_SECRET")"
  cur_bot="$(parse_env_val "$env_file" "DISCORD_BOT_TOKEN")"
  cur_gid="$(parse_env_val "$env_file" "DISCORD_GUILD_ID")"
  cur_tw_id="$(parse_env_val "$env_file" "TWITCH_CLIENT_ID")"
  cur_tw_sec="$(parse_env_val "$env_file" "TWITCH_CLIENT_SECRET")"
  cur_yt="$(parse_env_val "$env_file" "YOUTUBE_API_KEY")"
  cur_domain="$(parse_env_val "$env_file" "CADDY_SITE_ADDRESS")"
  cur_profiles="$(parse_env_val "$env_file" "COMPOSE_PROFILES")"

  local pg_user="${cur_pg_user:-robrun}"
  local pg_db="${cur_pg_db:-robrun}"
  local pg_pass="$cur_pg_pass"
  if [ -z "$pg_pass" ] || printf "%s" "$pg_pass" | grep -q "change_me"; then
    pg_pass="$(openssl rand -hex 20)"
  fi
  local session_secret="$cur_sess"
  if [ -z "$session_secret" ] || printf "%s" "$session_secret" | grep -q "change_me"; then
    session_secret="$(openssl rand -hex 32)"
  fi
  local bridge_secret="$cur_bridge"
  if [ -z "$bridge_secret" ] || printf "%s" "$bridge_secret" | grep -q "change_me"; then
    bridge_secret="$(openssl rand -hex 32)"
  fi
  local db_url="postgresql://${pg_user}:${pg_pass}@postgres:5432/${pg_db}"

  printf "\n"
  msg "${C_BOLD}=== Настройка доступа к сайту ===${C_RESET}" "${C_BOLD}=== Web Access Mode ===${C_RESET}"
  msg "1) Домен + автоматический HTTPS (Caddy + Let's Encrypt, порты 80/443)" "1) Domain + automatic HTTPS (Caddy + Let's Encrypt, ports 80/443)"
  msg "2) По IP-адресу без домена (http://IP:3000)" "2) Direct IP without domain (http://IP:3000)"

  local default_access="2"
  if [ "$cur_profiles" = "caddy" ]; then
    default_access="1"
  fi
  local access_mode=""
  prompt_read access_mode "$(msg "Выберите режим [1/2]" "Choose mode [1/2]")" "$default_access"

  local app_url="" web_port="${cur_port:-3000}" web_bind="0.0.0.0" profiles="" caddy_addr=":80"
  local pub_ip
  pub_ip="$(detect_public_ipv4)"

  if [ "$access_mode" = "1" ]; then
    local domain=""
    local def_dom="$cur_domain"
    [ "$def_dom" = ":80" ] && def_dom=""
    prompt_read domain "$(msg "Введите доменное имя (например hq.myclan.gg)" "Enter domain name (e.g. hq.myclan.gg)")" "$def_dom"
    domain="${domain#https://}"
    domain="${domain#http://}"
    domain="${domain%%/*}"
    if [ -z "$domain" ]; then
      err "$(msg "Домен не может быть пустым." "Domain cannot be empty.")"
      exit 1
    fi
    local resolved_ips
    resolved_ips="$(getent ahostsv4 "$domain" 2>/dev/null | awk '{print $1}' | sort -u || true)"
    if [ -z "$resolved_ips" ] || ! printf "%s" "$resolved_ips" | grep -qx "$pub_ip"; then
      warn "$(msg "DNS A-запись для ${domain} (${resolved_ips:-нет}) пока не указывает на публичный IP сервера (${pub_ip}). Let's Encrypt выдаст сертификат только после направления A-записи." "DNS A record for ${domain} (${resolved_ips:-none}) does not currently match VPS IP (${pub_ip}). Let's Encrypt requires the A record to point here.")"
    fi
    app_url="https://${domain}"
    caddy_addr="$domain"
    profiles="caddy"
    web_bind="127.0.0.1"
    web_port="3000"
  else
    prompt_read web_port "$(msg "Внешний порт веб-штаба" "External HTTP port")" "${cur_port:-3000}"
    local def_url="http://${pub_ip}:${web_port}"
    if [ "$web_port" = "80" ]; then
      def_url="http://${pub_ip}"
    fi
    if [ -n "$cur_app_url" ] && [ "$cur_profiles" != "caddy" ]; then
      def_url="$cur_app_url"
    fi
    prompt_read app_url "$(msg "Публичный APP_URL (без слеша / в конце)" "Public APP_URL (no trailing slash)")" "$def_url"
    app_url="${app_url%/}"
    web_bind="0.0.0.0"
    profiles=""
    caddy_addr=":80"
  fi

  printf "\n"
  msg "${C_BOLD}=== Настройка Discord-приложения ===${C_RESET}" "${C_BOLD}=== Discord Application Credentials ===${C_RESET}"
  msg "1. В Discord Developer Portal -> OAuth2 -> Redirects добавьте точный URL:" "1. In Discord Developer Portal -> OAuth2 -> Redirects add this exact URI:"
  printf "   %b%s/api/auth/callback%b\n" "$C_GREEN" "$app_url" "$C_RESET"
  msg "2. В разделе Bot -> Privileged Gateway Intents обязательно включите: SERVER MEMBERS INTENT" "2. Under Bot -> Privileged Gateway Intents enable: SERVER MEMBERS INTENT"
  printf "\n"

  local discord_cid="" discord_csec="" discord_bot="" discord_gid=""
  prompt_read discord_cid "DISCORD_CLIENT_ID" "$cur_cid"
  prompt_secret discord_csec "DISCORD_CLIENT_SECRET" "$cur_csec"
  prompt_secret discord_bot "DISCORD_BOT_TOKEN" "$cur_bot"
  prompt_read discord_gid "DISCORD_GUILD_ID" "$cur_gid"

  printf "\n"
  msg "${C_CYAN}Опционально: авто-опрос стримов Twitch/YouTube (Enter чтобы пропустить)${C_RESET}" \
      "${C_CYAN}Optional: Twitch/YouTube live stream polling (press Enter to skip)${C_RESET}"
  local tw_id="" tw_sec="" yt_key=""
  prompt_read tw_id "TWITCH_CLIENT_ID" "$cur_tw_id"
  if [ -n "$tw_id" ]; then
    prompt_secret tw_sec "TWITCH_CLIENT_SECRET" "$cur_tw_sec"
  fi
  prompt_read yt_key "YOUTUBE_API_KEY" "$cur_yt"

  local ghcr_repo
  ghcr_repo="$(printf "%s" "$REPO_SLUG" | tr '[:upper:]' '[:lower:]')"
  local img_tag="${ROBRUN_IMAGE_TAG:-latest}"

  cat > "$env_file" <<EOF
# Generated by RobRun Clan Kit setup.sh
APP_URL=${app_url}
WEB_PORT=${web_port}
WEB_BIND_IP=${web_bind}

ROBRUN_GHCR_REPO=${ghcr_repo}
ROBRUN_IMAGE_TAG=${img_tag}

COMPOSE_PROFILES=${profiles}
CADDY_SITE_ADDRESS=${caddy_addr}

POSTGRES_USER=${pg_user}
POSTGRES_PASSWORD=${pg_pass}
POSTGRES_DB=${pg_db}
DATABASE_URL=${db_url}

SESSION_SECRET=${session_secret}
INTERNAL_BRIDGE_SECRET=${bridge_secret}

DISCORD_CLIENT_ID=${discord_cid}
DISCORD_CLIENT_SECRET=${discord_csec}
DISCORD_BOT_TOKEN=${discord_bot}
DISCORD_GUILD_ID=${discord_gid}

TWITCH_CLIENT_ID=${tw_id}
TWITCH_CLIENT_SECRET=${tw_sec}
YOUTUBE_API_KEY=${yt_key}
EOF
  chmod 600 "$env_file"
  ok "$(msg "Конфигурация сохранена в ${env_file}." "Configuration saved to ${env_file}.")"
}

start_stack() {
  cd "$TARGET_DIR"
  local build_choice=""
  printf "\n"
  msg "${C_BOLD}=== Способ запуска Docker-контейнеров ===${C_RESET}" "${C_BOLD}=== Container Startup Method ===${C_RESET}"
  msg "1) Скачать готовые образы из GHCR (рекомендуется для VPS, ~20–30 сек)" "1) Pull prebuilt images from GHCR (recommended for VPS, ~20-30s)"
  msg "2) Собрать образы локально из исходников (--build, нужно >= 1.5 ГБ RAM/swap)" "2) Build images locally from source (--build, needs >= 1.5 GB RAM/swap)"
  prompt_read build_choice "$(msg "Выберите вариант [1/2]" "Select option [1/2]")" "1"

  if [ "$build_choice" = "1" ]; then
    info "$(msg "Загрузка образов GHCR..." "Pulling prebuilt images from GHCR...")"
    if docker compose pull web bot && docker compose up -d --remove-orphans; then
      ok "$(msg "Контейнеры запущены из GHCR." "Containers started from GHCR.")"
      return 0
    fi
    warn "$(msg "Не удалось скачать образы из GHCR (возможно пакеты ещё приватные или не собраны). Переключаемся на локальную сборку..." "Could not pull from GHCR (packages may be private or not yet published). Falling back to local build...")"
  fi

  local total_mem_mb
  total_mem_mb="$(free -m 2>/dev/null | awk '/Mem:/ {m=$2} /Swap:/ {s=$2} END {print m+s+0}')"
  if [ "${total_mem_mb:-0}" -gt 0 ] && [ "$total_mem_mb" -lt 1500 ]; then
    warn "$(msg "Обнаружено мало памяти (${total_mem_mb} МБ RAM+Swap) — сборка Next.js может упасть по OOM. Рекомендуется добавить swap 2 ГБ." "Low memory detected (${total_mem_mb} MB RAM+Swap) — Next.js build may OOM. Consider adding 2 GB swap.")"
  fi

  info "$(msg "Сборка и запуск контейнеров (docker compose up -d --build)..." "Building and starting containers (docker compose up -d --build)...")"
  docker compose up -d --build --remove-orphans
}

wait_and_verify() {
  cd "$TARGET_DIR"
  local port
  port="$(parse_env_val "${TARGET_DIR}/.env" "WEB_PORT")"
  port="${port:-3000}"
  local app_url
  app_url="$(parse_env_val "${TARGET_DIR}/.env" "APP_URL")"
  local cid
  cid="$(parse_env_val "${TARGET_DIR}/.env" "DISCORD_CLIENT_ID")"

  info "$(msg "Ожидание старта PostgreSQL, миграций и Web HQ..." "Waiting for PostgreSQL, migrations, and Web HQ...")"
  local i=0
  local healthy="no"
  while [ "$i" -lt 45 ]; do
    if curl -fsS "http://127.0.0.1:${port}/api/health" 2>/dev/null | grep -q '"ok":true'; then
      healthy="yes"
      break
    fi
    sleep 2
    i=$((i + 1))
  done

  if [ "$healthy" = "yes" ]; then
    ok "Web HQ healthcheck -> http://127.0.0.1:${port}/api/health (200 OK)"
  else
    warn "$(msg "Web HQ не ответил за 90 сек. Проверьте логи: docker compose logs web" "Web HQ did not respond within 90s. Check logs: docker compose logs web")"
  fi

  docker compose ps
  printf "\n"
  msg "${C_GREEN}${C_BOLD}=== Готово! Следующие шаги ===${C_RESET}" "${C_GREEN}${C_BOLD}=== Deployment Ready! Next Steps ===${C_RESET}"
  msg "1. Откройте веб-штаб: ${C_BOLD}${app_url}${C_RESET}" "1. Open Web HQ: ${C_BOLD}${app_url}${C_RESET}"
  if [ -n "$cid" ]; then
    local invite_url="https://discord.com/oauth2/authorize?client_id=${cid}&permissions=${BOT_PERMISSIONS_INT}&scope=bot%20applications.commands"
    msg "2. Пригласите бота на сервер клана по ссылке:" "2. Invite the bot to your Discord server:"
    printf "   %s\n" "$invite_url"
  fi
  msg "3. Выполните команду ${C_BOLD}/setup${C_RESET} в Discord (или войдите на сайт и пройдите Мастер настройки)." \
      "3. Run ${C_BOLD}/setup${C_RESET} in Discord (or sign in to Web HQ to run the Setup Wizard)."
  msg "4. Напоминание: убедитесь, что порт ${port} (или 80/443 для домена) открыт в фаерволе VPS (ufw / security group)." \
      "4. Reminder: make sure port ${port} (or 80/443 for domain mode) is open in your VPS firewall."
}

run_diagnostics() {
  cd "$TARGET_DIR"
  docker compose ps
  local port
  port="$(parse_env_val "${TARGET_DIR}/.env" "WEB_PORT")"
  port="${port:-3000}"
  printf "\n--- /api/health ---\n"
  curl -sS "http://127.0.0.1:${port}/api/health" || echo "unreachable"
  printf "\n\n--- Recent web logs ---\n"
  docker compose logs --tail=20 web || true
  printf "\n--- Recent bot logs ---\n"
  docker compose logs --tail=20 bot || true
}

main() {
  ensure_tty

  printf "%b========================================%b\n" "$C_CYAN" "$C_RESET"
  printf "%b   RobRun Clan Kit — VPS Setup Wizard   %b\n" "$C_BOLD" "$C_RESET"
  printf "%b========================================%b\n" "$C_CYAN" "$C_RESET"

  local lang_choice=""
  prompt_read lang_choice "Language / Язык (ru/en)" "ru"
  if [ "$lang_choice" = "en" ] || [ "$lang_choice" = "EN" ]; then
    LANG_UI="en"
  else
    LANG_UI="ru"
  fi

  install_system_deps
  detect_target_dir
  resolve_repo_slug

  printf "\n"
  msg "1) Первичная установка под ключ" "1) Fresh turnkey installation"
  msg "2) Обновление проекта (с сохранением .env и БД)" "2) Update project (preserves .env & database)"
  msg "3) Скачать / обновить только пак иконок и карт (+ restart web)" "3) Download / update icons & maps pack (+ restart web)"
  msg "4) Статус и диагностика" "4) Status & diagnostics"

  local action="1"
  if [ -f "${TARGET_DIR}/.env" ]; then
    action="2"
  fi
  prompt_read action "$(msg "Выберите действие [1-4]" "Choose action [1-4]")" "$action"

  case "$action" in
    1)
      sync_repo_code "install"
      download_and_extract_assets || true
      configure_env_file "no"
      start_stack
      wait_and_verify
      ;;
    2)
      sync_repo_code "update"
      local upd_assets=""
      prompt_read upd_assets "$(msg "Обновить пак иконок и карт из GitHub Releases? (y/n)" "Update icons & maps asset pack from GitHub Releases? (y/n)")" "y"
      if [ "$upd_assets" = "y" ] || [ "$upd_assets" = "Y" ]; then
        download_and_extract_assets || true
      fi
      configure_env_file "yes"
      start_stack
      wait_and_verify
      ;;
    3)
      download_and_extract_assets
      cd "$TARGET_DIR"
      if docker compose ps -q web >/dev/null 2>&1; then
        info "$(msg "Перезапуск web-контейнера для переиндексации public/..." "Restarting web container to re-index public/...")"
        docker compose restart web
      fi
      ok "$(msg "Ассеты обновлены." "Assets updated.")"
      ;;
    4)
      run_diagnostics
      ;;
    *)
      err "$(msg "Неизвестный выбор." "Invalid option.")"
      exit 1
      ;;
  esac
}

main "$@"

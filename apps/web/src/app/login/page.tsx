import { Shield } from "lucide-react";
import { GameIcon } from "@/components/ui/GameIcon";

const ERROR_MESSAGES: Record<string, string> = {
  not_in_guild: "Ваш Discord-аккаунт не состоит на сервере этого клана.",
  no_clan_role: "На сервере клана у вас нет назначенной клановой роли.",
  kicked: "Ваш доступ к штабу клана был отозван (исключение из клана). Подайте повторную заявку в Discord, если это ошибка.",
  banned: "Ваш аккаунт перманентно заблокирован лидером клана в веб-штабе и Discord.",
  invalid_state: "Сессия авторизации устарела. Попробуйте войти снова.",
  server_config: "Не настроены переменные DISCORD_* в .env файле сервера.",
  oauth_token: "Не удалось получить токен авторизации Discord. Попробуйте войти снова.",
  discord_user: "Не удалось загрузить профиль пользователя Discord. Попробуйте снова.",
  internal: "Внутренняя ошибка сервера или временная недоступность Discord API. Попробуйте позже.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const errText = error ? ERROR_MESSAGES[error] || "Ошибка входа через Discord." : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-hq-bg px-4">
      <GameIcon
        src="/icons/ui/Bg_Screen_Common.webp"
        alt=""
        fill
        framed={false}
        priority="high"
        fallback={null}
        className="pointer-events-none absolute inset-0"
        imgClassName="h-full w-full object-cover opacity-20 select-none"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-hq-bg/70 via-hq-bg/85 to-hq-bg" />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-hq-border bg-hq-surface/95 p-8 shadow-2xl backdrop-blur">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-hq-amber/40 bg-hq-amber/15 text-hq-amber">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-hq-teal">
              ROB RUN CLAN KIT
            </div>
            <h1 className="text-2xl font-bold text-white">Закрытый штаб клана</h1>
          </div>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-slate-400">
          Доступ к картам, бухгалтерии, сборам на бизвары и ограбления открыт только
          участникам кланового Discord-сервера.
        </p>

        {errText && (
          <div className="mb-5 rounded-lg border border-red-500/40 bg-red-950/60 p-3 text-sm text-red-200">
            {errText}
          </div>
        )}

        <a
          href="/api/auth/login"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-500"
        >
          Войти через Discord / Sign in with Discord
        </a>
      </div>
    </div>
  );
}

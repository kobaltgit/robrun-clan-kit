import {
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";

export const slashCommands = [
  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Auto-create or bind RobRun Clan HQ roles and channels")
    .addStringOption((o) =>
      o.setName("clan_name").setDescription("Clan name").setMaxLength(80).setRequired(false)
    )
    .addStringOption((o) =>
      o
        .setName("lang")
        .setDescription("Default language (ru / en)")
        .addChoices({ name: "Русский", value: "ru" }, { name: "English", value: "en" })
        .setRequired(false)
    )
    .addBooleanOption((o) =>
      o
        .setName("streams")
        .setDescription("Enable optional clan stream announcements")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("raid")
    .setDescription("Trigger an emergency base raid alert in Discord & Web HQ")
    .addStringOption((o) =>
      o
        .setName("location")
        .setDescription("District / Hex / Base name under attack")
        .setMaxLength(200)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("wipe")
    .setDescription("Archive current 7-day season, post Hall of Fame, and start a new wipe")
    .addStringOption((o) =>
      o
        .setName("server_name")
        .setDescription("New game Server / State after wipe (e.g. EU Veterans #12)")
        .setMaxLength(80)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kick a member from Clan HQ everywhere (Web + Discord)")
    .addUserOption((o) =>
      o.setName("member").setDescription("Clan member to kick").setRequired(true)
    )
    .addStringOption((o) =>
      o
        .setName("reason")
        .setDescription("Reason for removal")
        .setMinLength(2)
        .setMaxLength(300)
        .setRequired(true)
    )
    .addBooleanOption((o) =>
      o
        .setName("permanent")
        .setDescription("Also permanently ban from Discord (Leader only)")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("stream")
    .setDescription("Announce or stop your live clan stream (remember Streamer Mode!)")
    .addStringOption((o) =>
      o
        .setName("action")
        .setDescription("start or stop")
        .addChoices({ name: "Start Live", value: "start" }, { name: "Stop Live", value: "stop" })
        .setRequired(true)
    )
    .addStringOption((o) =>
      o.setName("title").setDescription("Stream title").setMaxLength(200).setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("apply")
    .setDescription("Submit a clan membership application to Clan HQ"),
];

export async function registerGuildCommands(
  token: string,
  clientId: string,
  guildId: string
) {
  const rest = new REST().setToken(token);
  await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
    body: slashCommands.map((c) => c.toJSON()),
  });
  console.log(`[bot] Registered ${slashCommands.length} guild slash commands.`);
}

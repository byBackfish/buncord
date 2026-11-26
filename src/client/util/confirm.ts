import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ContextMenuCommandInteraction,
  type EmbedBuilder,
  MessageFlags,
  type Snowflake,
  type User,
} from "discord.js";
import type { BunClient } from "@client/BunClient";
import { randomUUID } from "crypto";

export interface ConfirmOptions {
  content?: string;
  embeds?: EmbedBuilder[];
  confirmLabel?: string;
  cancelLabel?: string;
  /** Use a red confirm button. Defaults to false (blurple). */
  danger?: boolean;
  /** Reply ephemerally. Defaults to true. */
  ephemeral?: boolean;
  /** Time to wait for a click in ms. Defaults to 60_000. */
  time?: number;
  /** Only this user may answer. Defaults to the invoking user. */
  forUser?: User | Snowflake;
}

/**
 * Ask a yes/no question with buttons. Resolves `true` on confirm, `false`
 * on cancel or timeout. Buttons are disabled afterwards either way.
 *
 * @example
 * const ok = await confirm(client, interaction, { content: 'Ban this user?' });
 * if (ok) { ... }
 */
export async function confirm(
  client: BunClient,
  interaction: ChatInputCommandInteraction | ContextMenuCommandInteraction,
  options: ConfirmOptions = {}
): Promise<boolean> {
  const {
    content = 'Are you sure?',
    embeds,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    danger = false,
    ephemeral = true,
    time = 60_000,
    forUser,
  } = options;
  const userId =
    typeof forUser === 'string' ? forUser : (forUser ?? interaction.user).id;

  // Per-instance token: confirms are inherently per-use, so unlike action
  // ids these must be unique across concurrent instances.
  const token = randomUUID().split('-')[0];
  const yesId = `confirm:${token}:yes`;
  const noId = `confirm:${token}:no`;

  const row = (disabled: boolean) =>
    new ActionRowBuilder<ButtonBuilder>({
      components: [
        new ButtonBuilder()
          .setCustomId(yesId)
          .setLabel(confirmLabel)
          .setStyle(danger ? ButtonStyle.Danger : ButtonStyle.Primary)
          .setDisabled(disabled),
        new ButtonBuilder()
          .setCustomId(noId)
          .setLabel(cancelLabel)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabled),
      ],
    });

  const response: Parameters<typeof interaction.reply>[0] = {
    ...(embeds?.length ? { embeds } : { content }),
    components: [row(false)],
    ...(ephemeral ? { flags: MessageFlags.Ephemeral } : {}),
  };
  if (interaction.replied || interaction.deferred)
    await interaction.editReply(response as never);
  else await interaction.reply(response);

  const filter = (i: ButtonInteraction) => i.user.id === userId;
  const result = await Promise.race([
    client
      .awaitInteraction<ButtonInteraction>(yesId, { filter, time })
      .then(() => true),
    client
      .awaitInteraction<ButtonInteraction>(noId, { filter, time })
      .then(() => false),
  ]).catch(() => false);
  client.interactionAwaiter.cancelAwaits(yesId);
  client.interactionAwaiter.cancelAwaits(noId);

  try {
    await interaction.editReply({ components: [row(true)] });
  } catch {
    // Message deleted mid-confirm; nothing left to do.
  }
  return result;
}

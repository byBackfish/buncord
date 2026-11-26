import { EventEmitter } from 'events';
import type { BunClient } from '../src/index';
import { InteractionAwaiter } from '../src/client/interaction/InteractionAwaiter';

export function mockAwaiter() {
  const emitter = new EventEmitter();
  const awaiter = new InteractionAwaiter({
    on: emitter.on.bind(emitter),
  } as unknown as BunClient);
  return { emitter, awaiter };
}

export const fakeInteraction = (customId: string, userId = '1') =>
  ({ customId, user: { id: userId } }) as never;

export function stubOptions(optionValues: Record<string, unknown> = {}) {
  return {
    get: (name: string) =>
      name in optionValues ? { value: optionValues[name] } : null,
    getSubcommandGroup: (_required?: boolean) => null,
    getSubcommand: (_required?: boolean) => null,
  };
}

export function stubCommandInteraction(commandName = 'test', overrides: any = {}) {
  const calls: any = {};
  return {
    calls,
    interaction: {
      commandName,
      user: { id: 'user1', bot: false },
      memberPermissions: null,
      appPermissions: null,
      guildId: null,
      inGuild: () => false,
      channel: null,
      replied: false,
      deferred: false,
      options: stubOptions(),
      isChatInputCommand: () => true,
      isUserContextMenuCommand: () => false,
      isMessageContextMenuCommand: () => false,
      isAutocomplete: () => false,
      reply: async (opts: any) => {
        calls.reply = opts;
        return null;
      },
      editReply: async (opts: any) => {
        calls.editReply = opts;
        return null;
      },
      ...overrides,
    } as never,
  };
}

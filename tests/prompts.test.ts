import { describe, expect, test } from 'bun:test';
import { BunClient, confirm, defineModal, promptText } from '../src/index';

const quietFake = (customId: string, userId = 'u1') => ({
  customId,
  user: { id: userId },
  isChatInputCommand: () => false,
  isUserContextMenuCommand: () => false,
  isMessageContextMenuCommand: () => false,
  isAutocomplete: () => false,
});

const idsBySuffix = (reply: any) => {
  const out: Record<string, string> = {};
  for (const b of reply.components[0].components)
    out[b.data.custom_id.split(':').pop()!] = b.data.custom_id;
  return out;
};

function stubConfirmInteraction() {
  const calls: any = {};
  const interaction: any = {
    user: { id: 'u1', bot: false },
    replied: false,
    deferred: false,
    reply: async (opts: any) => {
      interaction.replied = true;
      calls.reply = opts;
      return null;
    },
    editReply: async (opts: any) => {
      calls.edit = opts;
      return null;
    },
  };
  return { calls, interaction };
}

describe('confirm', () => {
  test('yes resolves true and disables buttons', async () => {
    const client = new BunClient({ intents: [] });
    const { calls, interaction } = stubConfirmInteraction();
    const done = confirm(client, interaction as never, { time: 1000 });
    await new Promise((r) => setTimeout(r, 10));

    const ids = idsBySuffix(calls.reply);
    client.emit('interactionCreate', quietFake(ids.yes) as never);
    expect(await done).toBe(true);
    const buttons = calls.edit.components[0].components as any[];
    expect(buttons.every((b) => b.data.disabled)).toBe(true);
  });

  test('no resolves false', async () => {
    const client = new BunClient({ intents: [] });
    const { calls, interaction } = stubConfirmInteraction();
    const done = confirm(client, interaction as never, { time: 1000 });
    await new Promise((r) => setTimeout(r, 10));

    const ids = idsBySuffix(calls.reply);
    client.emit('interactionCreate', quietFake(ids.no) as never);
    expect(await done).toBe(false);
  });

  test('timeout resolves false', async () => {
    const client = new BunClient({ intents: [] });
    const { interaction } = stubConfirmInteraction();
    const result = await confirm(client, interaction as never, { time: 30 });
    expect(result).toBe(false);
  });

  test('clicks from other users are ignored', async () => {
    const client = new BunClient({ intents: [] });
    const { calls, interaction } = stubConfirmInteraction();
    const done = confirm(client, interaction as never, { time: 1000 });
    await new Promise((r) => setTimeout(r, 10));

    const ids = idsBySuffix(calls.reply);
    client.emit('interactionCreate', quietFake(ids.yes, 'intruder') as never);
    await new Promise((r) => setTimeout(r, 10));
    client.emit('interactionCreate', quietFake(ids.yes) as never);
    expect(await done).toBe(true);
  });
});

const usernameModal = defineModal({
  action: 'username-modal',
  title: 'T',
  fields: [{ id: 'name', label: 'Name?' }],
});

describe('promptText', () => {
  test('shows modal and returns typed values', async () => {
    const client = new BunClient({ intents: [] });
    const calls: any = {};
    const interaction: any = {
      user: { id: 'u1', bot: false },
      replied: false,
      deferred: false,
      showModal: async (modal: any) => {
        calls.modal = modal;
        return null;
      },
    };

    const done = promptText(client, interaction as never, usernameModal, {
      time: 1000,
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.modal.data.custom_id).toBe('username-modal:u1');

    client.emit(
      'interactionCreate',
      {
        customId: 'username-modal:u1',
        user: { id: 'u1' },
        fields: {
          getTextInputValue: (id: string) => (id === 'name' ? 'fish' : ''),
        },
        ...quietFake('username-modal:u1'),
      } as never
    );
    expect(await done).toEqual({ name: 'fish' });
  });

  test('timeout returns null', async () => {
    const client = new BunClient({ intents: [] });
    const interaction: any = {
      user: { id: 'u1', bot: false },
      replied: false,
      deferred: false,
      showModal: async () => null,
    };
    const result = await promptText(client, interaction as never, usernameModal, {
      time: 30,
    });
    expect(result).toBeNull();
  });

  test('throws after a response was already sent', async () => {
    const client = new BunClient({ intents: [] });
    const interaction: any = {
      user: { id: 'u1', bot: false },
      replied: true,
      deferred: false,
      showModal: async () => null,
    };
    await expect(
      promptText(client, interaction as never, usernameModal)
    ).rejects.toThrow('autoDefer');
  });
});

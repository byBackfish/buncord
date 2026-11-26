import { describe, expect, test } from 'bun:test';
import { ApplicationCommandOptionType, MessageFlags } from 'discord.js';
import {
  BunClient,
  commandFingerprint,
  defineCommand,
  defineSubcommand,
  defineUserCommand,
  partitionCommands,
  scopeNeedsDeploy,
} from '../src/index';
import { BunCommand } from '../src/client/command/BunCommand';
import { stubCommandInteraction, stubOptions } from './helpers';

describe('command permissions', () => {
  test('userPermissions maps to default_member_permissions', () => {
    const cmd = new BunCommand({
      name: 'mod',
      description: 'd',
      userPermissions: 'Administrator',
    });
    expect(cmd.toJSON().defaultMemberPermissions).toBe('Administrator');
  });

  test('explicit defaultMemberPermissions passes through', () => {
    const cmd = new BunCommand({
      name: 'mod',
      description: 'd',
      defaultMemberPermissions: '8',
    });
    expect(cmd.toJSON().defaultMemberPermissions).toBe('8');
  });
});

describe('CommandHandler', () => {
  test('add() registers programmatically; duplicates throw', () => {
    const client = new BunClient({ intents: [] });
    class Ping extends BunCommand {
      constructor() {
        super({ name: 'ping', description: 'd' });
      }
    }
    client.commandHandler.add(new Ping());
    expect(client.commandHandler.commands.has('1:ping')).toBe(true);
    expect(() => client.commandHandler.add(new Ping())).toThrow('Duplicate');
    // Same name with a different command type coexists.
    client.commandHandler.add(
      defineUserCommand({
        name: 'ping',
        async execute() {
          return 'pong';
        },
      })
    );
    expect(client.commandHandler.commands.has('2:ping')).toBe(true);
  });


  test('execute throw emits commandError and replies', async () => {
    const client = new BunClient({ intents: [] });
    class Boom extends BunCommand {
      constructor() {
        super({ name: 'test', description: 'd' });
      }
      async execute(): Promise<never> {
        throw new Error('boom');
      }
    }
    client.commandHandler.add(new Boom() as never);

    let payload: any = null;
    client.on('commandError', (p) => {
      payload = p;
    });

    const { interaction, calls } = stubCommandInteraction();
    await client.commandHandler.handleInteraction(interaction as never);

    expect(payload?.command.name).toBe('test');
    expect(payload?.kind).toBe('execution');
    expect(String(payload?.error)).toContain('boom');
    expect(calls.reply.content).toBe(
      client.commandHandler.messages.error
    );
  });

  test('successful runs emit commandExecuted with timing', async () => {
    const client = new BunClient({ intents: [] });
    client.commandHandler.add(
      defineCommand({
        name: 'test',
        description: 'd',
        async execute() {
          return 'ok';
        },
      })
    );

    let payload: any = null;
    client.on('commandExecuted', (p) => {
      payload = p;
    });
    const { interaction, calls } = stubCommandInteraction();
    await client.commandHandler.handleInteraction(interaction as never);

    expect(calls.reply.content).toBe('ok');
    expect(payload?.command.name).toBe('test');
    expect(payload?.leaf.name).toBe('test');
    expect(typeof payload?.durationMs).toBe('number');
  });

  test('ownerOnly denies non-owners ephemerally', async () => {
    const client = new BunClient({ intents: [], owners: ['owner1'] });
    class Secret extends BunCommand {
      constructor() {
        super({ name: 'test', description: 'd', ownerOnly: true });
      }
      async execute() {
        return 'should never run';
      }
    }
    client.commandHandler.add(new Secret() as never);

    let payload: any = null;
    client.on('commandError', (p) => {
      payload = p;
    });
    const { interaction, calls } = stubCommandInteraction();
    await client.commandHandler.handleInteraction(interaction as never);

    expect(calls.reply.content).toBe(
      client.commandHandler.messages.owner
    );
    expect(payload?.kind).toBe('denial');
    expect(payload?.denial.reason).toBe('owner');
  });
});

describe('defineCommand', () => {
  test('factory commands run with args and this.client', async () => {
    const client = new BunClient({ intents: [] });
    let seenClient: unknown = null;
    const cmd = defineCommand({
      name: 'test',
      description: 'd',
      options: [
        {
          name: 'msg',
          description: 'm',
          type: ApplicationCommandOptionType.String,
          required: true,
        },
      ],
      async execute(interaction, args) {
        seenClient = this.client;
        return `got:${args.msg}`;
      },
    });
    client.commandHandler.add(cmd);

    const { interaction, calls } = stubCommandInteraction('test', {
      options: {
        get: (name: string) => (name === 'msg' ? { value: 'hello' } : null),
      },
    });
    await client.commandHandler.handleInteraction(interaction as never);

    expect(calls.reply.content).toBe('got:hello');
    expect(seenClient).toBe(client);
  });
});

describe('subcommands', () => {
  test('toJSON nests groups and leaves', () => {
    const cmd = defineCommand({
      name: 'perms',
      description: 'd',
      subcommands: [
        defineSubcommand({
          name: 'user',
          description: 'g',
          subcommands: [
            defineSubcommand({
              name: 'get',
              description: 'l',
              options: [
                {
                  name: 'target',
                  description: 't',
                  type: ApplicationCommandOptionType.User,
                  required: true,
                },
              ],
              async execute() {
                return 'x';
              },
            }),
          ],
        }),
        defineSubcommand({
          name: 'stats',
          description: 's',
          async execute() {
            return 'y';
          },
        }),
      ],
      async execute() {
        throw new Error('parent should never run');
      },
    });

    const json = cmd.toJSON() as any;
    expect(json.options.length).toBe(2);
    expect(json.options[0].type).toBe(2); // group
    expect(json.options[0].options[0].type).toBe(1); // leaf
    expect(json.options[0].options[0].options[0].name).toBe('target');
    expect(json.options[1].type).toBe(1); // bare leaf alongside group
  });

  test('mixing options and subcommands throws', () => {
    const cmd = defineCommand({
      name: 'bad',
      description: 'd',
      options: [
        {
          name: 'x',
          description: 'x',
          type: ApplicationCommandOptionType.String,
        },
      ],
      subcommands: [
        defineSubcommand({
          name: 's',
          description: 's',
          async execute() {
            return 'x';
          },
        }),
      ] as never,
      async execute() {
        return 'x';
      },
    });
    expect(() => cmd.toJSON()).toThrow('cannot be combined');
  });

  test('routing reaches the leaf with leaf args', async () => {
    const client = new BunClient({ intents: [] });
    let seen: unknown = null;
    client.commandHandler.add(
      defineCommand({
        name: 'info',
        description: 'd',
        subcommands: [
          defineSubcommand({
            name: 'user',
            description: 'u',
            options: [
              {
                name: 'target',
                description: 't',
                type: ApplicationCommandOptionType.String,
                required: true,
              },
            ],
            async execute(interaction, args) {
              seen = args;
              return `hi ${(args as any).target}`;
            },
          }),
        ],
        async execute() {
          throw new Error('parent should never run');
        },
      })
    );

    const { interaction, calls } = stubCommandInteraction('info', {
      options: {
        ...stubOptions({ target: 'fish' }),
        getSubcommandGroup: () => null,
        getSubcommand: () => 'user',
      },
    });
    await client.commandHandler.handleInteraction(interaction as never);
    expect(calls.reply.content).toBe('hi fish');
    expect(seen).toEqual({ target: 'fish' });
  });
});

describe('context menus', () => {
  test('user command routes by type and sees targetUser', async () => {
    const client = new BunClient({ intents: [] });
    client.commandHandler.add(
      defineUserCommand({
        name: 'Show avatar',
        async execute(interaction) {
          return `avatar of ${(interaction as any).targetUser.username}`;
        },
      })
    );

    const { interaction, calls } = stubCommandInteraction('Show avatar', {
      isChatInputCommand: () => false,
      isUserContextMenuCommand: () => true,
      isMessageContextMenuCommand: () => false,
      targetUser: { username: 'fish' },
    });
    await client.commandHandler.handleInteraction(interaction as never);
    expect(calls.reply.content).toBe('avatar of fish');
  });
});

describe('cooldowns and preconditions', () => {
  test('second immediate use is denied, expiry allows again', async () => {
    const client = new BunClient({ intents: [] });
    let runs = 0;
    client.commandHandler.add(
      defineCommand({
        name: 'test',
        description: 'd',
        cooldown: { duration: 50 },
        async execute() {
          runs++;
          return 'ok';
        },
      })
    );

    const first = stubCommandInteraction();
    await client.commandHandler.handleInteraction(first.interaction as never);
    expect(first.calls.reply.content).toBe('ok');

    const second = stubCommandInteraction();
    await client.commandHandler.handleInteraction(second.interaction as never);
    expect(second.calls.reply.content).toContain('Slow down');

    await new Promise((r) => setTimeout(r, 60));
    const third = stubCommandInteraction();
    await client.commandHandler.handleInteraction(third.interaction as never);
    expect(third.calls.reply.content).toBe('ok');
    expect(runs).toBe(2);
  });

  test('precondition denial replies with its message', async () => {
    const client = new BunClient({ intents: [] });
    let ran = false;
    client.commandHandler.add(
      defineCommand({
        name: 'test',
        description: 'd',
        preconditions: [async () => 'nope'],
        async execute() {
          ran = true;
          return 'ok';
        },
      })
    );

    const { interaction, calls } = stubCommandInteraction();
    await client.commandHandler.handleInteraction(interaction as never);
    expect(calls.reply.content).toBe('nope');
    expect(ran).toBe(false);
  });
});

describe('components v2', () => {
  test('content mixed with IsComponentsV2 is rejected clearly', async () => {
    const client = new BunClient({ intents: [] });
    client.commandHandler.add(
      defineCommand({
        name: 'test',
        description: 'd',
        async execute() {
          return {
            content: 'oops',
            flags: MessageFlags.IsComponentsV2,
          } as never;
        },
      })
    );

    let detail: unknown = null;
    client.on('commandError', (p) => {
      detail = p.error;
    });
    const { interaction, calls } = stubCommandInteraction();
    await client.commandHandler.handleInteraction(interaction as never);
    expect(String(detail)).toContain('IsComponentsV2');
    expect(calls.reply.content).toBe(client.commandHandler.messages.error);
  });
});

describe('registerCommands dry-run', () => {
  function fakeApp(commands: any[] = []) {
    const calls: any = {};
    return {
      calls,
      app: {
        commands: {
          fetch: async () => commands,
          set: async (data: any) => {
            calls.set = data;
            return data;
          },
        },
      },
    };
  }

  function oneCommandClient() {
    const client = new BunClient({ intents: [] });
    client.commandHandler.add(
      defineCommand({
        name: 'ping',
        description: 'd',
        async execute() {
          return 'pong';
        },
      })
    );
    return client;
  }

  test('dry-run deploys nothing', async () => {
    const client = oneCommandClient();
    const { calls, app } = fakeApp([]);
    (client as any).application = app;
    await client.commandHandler.registerCommands({ dryRun: true });
    expect(calls.set).toBeUndefined();
  });

  test('real run PUTs when changed, skips when current', async () => {
    const fresh = oneCommandClient();
    const freshApp = fakeApp([]);
    (fresh as any).application = freshApp.app;
    await fresh.commandHandler.registerCommands();
    expect(freshApp.calls.set.length).toBe(1);

    const current = oneCommandClient();
    const matching = [
      {
        id: '1',
        type: 1,
        name: 'ping',
        description: 'd',
        default_member_permissions: null,
        dm_permission: true,
        nsfw: false,
        options: [],
      },
    ];
    const currentApp = fakeApp(matching);
    (current as any).application = currentApp.app;
    await current.commandHandler.registerCommands();
    expect(currentApp.calls.set).toBeUndefined();
  });
});

describe('guild registration', () => {
  test('partitionCommands splits global vs guild (deduped)', () => {
    const global = new BunCommand({ name: 'g', description: 'd' });
    const scoped = new BunCommand({
      name: 's',
      description: 'd',
      guildIDs: ['g1', 'g1', 'g2'],
    });
    const { global: globals, guilds } = partitionCommands([global, scoped]);
    expect(globals.map((c) => c.name)).toEqual(['g']);
    expect([...guilds.keys()].sort()).toEqual(['g1', 'g2']);
    expect(guilds.get('g1')?.map((c) => c.name)).toEqual(['s']);
  });

  test('scopeNeedsDeploy compares across camel/snake shapes', () => {
    const desired = [
      new BunCommand({ name: 'ping', description: 'd' }).toJSON(),
    ];
    const sameAsApi = [
      {
        id: '1',
        type: 1,
        name: 'ping',
        description: 'd',
        default_member_permissions: null,
        dm_permission: true,
        nsfw: false,
        options: [],
      },
    ];
    expect(scopeNeedsDeploy(desired, sameAsApi)).toBe(false);

    const changed = [{ ...sameAsApi[0], description: 'other' }];
    expect(scopeNeedsDeploy(desired, changed)).toBe(true);
    expect(scopeNeedsDeploy(desired, [])).toBe(true);
    expect(scopeNeedsDeploy(desired, [...sameAsApi, { ...sameAsApi[0], name: 'extra', id: '2' }])).toBe(true);
  });

  test('commandFingerprint is stable for equivalent shapes', () => {
    const a = new BunCommand({ name: 'ping', description: 'd' }).toJSON();
    expect(commandFingerprint(a)).toBe(commandFingerprint({ ...a }));
  });
});

import { describe, expect, test } from 'bun:test';
import { BunClient, defineListener } from '../src/index';

describe('defineListener', () => {
  test('factory listeners wire up and receive events', async () => {
    const client = new BunClient({ intents: [] });

    let got: any = null;
    client.listenerHandler.add(
      defineListener({
        event: 'commandError' as never,
        execute(p: any) {
          got = p;
        },
      }) as never
    );

    client.emit('commandError', {
      command: null,
      interaction: null,
      error: new Error('x'),
    } as never);
    await new Promise((r) => setTimeout(r, 10));
    expect(String((got as any)?.error)).toContain('x');
  });
});

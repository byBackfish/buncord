import { describe, expect, test } from 'bun:test';
import { BunClient } from '../src/index';
import { fakeInteraction, mockAwaiter } from './helpers';

describe('InteractionAwaiter (static customIds)', () => {
  test('filter scoping: wrong user is ignored', async () => {
    const { emitter, awaiter } = mockAwaiter();
    const p = awaiter.awaitInteraction<any>('clickme', {
      filter: (i) => i.user.id === '2',
      time: 1000,
    });
    emitter.emit('interactionCreate', fakeInteraction('clickme', '1'));
    emitter.emit('interactionCreate', fakeInteraction('clickme', '2'));
    const got = await p;
    expect(got.user.id).toBe('2');
  });

  test('concurrent awaiters on one static id each get their own', async () => {
    const { emitter, awaiter } = mockAwaiter();
    const a = awaiter.awaitInteraction<any>('vote', {
      filter: (i) => i.user.id === 'a',
      time: 1000,
    });
    const b = awaiter.awaitInteraction<any>('vote', {
      filter: (i) => i.user.id === 'b',
      time: 1000,
    });
    emitter.emit('interactionCreate', fakeInteraction('vote', 'b'));
    emitter.emit('interactionCreate', fakeInteraction('vote', 'a'));
    expect((await a).user.id).toBe('a');
    expect((await b).user.id).toBe('b');
  });

  test('rejects on timeout and cleans up', async () => {
    const { awaiter } = mockAwaiter();
    const p = awaiter.awaitInteraction<any>('ghost', { time: 20 });
    await expect(p).rejects.toThrow('Timed out');
    expect((awaiter as any).awaitMap.size).toBe(0);
  });

  test('maxUses collects an array', async () => {
    const { emitter, awaiter } = mockAwaiter();
    const p = awaiter.awaitInteraction<any>('poll', {
      time: 1000,
      maxUses: 2,
    });
    emitter.emit('interactionCreate', fakeInteraction('poll', '1'));
    emitter.emit('interactionCreate', fakeInteraction('poll', '2'));
    const got = await p;
    expect(Array.isArray(got)).toBe(true);
    expect(got.length).toBe(2);
  });
});

describe('custom ids', () => {
  test('create/parse roundtrip + guards', () => {
    const client = new BunClient({ intents: [] });
    expect(client.parseCustomId(client.createCustomId('vote', 'abc'))).toEqual(
      { action: 'vote', state: 'abc' }
    );
    expect(client.parseCustomId('clickme')).toEqual({ action: 'clickme' });
    expect(() => client.createCustomId('a', 'x'.repeat(100))).toThrow('1-100');
    expect(() => client.createCustomId('has:colon')).toThrow();
  });
});

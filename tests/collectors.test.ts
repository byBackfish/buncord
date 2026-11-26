import { describe, expect, test } from 'bun:test';
import { fakeInteraction, mockAwaiter } from './helpers';

describe('collectors', () => {
  test('collects until max, then ends with limit', async () => {
    const { emitter, awaiter } = mockAwaiter();
    const c = awaiter.collect<any>('vote', { time: 1000, max: 2 });
    const seen: string[] = [];
    let endReason: unknown = null;
    c.on('collect', (i) => seen.push(i.user.id));
    c.on('end', (_collected, reason) => {
      endReason = reason;
    });
    emitter.emit('interactionCreate', fakeInteraction('vote', 'a'));
    emitter.emit('interactionCreate', fakeInteraction('vote', 'b'));
    emitter.emit('interactionCreate', fakeInteraction('vote', 'c'));
    await new Promise((r) => setTimeout(r, 10));
    expect(seen).toEqual(['a', 'b']);
    expect(c.ended).toBe(true);
    expect(endReason).toBe('limit');
    expect(c.collected.length).toBe(2);
  });

  test('async iteration yields items then ends on time', async () => {
    const { emitter, awaiter } = mockAwaiter();
    const c = awaiter.collect<any>('v', { time: 30 });
    const seen: string[] = [];
    const done = (async () => {
      for await (const i of c) seen.push(i.user.id);
    })();
    emitter.emit('interactionCreate', fakeInteraction('v', 'x'));
    await done;
    expect(seen).toEqual(['x']);
    expect(c.endReason).toBe('time');
  });

  test('stop() ends early with stopped', () => {
    const { awaiter } = mockAwaiter();
    const c = awaiter.collect<any>('s', { time: 0 });
    let ended = false;
    c.on('end', () => {
      ended = true;
    });
    c.stop();
    expect(c.ended).toBe(true);
    expect(ended).toBe(true);
    expect(c.endReason).toBe('stopped');
  });
});

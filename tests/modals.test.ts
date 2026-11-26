import { describe, expect, test } from 'bun:test';
import { defineModal } from '../src/index';

describe('defineModal', () => {
  test('builds ids and parses typed values', () => {
    const m = defineModal({
      action: 'username-modal',
      title: 'T',
      fields: [{ id: 'name', label: 'Name?' }],
    });
    expect(m.id()).toBe('username-modal');
    expect(m.id('u1')).toBe('username-modal:u1');
    expect(m.build('u1').data.custom_id).toBe('username-modal:u1');
    const values = m.parse({
      fields: {
        getTextInputValue: (id: string) => (id === 'name' ? 'fish' : ''),
      },
    } as never);
    expect(values).toEqual({ name: 'fish' });
  });
});

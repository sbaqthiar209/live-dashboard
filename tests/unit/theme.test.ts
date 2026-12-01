import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, initialTheme } from '../../src/utils/theme.ts';

afterEach(() => localStorage.clear());

describe('theme', () => {
  it('follows the system until the operator chooses', () => {
    expect(initialTheme()).toBe('light');
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(initialTheme()).toBe('light');
    applyTheme('dark', true);
    expect(initialTheme()).toBe('dark');
  });

  it('still works when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    expect(() => applyTheme('dark', true)).not.toThrow();
    expect(initialTheme()).toBe('light');
  });
});

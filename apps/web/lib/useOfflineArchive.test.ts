import { describe, expect, it } from 'vitest';
import { readArchiveMessage } from './useOfflineArchive';

describe('readArchiveMessage', () => {
  it('reads the state of its own archive', () => {
    expect(readArchiveMessage('relief', { type: 'relief:status', cached: true, bytes: 10 })).toEqual({
      kind: 'ready',
      bytes: 10,
    });
    expect(readArchiveMessage('relief', { type: 'relief:status', cached: false, bytes: 0 })).toEqual({
      kind: 'absent',
    });
    expect(readArchiveMessage('relief', { type: 'relief:progress', received: 5, total: 10 })).toEqual({
      kind: 'downloading',
      received: 5,
      total: 10,
    });
  });

  it('ignores the other archive and unknown messages', () => {
    expect(readArchiveMessage('tiles', { type: 'relief:ready', bytes: 10 })).toBeNull();
    expect(readArchiveMessage('tiles', {})).toBeNull();
  });
});

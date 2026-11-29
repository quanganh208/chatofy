import { describe, expect, it } from 'vitest';
import { updateStepStates } from './update-steps';

describe('the update page’s steps', () => {
  it('wait before anything starts and while the folder is being chosen', () => {
    for (const kind of ['idle', 'choosing'] as const) {
      expect(updateStepStates({ kind })).toEqual({
        download: 'waiting',
        copy: 'waiting',
        restart: 'waiting',
      });
    }
  });

  it('move through download, copy and restart in order', () => {
    expect(updateStepStates({ kind: 'downloading' })).toEqual({
      download: 'active',
      copy: 'waiting',
      restart: 'waiting',
    });
    expect(updateStepStates({ kind: 'installing' })).toEqual({
      download: 'done',
      copy: 'active',
      restart: 'waiting',
    });
    expect(updateStepStates({ kind: 'done' })).toEqual({
      download: 'done',
      copy: 'done',
      restart: 'active',
    });
  });

  it('mark only the stage a failure stopped in', () => {
    expect(updateStepStates({ kind: 'error', failedAt: 'download' })).toEqual({
      download: 'failed',
      copy: 'waiting',
      restart: 'waiting',
    });
    expect(updateStepStates({ kind: 'error', failedAt: 'copy' })).toEqual({
      download: 'done',
      copy: 'failed',
      restart: 'waiting',
    });
  });

  it('leave every step waiting for a folder refused before the download', () => {
    expect(updateStepStates({ kind: 'error', failedAt: null })).toEqual({
      download: 'waiting',
      copy: 'waiting',
      restart: 'waiting',
    });
  });
});

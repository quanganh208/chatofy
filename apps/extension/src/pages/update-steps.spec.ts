import { describe, expect, it } from 'vitest';
import { updateStepStates } from './update-steps';

describe('the update page’s steps', () => {
  it('are not started before anything starts and while the folder is being chosen', () => {
    for (const kind of ['idle', 'choosing'] as const) {
      expect(updateStepStates({ kind })).toEqual({
        download: 'notStarted',
        copy: 'notStarted',
        restart: 'notStarted',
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

  it('mark only the stage a failure stopped in, and the rest not started', () => {
    expect(updateStepStates({ kind: 'error', failedAt: 'download' })).toEqual({
      download: 'failed',
      copy: 'notStarted',
      restart: 'notStarted',
    });
    expect(updateStepStates({ kind: 'error', failedAt: 'copy' })).toEqual({
      download: 'done',
      copy: 'failed',
      restart: 'notStarted',
    });
  });

  it('leave every step not started for a folder refused before the download', () => {
    expect(updateStepStates({ kind: 'error', failedAt: null })).toEqual({
      download: 'notStarted',
      copy: 'notStarted',
      restart: 'notStarted',
    });
  });
});

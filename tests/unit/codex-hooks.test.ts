import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  finalizeHandoff,
  formatContext,
  parseEvent,
  prepareCheckpoint,
  readCheckpoint,
  readLatestHandoff,
  validateCheckpoint,
  worktreeId,
} from '../../scripts/quality/session-state.mjs';

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

describe('Codex hook continuity state', () => {
  it('keeps project hook config to supported bounded command events', async () => {
    const config = JSON.parse(await readFile('.codex/hooks.json', 'utf8')) as {
      hooks: Record<string, Array<{ hooks: Array<{ type: string; timeout: number; command: string }> }>>;
    };
    expect(Object.keys(config.hooks).sort()).toEqual(['PostCompact', 'PreCompact', 'SessionEnd', 'SessionStart']);
    for (const handlers of Object.values(config.hooks)) {
      for (const handler of handlers) {
        expect(handler.hooks).toHaveLength(1);
        expect(handler.hooks[0].type).toBe('command');
        expect(handler.hooks[0].timeout).toBeLessThanOrEqual(3);
        expect(handler.hooks[0].command).toContain('scripts/quality/codex-hooks.mjs');
      }
    }
    expect(config.hooks.SessionEnd[0].hooks[0].timeout).toBe(3);
  });

  it('bounds and validates event JSON', () => {
    expect(parseEvent('{"session_id":"safe_1"}')).toEqual({ session_id: 'safe_1' });
    expect(() => parseEvent('x'.repeat(33 * 1024))).toThrow(/input limit/);
    expect(() => parseEvent('[]')).toThrow(/JSON object/);
  });

  it('rejects unexpected, oversized, secret-like, and cross-worktree checkpoint data', () => {
    const base = { sessionId: 'session_1', worktreeId: worktreeId(), task: 'Foundation update' };
    expect(validateCheckpoint(base).version).toBe(1);
    expect(() => validateCheckpoint({ ...base, password: 'private' })).toThrow(/Unsupported/);
    expect(() => validateCheckpoint({ ...base, task: 'CLOUDFLARE_API_TOKEN=private' })).toThrow(/credential/);
    expect(() => validateCheckpoint({ ...base, task: 'x'.repeat(1201) })).toThrow(/exceeds/);
    expect(() => validateCheckpoint({ ...base, worktreeId: 'another-tree' })).toThrow(/different worktree/);
  });

  it('writes checkpoints atomically and finalizes only matching worktree state', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'nextap-hooks-'));
    const root = path.join(tempDir, 'repo');
    const stateDir = path.join(tempDir, 'state');
    const checkpoint = await prepareCheckpoint({
      sessionId: 'session_2', worktreeId: worktreeId(root), task: 'Add hook continuity',
      completed: ['Validate event payload'], nextSteps: ['Review activation separately'],
    }, { root, stateDir });
    expect(await readCheckpoint('session_2', { root, stateDir })).toMatchObject(checkpoint);
    expect(await finalizeHandoff('session_2', { root, stateDir })).toMatchObject({ task: 'Add hook continuity' });
    expect(await readLatestHandoff({ root, stateDir })).toMatchObject({ sessionId: 'session_2' });
    expect(JSON.parse(await readFile(path.join(stateDir, 'latest-handoff.json'), 'utf8')).finalizedAt).toBeTruthy();
    expect(await finalizeHandoff('missing', { root, stateDir })).toBeNull();
    expect(await readLatestHandoff({ root: `${root}-other`, stateDir })).toBeNull();
  });

  it('renders only the bounded curated memory and handoff fields', () => {
    const context = formatContext('Durable pointer', {
      task: 'Implement hooks', completed: ['Tests pass'], decisions: [], nextSteps: ['Review'], blockers: [],
    }, 'session_3');
    expect(context).toContain('Current Codex session ID: session_3');
    expect(context).toContain('Latest local handoff');
    expect(context).not.toContain('transcript');
  });
});

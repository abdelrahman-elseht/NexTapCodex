#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { formatContext, finalizeHandoff, parseEvent, readCheckpoint, readLatestHandoff, REPO_ROOT } from './session-state.mjs';

const eventName = process.argv[2];
const knownEvents = new Set(['SessionStart', 'PreCompact', 'PostCompact', 'SessionEnd']);

function validSessionId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function isRepoCwd(value) {
  if (typeof value !== 'string') return false;
  const relative = path.relative(REPO_ROOT, path.resolve(value));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function readMemory() {
  try {
    const contents = await readFile(path.join(REPO_ROOT, 'AGENT_MEMORY.md'), 'utf8');
    return contents.slice(0, 8000);
  } catch {
    return '';
  }
}

async function run() {
  if (!knownEvents.has(eventName)) throw new Error(`Unsupported hook event: ${eventName || '(missing)'}`);
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const event = parseEvent(Buffer.concat(chunks).toString('utf8'));
  const sessionId = validSessionId(event.session_id) ? event.session_id : '';

  if (eventName === 'SessionStart') {
    if (!isRepoCwd(event.cwd)) return;
    const handoff = await readLatestHandoff();
    const context = formatContext(await readMemory(), handoff, sessionId);
    if (context) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } })}\n`);
  } else if (eventName === 'PostCompact') {
    if (!isRepoCwd(event.cwd) || !sessionId) return;
    const checkpoint = await readCheckpoint(sessionId);
    const context = checkpoint ? formatContext('', checkpoint, sessionId) : '';
    if (context) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostCompact', additionalContext: context } })}\n`);
  } else if (eventName === 'PreCompact') {
    if (isRepoCwd(event.cwd) && sessionId && !(await readCheckpoint(sessionId))) {
      process.stderr.write('No task checkpoint is prepared for this session; compaction will not capture a session summary.\n');
    }
  } else if (eventName === 'SessionEnd') {
    if (isRepoCwd(event.cwd) && sessionId) await finalizeHandoff(sessionId);
  }
}

run().catch((error) => {
  process.stderr.write(`Codex project hook skipped: ${error.message}\n`);
  process.exitCode = 0;
});

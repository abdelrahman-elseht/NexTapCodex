import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const STATE_DIR = path.join(REPO_ROOT, '.codex', 'state');
const MAX_EVENT_BYTES = 32 * 1024;
const MAX_FIELD_LENGTH = 1200;
const MAX_LIST_ITEMS = 12;
const SECRET_PATTERN = /(token|secret|password|api[_-]?key|authorization|cookie)\s*[:=]/i;

export function worktreeId(root = REPO_ROOT) {
  return createHash('sha256').update(path.resolve(root)).digest('hex').slice(0, 16);
}

export function parseEvent(raw) {
  if (Buffer.byteLength(raw) > MAX_EVENT_BYTES) throw new Error('Hook event exceeded the input limit.');
  const event = JSON.parse(raw || '{}');
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw new Error('Hook event must be a JSON object.');
  return event;
}

function cleanText(value, field) {
  if (typeof value !== 'string') throw new Error(`${field} must be text.`);
  const text = value.trim();
  if (text.length > MAX_FIELD_LENGTH) throw new Error(`${field} exceeds ${MAX_FIELD_LENGTH} characters.`);
  if (SECRET_PATTERN.test(text)) throw new Error(`${field} looks like it contains a credential.`);
  return text;
}

function cleanList(value, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_LIST_ITEMS) throw new Error(`${field} must contain at most ${MAX_LIST_ITEMS} items.`);
  return value.map((item, index) => cleanText(item, `${field}[${index}]`)).filter(Boolean);
}

export function validateCheckpoint(input, root = REPO_ROOT) {
  const allowed = new Set(['sessionId', 'worktreeId', 'task', 'completed', 'decisions', 'nextSteps', 'blockers', 'updatedAt']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) throw new Error(`Unsupported checkpoint field: ${key}`);
  if (typeof input.sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.sessionId)) throw new Error('sessionId is invalid.');
  if (input.worktreeId !== worktreeId(root)) throw new Error('Checkpoint belongs to a different worktree.');
  const task = cleanText(input.task, 'task');
  if (!task) throw new Error('task is required.');
  const checkpoint = {
    version: 1,
    sessionId: input.sessionId,
    worktreeId: input.worktreeId,
    task,
    completed: cleanList(input.completed, 'completed'),
    decisions: cleanList(input.decisions, 'decisions'),
    nextSteps: cleanList(input.nextSteps, 'nextSteps'),
    blockers: cleanList(input.blockers, 'blockers'),
    updatedAt: new Date().toISOString(),
  };
  if (Buffer.byteLength(JSON.stringify(checkpoint)) > MAX_EVENT_BYTES) throw new Error('Checkpoint exceeded the size limit.');
  return checkpoint;
}

export async function atomicWrite(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  await rename(temp, file);
}

function checkpointPath(sessionId, stateDir) {
  return path.join(stateDir, `checkpoint-${sessionId}.json`);
}

export async function prepareCheckpoint(input, { stateDir = STATE_DIR, root = REPO_ROOT } = {}) {
  const checkpoint = validateCheckpoint(input, root);
  await atomicWrite(checkpointPath(checkpoint.sessionId, stateDir), checkpoint);
  return checkpoint;
}

export async function readCheckpoint(sessionId, { stateDir = STATE_DIR, root = REPO_ROOT } = {}) {
  if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) return null;
  try {
    const checkpoint = JSON.parse(await readFile(checkpointPath(sessionId, stateDir), 'utf8'));
    if (checkpoint.version !== 1 || checkpoint.worktreeId !== worktreeId(root) || checkpoint.sessionId !== sessionId) return null;
    return checkpoint;
  } catch {
    return null;
  }
}

export async function finalizeHandoff(sessionId, { stateDir = STATE_DIR, root = REPO_ROOT } = {}) {
  const checkpoint = await readCheckpoint(sessionId, { stateDir, root });
  if (!checkpoint) return null;
  const handoff = { ...checkpoint, finalizedAt: new Date().toISOString() };
  await atomicWrite(path.join(stateDir, 'latest-handoff.json'), handoff);
  return handoff;
}

export async function readLatestHandoff({ stateDir = STATE_DIR, root = REPO_ROOT } = {}) {
  try {
    const handoff = JSON.parse(await readFile(path.join(stateDir, 'latest-handoff.json'), 'utf8'));
    if (handoff.version !== 1 || handoff.worktreeId !== worktreeId(root)) return null;
    return handoff;
  } catch {
    return null;
  }
}

export function formatContext(memory, handoff, sessionId = '') {
  const sections = [];
  if (sessionId && /^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) sections.push(`Current Codex session ID: ${sessionId}. Use it when preparing a task checkpoint.`);
  if (memory) sections.push(`AGENT_MEMORY.md (durable pointers):\n${memory}`);
  if (handoff) {
    const list = (title, items) => items.length ? `${title}:\n${items.map((item) => `- ${item}`).join('\n')}` : '';
    sections.push([
      `Latest local handoff for this worktree:\nTask: ${handoff.task}`,
      list('Completed', handoff.completed), list('Decisions', handoff.decisions),
      list('Next steps', handoff.nextSteps), list('Blockers', handoff.blockers),
    ].filter(Boolean).join('\n'));
  }
  return sections.join('\n\n');
}

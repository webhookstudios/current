// Recovery drafts are separate from the user's project files.
import { store } from './state.js';
import { uid } from './util.js';
import { projectDocument } from './engine/pack-paths.js';
import { toast } from './ui/widgets.js';

let id = uid('draft'), version = 0, timer = 0;
let queue = Promise.resolve(), warned = false;
export const draftId = () => id;
export const revision = () => version;

function enqueue(fn) {
  const job = queue.then(fn);
  queue = job.catch(() => {});
  return job;
}

function schedule(delay = 1500) {
  if (timer || !window.native.recoveryWrite) return;
  timer = setTimeout(() => {
    timer = 0;
    const target = id;
    enqueue(async () => {
      if (target !== id || !store.dirty) return;
      const { path, time, project } = store;
      try {
        await window.native.recoveryWrite(target, {
          path, time, updated: Date.now(), project: projectDocument(project,path || ''),
        });
        warned = false;
      } catch (err) {
        console.warn('Could not write recovery draft', err);
        if (!warned) toast('Could not save a recovery copy. Save your project to protect your changes.', 'err');
        warned = true;
        if (target === id) schedule(5000);
      }
    });
  }, delay);
}

export function noteChange(kind) {
  if (kind === 'load') return;
  version++;
  schedule();
}

export function clearDraft(target = id) {
  if (target === id) {
    clearTimeout(timer);
    timer = 0;
  }
  return enqueue(() => window.native.recoveryRemove?.(target));
}

export function startDraft(recoveredId) {
  if (id !== recoveredId) clearDraft().catch(err => console.warn('Could not clear old recovery draft',err));
  id = recoveredId || uid('draft');
  version++;
  warned = false;
}

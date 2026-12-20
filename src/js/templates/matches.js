// Match coordinated designs by their authored family, independent of library category.
import { TITLES } from './titles.js';
import { PACKS } from './packs.js';
import { TRANSITIONS } from './transitions.js';

const designFamilies = new Set([
  'index', 'baseline', 'briefing', 'meridian', 'folio', 'postcard',
  'soundings', 'ledger', 'nocturne', 'overprint', 'matinee',
]);
const professionalFamilies = new Set([
  'agenda', 'bands', 'block', 'chart', 'frame', 'lesson', 'monogram', 'number', 'panel', 'shutter',
]);
const byTemplate = new Map();
const families = new Map();
const packsByTitle = new Map();
const packFamily = id => id.replace(/^(intro|outro)-/, '').replace(/-end$/, '');
const titleFamily = id => id.replace(/^(open|lt|sub|chapter|callout|credit|outro|tr)-/, '');
const packsById = new Map(PACKS.map(pack => [pack.id, pack]));
const names = new Map([...TITLES, ...TRANSITIONS].map(item => [item.id, item.name]));

function link(item, kind, family) {
  if (!families.has(family)) families.set(family, []);
  if (!byTemplate.has(item.id)) byTemplate.set(item.id, []);
  families.get(family).push({ ...item, kind });
  byTemplate.get(item.id).push(family);
}

for (const [kind, items] of [['title', TITLES], ['transition', TRANSITIONS]]) {
  for (const item of items) {
    const key = titleFamily(item.id);
    if (key !== item.id && designFamilies.has(key)) link(item, kind, 'design:' + key);
    const pro = /^(?:lt-)?pro-([a-z]+)(?:-end)?$/.exec(item.id)?.[1];
    if (professionalFamilies.has(pro)) link(item, kind, 'sequence:pro-' + pro);
  }
}

for (const pack of PACKS) {
  const primary = pack.layers.find(layer => layer.kind === 'title');
  if (primary) {
    if (!packsByTitle.has(primary.id)) packsByTitle.set(primary.id, []);
    packsByTitle.get(primary.id).push({ pack, primary });
  }
  link(pack, 'pack', 'sequence:' + packFamily(pack.id));
  for (const family of byTemplate.get(primary?.id) || []) {
    if (!byTemplate.get(pack.id).includes(family)) link(pack, 'pack', family);
  }
  // Visual treatments can span different categories. A shared topic or solid
  // background alone is too broad to be a match.
  if (pack.layers.some(layer => layer.id === 'bg-blackboard')) link(pack, 'pack', 'visual:schoolhouse');
  if (pack.layers.some(layer => layer.id === 'bg-newsprint')) link(pack, 'pack', 'visual:pop-print');
  if (pack.id.endsWith('-arcade')) link(pack, 'pack', 'visual:arcade');
  if (['daily-notes','travel-notes'].includes(primary?.id)) link(pack, 'pack', 'visual:journal');
}

function placedPack(clip) {
  if (clip.sourcePackId) return packsById.get(clip.sourcePackId);
  // Older clips did not record their source. Use a unique authored title or
  // the pack's exact text override to distinguish openers from outros.
  const candidates = packsByTitle.get(clip.template) || [];
  const matches = candidates.filter(({ primary }) => !primary.texts ||
    JSON.stringify(primary.texts) === JSON.stringify(clip.params?.texts));
  const exact = matches.filter(({ primary }) => primary.texts);
  const possible = exact.length ? exact : matches;
  return possible.length === 1 ? possible[0].pack : undefined;
}

export function suggestedMatches(clips, selected, kind) {
  if (!['pack', 'title', 'transition'].includes(kind)) return [];
  const used = new Set(), sources = new Map();
  const ordered = [...clips.filter(c => selected.has(c.id)), ...clips.filter(c => !selected.has(c.id))];
  for (const c of ordered) {
    const pack = placedPack(c);
    const ids = [pack?.id, c.template, c.tIn?.id, c.tOut?.id];
    for (const id of ids) {
      if (!id) continue;
      used.add(id);
      for (const family of byTemplate.get(id) || []) {
        if (!sources.has(family)) sources.set(family, pack?.name || names.get(id) || c.name);
      }
    }
  }
  const suggestions = new Map();
  const groupOrder = family => family.startsWith('visual:') ? 1 : 0;
  const orderedSources = [...sources].sort(([a],[b]) => groupOrder(a)-groupOrder(b));
  for (const [family, source] of orderedSources) {
    for (const item of families.get(family)) {
      if (item.kind === kind && !used.has(item.id) && !suggestions.has(item.id)) {
        suggestions.set(item.id, { ...item, source });
      }
    }
  }
  return [...suggestions.values()];
}

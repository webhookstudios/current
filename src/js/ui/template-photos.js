import { h, mediaKind } from '../util.js';
import { app, importPaths } from '../actions.js';
import { clipById, edit, mediaById, store } from '../state.js';
import { warm } from '../engine/media.js';
import { section, select, slider, toast } from './widgets.js';

function slotsFor(template) {
  if (/^seq-travel-polaroids(-end)?(-editorial)?$/.test(template))
    return ['Left photo', 'Center photo', 'Right photo'];
  if (template === 'starter-cover-yearbook') return ['Left photo', 'Center photo', 'Right photo'];
  if (template.startsWith('starter-cover-')) return ['Cover photo'];
  if (template === 'el-frame-polaroid') return ['Frame photo'];
  if (template === 'endcards-slate') return ['First photo', 'Second photo'];
  if (template.startsWith('bg-photo-') || template === 'chapter-slate' ||
      /^seq-game-neon-grid(-end)?-editorial$/.test(template)) return ['Background photo'];
  return [];
}

const expandedCrops = new WeakMap();

export function templatePhotoControls(clip, live) {
  const labels = slotsFor(clip.template);
  if (!labels.length) return [];
  if (!expandedCrops.has(clip)) expandedCrops.set(clip,new Set());
  const expanded = expandedCrops.get(clip);
  const photos = store.project.media.filter(m => m.type === 'image' && !m.missing);
  return [section(labels.length === 1 ? 'Photo' : 'Photos', ...labels.flatMap((label,index) => {
    const current = clip.params.photos?.[index];
    const missing = current && !photos.some(photo => photo.id === current);
    let request = 0;
    const choose = async id => {
      const token = ++request;
      const photo = id && mediaById(id);
      if (id && photo?.type !== 'image') return;
      if (photo) await warm(photo);
      if (token !== request || clipById(clip.id) !== clip || id === (clip.params.photos?.[index] || '')) return;
      if (photo?.missing) { toast('Could not load this photo.', 'err'); return; }
      edit(() => {
        const ids = [...(clip.params.photos || [])];
        ids[index] = id || null;
        if (ids.some(Boolean)) clip.params.photos = ids;
        else delete clip.params.photos;
      });
      app.player.requestRender();
    };
    const picker = select({
      value: current || '',
      options: [['',clip.template === 'el-frame-polaroid' ? 'Use layer underneath' : 'Original photo'], ...(missing ? [[current,'Missing photo']] : []),
        ...photos.map(m => [m.id,m.name])],
      onChange: choose,
    });
    picker.setAttribute('aria-label', label);
    const importPhoto = h('button.btn.small', { onclick: async () => {
      const paths = await window.native.importMedia();
      if (!paths?.length) return;
      const path = paths.find(file => mediaKind(file) === 'image');
      if (!path) { toast('Choose an image file.', 'err'); return; }
      const [photo] = await importPaths([path]);
      if (photo) await choose(photo.id);
    } }, 'Import photo…');
    const crop = clip.params.photoCrops?.[index];
    const setCrop = (key,value) => {
      const crops = [...(clip.params.photoCrops || [])];
      crops[index] = { ...crops[index], [key]: value };
      clip.params.photoCrops = crops;
    };
    const sliders = [['zoom','Zoom',100,400,100], ['x','Horizontal',0,100,50], ['y','Vertical',0,100,50]]
      .map(([key,name,min,max,base]) => slider({
        label:name, min, max, reset:base, unit:'%', value:(crop?.[key] ?? base/100)*100,
        ...live(v=>setCrop(key,v/100)),
      }));
    const cropPanel = h('details.template-photo-crop', { open:expanded.has(index), ontoggle:e => {
      if (!e.target.isConnected) return;
      if (e.target.open) expanded.add(index);
      else expanded.delete(index);
    } }, h('summary','Crop ' + label.toLowerCase()),
      h('div.hint','Zoom in, then position the photo inside the frame.'),
      ...sliders,
      crop ? h('button.btn.small', { onclick: () => edit(() => {
        const crops = [...clip.params.photoCrops];
        crops[index] = null;
        if (crops.some(Boolean)) clip.params.photoCrops = crops;
        else delete clip.params.photoCrops;
      }) }, 'Reset crop') : null);
    return [
      h('div.hint',label),
      h('div.row',picker,importPhoto),
      clip.template === 'el-frame-polaroid' && !current ? null : cropPanel,
    ];
  }))];
}

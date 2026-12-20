// Library-only media. Nothing here creates clips, changes a template or enters
// the timeline/export compositor. Keep category selection stable across search,
// Favorites and the same design's opener, caption and transition.
import { fileUrl } from '../util.js';
import { thumbs, images, playPath } from '../engine/media.js';

const subjects = {
  General: ['cascade', 'falls', 'lake', 'skyline', 'night', 'flight', 'waves', 'downtown'],
  Business: ['architecture', 'skyline', 'downtown'],
  Education: ['lecture', 'classroom', 'typing', 'workshop'],
  News: ['mic', 'studio', 'skyline', 'downtown', 'interview'],
  Interview: ['interview', 'studio', 'mic'],
  Social: ['studio', 'mic', 'typing', 'interview'],
  Gaming: ['keys', 'keyboard', 'typing'],
  Travel: ['canal', 'lake', 'coast', 'flight', 'waves'],
  Nature: ['cascade', 'falls', 'lake', 'flowers'],
  Technology: ['circuit', 'keyboard', 'typing'],
  Product: ['headset', 'keyboard', 'mic', 'guitar', 'pour'],
  Music: ['guitar', 'mic', 'headset'],
  Wedding: ['roses', 'reception', 'flowers'],
  Sports: ['running', 'hoop', 'lane', 'lanes'],
  Family: ['sand', 'puppy', 'coast', 'waves'],
  Food: ['berry', 'fruit', 'pour'],
  Art: ['paint', 'brushes'],
  Celebration: ['balloons', 'roses', 'reception', 'flowers'],
  'City life': ['downtown', 'night', 'skyline', 'architecture'],
};
export const shotNames = {
  lanes: 'Swim race', interview: 'Office interview', workshop: 'Science workshop', pour: 'Coffee close-up',
  typing: 'Typing', flowers: 'Garden in bloom',
  flight: 'Above the clouds', waves: 'Shore break', downtown: 'Downtown at night',
  cascade: 'Forest cascade', falls: 'Waterfall', lake: 'Mountain lake',
  skyline: 'San Francisco', architecture: 'Glass facade', night: 'City at night',
  lecture: 'Lecture hall', classroom: 'Classroom', mic: 'Microphone', studio: 'Radio studio',
  keys: 'Backlit keys', keyboard: 'Keyboard detail', canal: 'Venice', coast: 'Coastline',
  circuit: 'Circuit board', headset: 'Headphones', guitar: 'Guitar', roses: 'Roses',
  reception: 'Reception', running: 'Running track', lane: 'Lane markings', hoop: 'Basketball hoop',
  sand: 'Footprints', puppy: 'Puppy', berry: 'Strawberries', fruit: 'Mixed fruit',
  paint: 'Watercolors', brushes: 'Paintbrushes', balloons: 'Balloons',
};

// Specific subjects take priority over broader categories and styles.
const featured = {
  'ink-compass': ['Travel','lake'], 'ink-pin': ['Travel','canal'], 'ink-frame': ['City life','night'],
  'ink-verified': ['Business','architecture'], 'ink-meters': ['Music','mic'],
  'linen-weave': ['Art','paint'], 'pressed-metal': ['Product','headset'],
  'print-dots': ['Art','brushes'], 'lens-prism': ['Business','architecture'],
  'star-aperture': ['City life','night'], 'iris-falloff': ['Food','berry'],
  'ink-pointer': ['Education','classroom'], 'ink-oval': ['Art','brushes'], 'ink-trace': ['Travel','lake'],
  'film-halation': ['City life','night'], 'lens-streak': ['City life','night'],
  'negative-grain': ['Interview','interview'], 'cotton-stock': ['Art','brushes'],
  'chapter-soundings': ['Travel','coast'], 'credit-soundings': ['Travel','waves'],
  'chapter-matinee': ['Celebration','balloons'], 'credit-matinee': ['Celebration','reception'],
  'callout-nocturne': ['City life','night'], 'callout-ledger': ['Business','skyline'],
  'open-soundings': ['Travel','waves'], 'open-ledger': ['Business','architecture'],
  'open-nocturne': ['City life','downtown'], 'open-overprint': ['Art','paint'],
  'open-matinee': ['Celebration','balloons'],
  'open-index': ['Travel', 'waves'], 'open-briefing': ['Business', 'skyline'],
  'open-meridian': ['Travel', 'lake'], 'open-postcard': ['Family', 'coast'],
  'lt-location': ['Travel', 'canal'], 'fun-pixel': ['Gaming', 'keys'], 'lt-meridian': ['Travel', 'lake'],
  'edu-term': ['Education', 'lecture'], 'edu-steps': ['Education', 'typing'],
  'news-scores': ['Sports', 'running'], 'news-weather': ['Nature', 'lake'],
  'studio-wave': ['Music', 'mic'], 'studio-album': ['Family', 'sand'],
  'studio-candles': ['Celebration', 'balloons'], 'studio-ridge': ['Travel', 'lake'],
  food: ['Food', 'berry'], tropical: ['Travel', 'waves'], mountain: ['Travel', 'lake'],
  city: ['City life', 'downtown'], 'desert-rose': ['Travel', 'coast'],
  'call-sale': ['Product', 'headset'], 'pro-lesson': ['Education', 'lecture'],
  'open-elegant': ['Wedding', 'roses'], 'tr-meridian': ['Travel', 'lake'],
};
const families = {
  soundings: 'Travel', ledger: 'Business', nocturne: 'City life', overprint: 'Art', matinee: 'Celebration',
  index: 'Travel', baseline: 'Travel', briefing: 'Business',
  meridian: 'Travel', folio: 'Art', postcard: 'Family',
};
const styles = {
  Professional: 'Business', Cinematic: 'City life', Essential: 'General',
  Creative: 'Art', Playful: 'Family', Film: 'City life',
  Glitch: 'Gaming', 'Weather & Light': 'Nature', 'Food & Travel': 'Travel',
};
const rules = [
  [/social|subscribe|comment|notification|like[ &-]+share|swipe[ -]up|watch[ -]next|end[ -]?screen|follow[ -](?:me|for)/, 'Social'],
  [/interview|documentary/, 'Interview'],
  [/sport|marathon|athlet|basketball|stadium|scoreboard|soccer/, 'Sports'],
  [/birthday|party|confetti|balloon|celebrat/, 'Celebration'],
  [/recipe|food|kitchen|cook|delicious|fruit/, 'Food'],
  [/family|puppy|album|kids|pet |sticker text/, 'Family'],
  [/paint|ink bleed|brush|sketch|palette|comic/, 'Art'],
  [/lesson|quiz|classroom|teacher|education|tutorial|school|lecture|chalk|agenda/, 'Education'],
  [/news|bulletin|broadcast|reporter|headline/, 'News'],
  [/gaming|esports|pixel game|arcade|level up|gameplay/, 'Gaming'],
  [/podcast|studio-wave|soundcheck|guitar|music|record sleeve|after hours|retro 80s/, 'Music'],
  [/wedding|elegant|romance|rose|bridal/, 'Wedding'],
  [/travel|location|journey|vlog|island|flight|passport|map pin|mountain/, 'Travel'],
  [/product|promo|sale|headphone|shop/, 'Product'],
  [/business|company|corporate|revenue|market|finance|quarter|chart|brand/, 'Business'],
  [/hacker|technology|code rain|digital|computer|keyboard/, 'Technology'],
  [/night|urban|city|neon|street/, 'City life'],
  [/forest|waterfall|nature|water|leaf|rain|snow|sunset/, 'Nature'],
];

export function previewSubject(item) {
  const { id, cat, name } = item;
  if (Object.hasOwn(featured, id)) return featured[id][0];
  if (Object.hasOwn(subjects, cat)) return cat;
  const family = families[id.split('-').at(-1)];
  if (family) return family;
  const label = (id + ' ' + (name || '')).toLowerCase();
  return rules.find(([pattern]) => pattern.test(label))?.[1] || styles[cat] || 'General';
}

const movies = new Set(['cascade', 'falls', 'lake', 'downtown', 'flight', 'waves', 'typing', 'flowers', 'lanes', 'interview', 'workshop', 'pour']);
const posters = new Map();
const sheets = new Map();
function image(name) {
  const img = new Image();
  img.src = new URL(`../../img/previews/${name}.jpg`, import.meta.url).href;
  return img;
}
for (const id of new Set(Object.values(subjects).flat())) posters.set(id, image(id));
export const postersReady = Promise.allSettled([...posters.values()].map(img => img.decode()));

function frameCanvas() {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 180;
  return c;
}

function sample(id, time) {
  const poster = posters.get(id);
  const fallback = poster?.naturalWidth ? poster : [...posters.values()].find(img => img.naturalWidth);
  if (time == null || !movies.has(id)) return fallback;
  // A sheet holds 100 frames. Keep only the two most recently used shots.
  let shot = sheets.get(id);
  if (shot) sheets.delete(id);
  else shot = { sheet: image(id + '-motion'), frame: frameCanvas(), last: -1 };
  sheets.set(id, shot);
  if (sheets.size > 2) sheets.delete(sheets.keys().next().value);
  // WebKit can expose dimensions while the JPEG is still loading. Do not
  // cache an empty canvas for that frame.
  if (!shot.sheet.complete || !shot.sheet.naturalWidth) return fallback;
  const n = Math.floor(time * 20) % 100;
  if (n !== shot.last) {
    shot.frame.getContext('2d').drawImage(shot.sheet, n%10*320, Math.floor(n/10)*180, 320,180,0,0,320,180);
    shot.last = n;
  }
  return shot.frame;
}

export const previewThemes = Object.keys(subjects);
export const shotsFor = theme => subjects[theme] || [];
export const motionShot = id => movies.has(id);
export function samplePair(item, choice = 'auto', shot = '') {
  const theme = choice === 'auto' ? previewSubject(item) : choice;
  const pool = subjects[theme] || subjects.General;
  // Hold an explicitly chosen reference constant when comparing effects.
  const hash = [...item.id].reduce((n,c) => (n*31+c.charCodeAt(0)) >>> 0, 0);
  const preferred = choice === 'auto' ? featured[item.id]?.[1] : shot;
  const i = pool.includes(preferred) ? pool.indexOf(preferred) : hash % pool.length;
  return [pool[i], pool[(i+1)%pool.length]];
}

export function previewFrame(pair, side, time, nativeSize = false) {
  const ref = pair[side];
  return typeof ref === 'string' ? sample(ref,time) : ref.frame(time, nativeSize) || sample('lake',time);
}

let hoverSerial = 0;
// One cropped poster per selected media item. On hover a separate muted
// video plays without moving the timeline playhead or touching player entries.
export function projectSample(media) {
  const canvas = frameCanvas();
  const ctx = canvas.getContext('2d');
  const poster = images.get(media.id) || new Image();
  if (!poster.src && thumbs.has(media.id)) poster.src = thumbs.get(media.id);
  if (!poster.src && media.type === 'image') poster.src = fileUrl(playPath(media));
  let video, last, stream;
  // Some webviews can decode the poster but never advance an offscreen video.
  // Request at most one small silent frame at a time, only while hovered.
  function advance(now) {
    if (!window.native.decodeFrame || !media.width || !media.height) return;
    const slot = stream ||= { id:'hover-' + (++hoverSerial), start:now, index:-1 };
    const rate = 15;
    const index = Math.floor((now-slot.start)*rate/1000) % Math.max(1,Math.floor((media.duration || 5)*rate));
    if (slot.pending || slot.failed || slot.index === index) return;
    const scale = Math.min(1, 640 / Math.max(media.width,media.height));
    const width = Math.max(1,Math.round(media.width*scale)), height = Math.max(1,Math.round(media.height*scale));
    slot.pending = true;
    slot.index = index;
    window.native.decodeFrame({id:slot.id,path:playPath(media),width,height,index,rate,time:index/rate})
      .then(pixels => {
        if (slot !== stream) return;
        if (!slot.cv) {
          slot.cv = document.createElement('canvas');
          slot.cv.width = width; slot.cv.height = height;
        }
        slot.cv.getContext('2d').putImageData(pixels,0,0);
      }).catch(() => { slot.failed = true; }).finally(() => {
        slot.pending = false;
        if (slot !== stream) window.native.decodeClose(slot.id).catch(console.warn);
      });
  }
  return {
    ready: poster.src ? poster.decode().catch(() => {}) : Promise.resolve(),
    frame(time, nativeSize) {
      if (time != null && media.type === 'video' && !video) advance(performance.now());
      if (time != null && media.type === 'video' && !video && (!stream || stream.failed)) {
        video = document.createElement('video');
        video.muted = true; video.loop = true; video.playsInline = true;
        video.src = fileUrl(playPath(media));
        video.play().catch(() => {});
      }
      const src = time == null ? poster : (video?.readyState >= 2 ? video : stream?.cv || poster);
      const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
      if (!w || !h) return null;
      if (nativeSize) return src;
      if (last !== src || src !== poster) {
        const scale = Math.max(320/w,180/h);
        ctx.clearRect(0,0,320,180);
        ctx.drawImage(src,(320-w*scale)/2,(180-h*scale)/2,w*scale,h*scale);
        last = src;
      }
      return canvas;
    },
    stop() {
      if (stream && !stream.pending) window.native.decodeClose(stream.id).catch(console.warn);
      stream = null;
      last = null;
      if (!video) return;
      video.pause();
      const url = video.src;
      video.removeAttribute('src');
      video.load();
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      video = null;
    },
  };
}

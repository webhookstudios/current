import { clamp } from '../util.js';
import { store } from '../state.js';

const originalPhotos = {
  highway: 'Open highway',
  alpine: 'Sunlit peaks',
  dusk: 'Mountain dusk',
  flight: 'Above the clouds',
  shore: 'Tropical coast',
  venice: 'Venice canal',
  city: 'City after dark',
  downtown: 'Downtown lights',
};

const expandedPhotos = {
  'architecture': 'Glass Office Towers',
  'skyline': 'City Panorama',
  'lecture': 'Lecture Hall',
  'classroom': 'Classroom Interior',
  'studio': 'Recording Studio',
  'headset': 'Headphones',
  'roses': 'Red Rose Bouquet',
  'night': 'Midtown at Night',
  'running': 'Running Track',
  'lane': 'Track Lane Markings',
  'hoop': 'Outdoor Basketball Hoop',
  'berry': 'Bowl of Strawberries',
  'sand': 'Footprints in Sand',
  'puppy': 'Puppy in the Grass',
  'guitar': 'Guitar Strings',
  'circuit': 'Circuit Board',
  'brushes': 'Paintbrushes',
  'paint': 'Watercolor Palette',
  'reception': 'Reception Table',
  'mic': 'Studio Microphone',
  'frost': 'Frost on Glass',
  'keyboard': 'Mechanical Keyboard',
};
export const scenePhotos = { ...originalPhotos, ...expandedPhotos };

// Start-screen and legacy artwork is ready immediately. The new high-resolution
// backgrounds decode only as they are needed in the library or on the timeline.
const starterStills = { 'starter-balloons':'balloons', 'starter-headset':'headset', 'starter-paint':'paint' };
const initialPaths = [
  ...Object.keys(originalPhotos).map(id => [id,'scenes/'+id]),
  ...Object.entries(starterStills).map(([id,file]) => [id,'previews/'+file]),
];
const paths = new Map([
  ...initialPaths,
  ...Object.keys(expandedPhotos).map(id => [id,'scenes/expanded/'+id]),
]);
const images = new Map();

function scenePhoto(id) {
  if (!paths.has(id)) return null;
  if (!images.has(id)) {
    const image = new Image();
    image.src = new URL('../../img/' + paths.get(id) + '.jpg', import.meta.url).href;
    if (Object.hasOwn(expandedPhotos,id)) {
      image.addEventListener('load', () => store.emit('scene-photo',id), { once:true });
    }
    images.set(id,image);
  }
  return images.get(id);
}

export const scenePhotosReady = Promise.allSettled(initialPaths.map(([id])=>scenePhoto(id).decode()));
export async function warmScenePhoto(id) {
  const image = scenePhoto(id);
  if (image && !image.naturalWidth) await image.decode();
}

export function drawScenePhoto(ctx, id, x, y, width, height, zoom = 1, replacement, crop) {
  const photo = replacement?.naturalWidth ? replacement : scenePhoto(id);
  if (!photo?.naturalWidth) return;
  const scale = Math.max(width / photo.naturalWidth, height / photo.naturalHeight) * zoom * (crop?.zoom ?? 1);
  const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.drawImage(photo, x + (width - w) * (crop?.x ?? .5), y + (height - h) * (crop?.y ?? .5), w, h);
  ctx.restore();
}

export function photoBackground(id) {
  return (ctx, S) => {
    ctx.fillStyle = '#151c23';
    ctx.fillRect(0, 0, S.W, S.H);
    drawScenePhoto(ctx, id, 0, 0, S.W, S.H, 1.02 + 0.055 * clamp(S.t / S.d), S.photos?.[0], S.params?.photoCrops?.[0]);
    if (!S.photoShade) return;
    ctx.fillStyle = 'rgba(9,14,20,0.38)';
    ctx.fillRect(0, 0, S.W, S.H);
    if (['city', 'downtown', 'shore', 'dusk'].includes(id)) {
      // Keep bright highlights away from centered titles and their subtitles.
      const shade = ctx.createLinearGradient(0, 0, 0, S.H);
      shade.addColorStop(0.18, 'transparent');
      shade.addColorStop(0.58, 'rgba(9,14,20,0.44)');
      shade.addColorStop(0.87, 'transparent');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, S.W, S.H);
    }
  };
}

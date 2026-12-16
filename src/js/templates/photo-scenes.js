import { clamp } from '../util.js';

export const scenePhotos = {
  highway: 'Open highway',
  alpine: 'Sunlit peaks',
  dusk: 'Mountain dusk',
  flight: 'Above the clouds',
  shore: 'Tropical coast',
  venice: 'Venice canal',
  city: 'City after dark',
  downtown: 'Downtown lights',
};

const images = new Map(Object.keys(scenePhotos).map(id => {
  const image = new Image();
  image.src = new URL('../../img/scenes/' + id + '.jpg', import.meta.url).href;
  return [id, image];
}));
export const scenePhotosReady = Promise.allSettled([...images.values()].map(image => image.decode()));

export function drawScenePhoto(ctx, id, x, y, width, height, zoom = 1) {
  const photo = images.get(id);
  if (!photo?.naturalWidth) return;
  const scale = Math.max(width / photo.naturalWidth, height / photo.naturalHeight) * zoom;
  const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.drawImage(photo, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.restore();
}

export function photoBackground(id) {
  return (ctx, S) => {
    ctx.fillStyle = '#151c23';
    ctx.fillRect(0, 0, S.W, S.H);
    drawScenePhoto(ctx, id, 0, 0, S.W, S.H, 1.02 + 0.055 * clamp(S.t / S.d));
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

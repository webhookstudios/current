import { land } from './atlas-land.js';

const europe = [[-.13,51.5],[2.35,48.86],[4.35,50.85],[13.4,52.52],[14.44,50.08],[16.37,48.2]];
const flight = [[-.13,51.5],[139.69,35.68]];
const cache = new Map();
let borders;

export function stopsFor(params, fold, reverse) {
  const points = params?.route;
  if (Array.isArray(points) && points.length >= 2 &&
      points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
        Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)) return points;
  const defaults = fold ? europe : flight;
  return reverse ? [...defaults].reverse() : defaults;
}

// Unwrap each leg along the short side of the globe, including Pacific crossings.
export function projection(points, fold) {
  let last = points[0][0];
  const xs = points.map(([lon]) => {
    last = lon + 360 * Math.round((last - lon) / 360);
    return last;
  });
  const ys = points.map(p => p[1]);
  const west = Math.min(...xs), east = Math.max(...xs);
  const south = Math.min(...ys), north = Math.max(...ys);
  const scale = Math.min(54, 1320 / (east-west || .01), (fold ? 620 : 440) / (north-south || .01));
  const left = 960 - (west+east)*scale/2;
  const top = (fold ? 480 : 580) + (north+south)*scale/2;
  return { left, top, scale, positions: xs.map((x,i) => [(left+x*scale)/1920,(top-ys[i]*scale)/960]) };
}

export function mapImage(fold, {left, top, scale}) {
  const key = [fold,left,top,scale].join('/');
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 1920; canvas.height = 960;
  const c = canvas.getContext('2d');
  c.fillStyle = fold ? '#a4cfd0' : '#102739';
  c.fillRect(0,0,1920,960);
  borders ||= new Path2D(land);
  const step = scale > 20 ? 5 : scale > 8 ? 10 : 30;
  for (let lon = 360*Math.ceil((-left/scale-180)/360); lon <= (1920-left)/scale+180; lon+=360) {
    c.setTransform(scale,0,0,scale,left+lon*scale,top);
    c.fillStyle = fold ? '#fff1cc' : '#305867';
    c.fill(borders);
    c.strokeStyle = fold ? '#9e916d' : '#59828a';
    c.lineWidth = 1.7/scale;
    c.stroke(borders);
    c.strokeStyle = fold ? '#58472830' : '#d6fffa24';
    c.beginPath();
    for(let i=-180;i<180;i+=step) {c.moveTo(i,-90);c.lineTo(i,90);}
    for(let j=-90;j<=90;j+=step) {c.moveTo(-180,j);c.lineTo(180,j);}
    c.stroke();
  }
  if (cache.size >= 4) cache.delete(cache.keys().next().value);
  cache.set(key,canvas);
  return canvas;
}

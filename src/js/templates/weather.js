// Keep the five original tokens in texts[12] so existing timelines and scripts work.
import { glyph } from './scenekit.js';

export const conditions = [
  ['sun', 'Sunny'], ['partly', 'Partly cloudy'], ['cloud', 'Cloudy'],
  ['rain', 'Rain'], ['storm', 'Thunderstorms'], ['snow', 'Snow'],
  ['fog', 'Fog'], ['wind', 'Windy'], ['night', 'Clear night'],
];

export function forecastDays(value = '') {
  const tokens = value.trim().toLowerCase().split(/[\s,]+/);
  return Array.from({length: 5}, (_, i) => {
    const word = tokens[i] || '';
    if (/part|mix/.test(word)) return 'partly';
    if (/thunder|storm|bolt/.test(word)) return 'storm';
    if (/snow|flurr/.test(word)) return 'snow';
    if (/rain|shower/.test(word)) return 'rain';
    if (/fog|mist/.test(word)) return 'fog';
    if (/wind/.test(word)) return 'wind';
    if (/cloud|grey|gray|overcast/.test(word)) return 'cloud';
    return /night|moon/.test(word) ? 'night' : 'sun';
  });
}

export function weatherIcon(c, kind, x, y, r, ink = '#e7f6ff', gold = '#ffcf57') {
  if (!(r > 0)) return;
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.lineCap = 'round';
  c.strokeStyle = c.fillStyle = ink;
  c.lineWidth = .09;
  if (kind === 'sun' || kind === 'partly') {
    glyph(c, 'sun', kind === 'sun' ? 0 : .33, kind === 'sun' ? 0 : -.31,
      kind === 'sun' ? 1 : .65, gold, 1, .01);
  }
  if (kind === 'night') {
    // A filled crescent leaves the forecast card underneath intact.
    c.fillStyle = gold;
    c.beginPath();
    c.arc(0, 0, .72, 0, -Math.PI / 2);
    c.bezierCurveTo(-.21, -.12, .12, .21, .72, 0);
    c.fill();
  } else if (kind === 'wind' || kind === 'fog') {
    for (let i = -1; i <= 1; i++) {
      const end = i === 0 ? .58 : .26, yy = i * .46;
      c.beginPath();
      c.moveTo(-end - .23, yy);
      c.lineTo(end, yy);
      if (kind === 'wind') c.arc(end, yy - .15, .15, Math.PI / 2, -Math.PI, true);
      c.stroke();
    }
  } else if (kind !== 'sun') {
    const wet = ['snow', 'rain', 'storm'].includes(kind);
    glyph(c, kind === 'rain' ? 'rain' : 'cloud', kind === 'partly' ? -.13 : 0,
      wet ? -.17 : .18, 1, ink, 1, .01);
    if (kind === 'storm') glyph(c, 'bolt', 0, .42, .56, gold, 1, .01);
    if (kind === 'snow') {
      c.lineWidth = .05;
      for (const dx of [-.42, 0, .42]) {
        c.save();
        c.translate(dx, dx ? .46 : .63);
        for (let i = 0; i < 3; i++) {
          c.rotate(Math.PI / 3);
          c.beginPath(); c.moveTo(0, -.15); c.lineTo(0, .15); c.stroke();
        }
        c.restore();
      }
    }
  }
  c.restore();
}

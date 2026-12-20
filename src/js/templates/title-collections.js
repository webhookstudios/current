import { SIGNATURE_TITLES } from './signature-titles.js';
// Matched opener and lower third pairs. Keep the original template IDs intact
// so a saved timeline never silently takes on a new design.
import { animText, line, growRect, inout, measure, phase } from './textfx.js';
import { wrap } from './scenekit.js';

export const COLLECTION_TITLES = [...SIGNATURE_TITLES];

function pair(cat, id, name, font, colors, opener, lower, design) {
  for (const isLower of [false, true]) {
    const role = isLower ? 'Lower Thirds' : 'Openers';
    COLLECTION_TITLES.push({
      cat, role, id: (isLower ? 'lt-' : 'open-') + id,
      name: name + (isLower ? ' Lower Third' : ' Opener'),
      font, colors: [...colors], texts: isLower ? lower : opener, dur: 5,
      draw(ctx, S) {
        const { W, H, u, d } = S;
        const x = W * 0.08, y = H * (isLower ? 0.79 : 0.5);
        const beat = Math.min(1, d / 2);
        const enter = inout(S, 0, 0.52 * beat, 0.35 * beat);
        const color = i => S.colors[i] || colors[i];
        // Keep both text pieces selectable even before the delayed reveal.
        const text = (index, left, dy, size, options = {}) => {
          const label = String(S.texts[index] ?? '').replace(/\s+/g, ' ').trim();
          animText(ctx, S, label, left, y + dy * u, {
            font, size, weight: 700, color: color(index), align: 'left',
            maxWidth: 0.84, shadow: { blur: 12, y: 3 },
            anim: 'mask', stagger: 0, ...options,
            delay: (options.delay ?? index * 0.14) * beat,
            inDur: (options.inDur ?? 0.56) * beat, outDur: 0.36 * beat,
          });
        };
        design({ ctx, W, x, y, u, enter, color, text, lower: isLower });
      },
    });
  }
}

// A quiet alternative to Simple Fade and Underline.
pair('Essential', 'baseline', 'Baseline', 'Inter', ['#ffffff', '#e0edf0'],
  ['Along the coast', 'FIELD NOTES   /   04'], ['Ella James', 'Field producer'],
  ({ text, x, W, lower }) => {
    const align = lower ? 'left' : 'center', anchor = lower ? x : W / 2;
    text(0, anchor, lower ? -22 : 28, lower ? 66 : 112, { align, anim: 'fade', weight: 700 });
    text(1, anchor, lower ? 48 : -76, lower ? 44 : 40, { align, anim: 'up', weight: 400, spacing: lower ? 0.02 : 0.17 });
  });

// A restrained interview strap with a timed leading rule.
pair('Professional', 'briefing', 'Briefing', 'Inter', ['#ffffff', '#bceae9', '#122437', '#4cd2c3'],
  ['Water security', 'RESEARCH BRIEF   /   06'], ['Dr. Maya Chen', 'Coastal hydrologist'],
  ({ ctx, x, y, W, u, text, color, enter, lower }) => {
    const width = Math.min(W * 0.84, (lower ? 800 : 1120) * u);
    const height = (lower ? 202 : 270) * u;
    growRect(ctx, x, y - height / 2, width, height, enter, 'l', color(2));
    growRect(ctx, x, y - height / 2, 9 * u, height, enter, 'd', color(3));
    const left = x + 48 * u, maxWidth = (width - 90 * u) / W;
    text(0, left, lower ? -30 : 28, lower ? 64 : 103, { maxWidth, delay: 0.28, shadow: null });
    text(1, left, lower ? 40 : -65, 42, { maxWidth, delay: 0.36, weight: 400, spacing: lower ? 0 : 0.09, shadow: null });
  });

pair('Cinematic', 'meridian', 'Meridian', 'Playfair Display', ['#fff8e9', '#f3deb6'],
  ['Still Waters', 'A FILM BY NOA LANE'], ['Pangong Tso', 'LADAKH   /   4,225 M'],
  ({ x, W, text, lower }) => {
    const left = lower ? x : W / 2, align = lower ? 'left' : 'center';
    text(0, left, -22, lower ? 84 : 156, { align, anim: 'fade', weight: 400, inDur: 1.12 });
    text(1, left, lower ? 64 : 112, 40, { align, font: 'Inter', weight: 400, anim: 'fade', spacing: 0.22, delay: 0.45, inDur: 0.9 });
  });

pair('Creative', 'folio', 'Folio', 'Anton', ['#fffced', '#faff70'],
  ['LOW TIDE', '01   /   THE SHORE'], ['NORA PARK', 'ART DIRECTION'],
  ({ ctx, x, y, W, u, text, color, enter, lower }) => {
    const dy = lower ? -34 : -56;
    text(0, x, dy, lower ? 106 : 218, { weight: 400, upper: true });
    const rule = (lower ? 88 : 150) * u, baseline = y + (lower ? 60 : 116) * u;
    line(ctx, x, baseline, x + rule, baseline, enter, color(1), 7 * u);
    text(1, x + rule + 26 * u, lower ? 60 : 116, 44, { font: 'Space Grotesk', spacing: 0.09, maxWidth: 0.84 - (rule + 26 * u) / W, anim: 'up' });
  });

pair('Playful', 'postcard', 'Postcard', 'Caveat', ['#ffed91', '#ffffff'],
  ['Out of office', 'A WEEKEND AWAY'], ['Jamie Lee', 'TRAIL GUIDE'],
  ({ x, W, text, lower }) => {
    const left = lower ? x : W / 2, align = lower ? 'left' : 'center';
    text(0, left, -32, lower ? 112 : 184, { align, anim: 'pop', stagger: 0, inDur: 0.48 });
    text(1, left, lower ? 68 : 110, 41, { align, font: 'Montserrat', spacing: 0.15, anim: 'up', delay: 0.38 });
  });

// Index uses a warm paper field, a short registration mark and flush-left type.
pair('Essential', 'index', 'Index', 'Space Grotesk', ['#192525', '#a3351a', '#faf4e7'],
  ['Changing tides', 'FIELD NOTES    /    04'], ['Ella James', 'Field producer'],
  ({ ctx, W, x, y, u, text, color, enter, lower }) => {
    const w = Math.min(W * 0.84, (lower ? 754 : 1420) * u);
    const h = (lower ? 194 : 380) * u;
    const inset = (lower ? 40 : 68) * u;
    const maxWidth = (w - 2 * inset) / W;
    growRect(ctx, x, y - h/2, w, h, enter, 'l', color(2));
    growRect(ctx, x, y - h/2, inset, 14*u, enter, 'l', color(1));
    text(1, x + inset, lower ? 39 : -98, lower ? 39 : 40, {
      font: 'Inter', weight: 700, spacing: lower ? 0.01 : 0.12, shadow: null, maxWidth, delay: lower ? 0.4 : 0.28,
    });
    text(0, x + inset, lower ? -29 : 42, lower ? 68 : 148, { maxWidth, delay: 0.33, shadow: null });
  });

// The two-line cards use the same type and palette as their opener. The
// caption is a real Subtitles entry for transcription and bulk style changes.
const families = [
  ['index', 'Index', 'The shoreline', 'North inlet', 'The tide is coming in.', 'Field notes', 'Read the next story', '#faf4e7'],
  ['baseline', 'Baseline', 'The shoreline', 'North inlet', 'The tide is coming in.', 'Field notes', 'Read the next story', '#131c20'],
  ['briefing', 'Briefing', 'Water quality', 'Sampling site B', 'We tested the water at eight sites.', 'Research team', 'Explore the data', '#122437'],
  ['meridian', 'Meridian', 'The Crossing', 'Eastern shore', 'We crossed the lake before dawn.', 'Still Waters', 'Filmed on location', '#161410'],
  ['folio', 'Folio', 'THE SWELL', 'HIGH WATER', 'The swell arrives in sets.', 'LOW TIDE', 'NEXT ISSUE', '#171820'],
  ['postcard', 'Postcard', 'The long way home', 'Our campsite', 'We stayed until the stars came out.', 'Weekend crew', 'See you out there', '#172b34'],
];

for (const [id, name, chapter, point, sentence, production, farewell, ink] of families) {
  const base = COLLECTION_TITLES.find(t => t.id === 'open-' + id);
  const index = id === 'index';
  const pro = id === 'briefing', film = id === 'meridian', bold = id === 'folio', hand = id === 'postcard';
  const accent = pro ? base.colors[3] : hand ? base.colors[0] : base.colors[1];
  const align = index || pro || bold ? 'left' : 'center';
  const body = bold ? 'Space Grotesk' : hand ? 'Montserrat' : 'Inter';
  const cards = [
    ['chapter', 'Chapter Cards', 'Chapter', [chapter, film ? 'PART II' : 'CHAPTER 02']],
    ['callout', 'Callouts', 'Callout', [point, pro ? 'SAMPLE  08' : 'POINT  03']],
    ['credit', 'End Credits', 'Credits', [production, 'Director', 'Noa Lane', 'Photography', 'Ari Wells']],
    ['outro', 'Outros', 'Outro', [farewell, film ? 'A NOA LANE FILM' : hand ? 'WITH LOVE, JAMIE' : pro ? 'COASTAL RESEARCH GROUP' : bold ? 'ON PRESS THIS AUTUMN' : 'FIELD NOTES   /   05']],
  ];
  for (const [kind, role, label, texts] of cards) {
    const credit = kind === 'credit', note = kind === 'callout', outro = kind === 'outro';
    COLLECTION_TITLES.push({
      id: kind + '-' + id, cat: base.cat, role, name: name + ' ' + label,
      font: base.font, colors: [base.colors[0], accent, ink], texts, dur: credit ? 7 : 4,
      draw(ctx, S) {
        const { W, H, u, d, colors: [fg, mark, bg] } = S;
        const beat = Math.min(1, d / 2.5);
        const k = inout(S, 0, 0.48 * beat, 0.42 * beat);
        const mid = H / 2;
        const left = W * 0.085;
        const anchor = align === 'left' ? left : W / 2;
        const main = { font: base.font, weight: film || bold ? 400 : 700, color: fg,
          anim: film ? 'fade' : hand ? 'up' : 'mask', inDur: film ? 1.1 : 0.58 };
        const small = { font: body, weight: 700, color: mark, spacing: 0.13, upper: true, anim: 'fade' };
        function type(i, x, y, size, delay, o) {
          const value = String(S.texts[i] ?? '').trim().replace(/\s+/g, ' ');
          animText(ctx, S, value, x, y, { size, align, maxWidth: 0.82, stagger: 0,
            ...o, inDur: (o.inDur || 0.46) * beat, outDur: 0.35 * beat, delay: delay * beat });
        }
        if (note) {
          // The leader and label can be independently positioned on the subject.
          const w = Math.min(620 * u, W * 0.59), y = H * 0.33;
          const edge = left + w, end = W * 0.79;
          line(ctx, edge, y, end, y + 145 * u, k, mark, 4 * u);
          growRect(ctx, end - 9*u, y + 136*u, 18*u, 18*u, k, 'c', mark, 9*u);
          growRect(ctx, left, y - 90*u, w, 180*u, k, 'l', bg, hand ? 36*u : 0, 0.94);
          const fit = { align: 'left', maxWidth: (w - 68*u) / W };
          type(1, left + 34*u, y - 39*u, 30, 0.19, { ...small, ...fit });
          type(0, left + 34*u, y + 24*u, hand ? 78 : 60, 0.25, { ...main, ...fit });
          return;
        }
        if (credit || outro || pro || index) {
          // A backdrop within the title, so a chapter can also stand on its own.
          growRect(ctx, 0, 0, W, H, 1, 'c', bg, 0, k * (credit || index ? 1 : 0.91));
        }
        if (credit) {
          type(0, anchor, mid - 235*u, hand ? 130 : 102, 0.12, main);
          const start = align === 'left' ? left : anchor - 54*u;
          line(ctx, start, mid - 134*u, start + 108*u, mid - 134*u, k, mark, bold ? 10*u : 3*u);
          for (let j = 0; j < 2; j++) {
            const y = mid + (j * 172 - 45) * u;
            type(1 + 2*j, anchor, y, 34, 0.32 + j*0.18, small);
            type(2 + 2*j, anchor, y + 70*u, 62, 0.41 + j*0.18, { font: film ? base.font : body, weight: 400, color: fg, anim: 'up' });
          }
          return;
        }
        const size = hand ? 164 : bold ? 194 : film ? 144 : 112;
        const shadow = outro || pro || index ? null : { blur: 14, y: 3 };
        const offset = (size / 2 + (index ? 84 : 54)) * u;
        if (index) {
          const yy = mid + (outro ? 86 : -86)*u;
          line(ctx, left, yy, W-left, yy, k, fg, 2*u);
          growRect(ctx, left, yy-6*u, 72*u, 12*u, k, 'l', mark);
        }
        if (pro || bold) {
          const y = mid + (outro ? offset : -offset);
          line(ctx, left, y, left + 104*u, y, k, mark, 8*u);
        }
        if (hand) {
          const y = mid + (outro ? 88 : 108)*u;
          line(ctx, anchor - 118*u, y, anchor + 118*u, y - 12*u, k, mark, 5*u);
        }
        const indent = pro || bold ? 138*u : 0;
        type(1, anchor + indent, mid + (outro ? offset : -offset), 40, outro ? 0.5 : 0.08,
          { ...small, shadow, maxWidth: 0.82 - indent/W });
        type(0, anchor, mid, size, outro ? 0.09 : 0.26, { ...main, shadow });
      },
    });
  }

  COLLECTION_TITLES.push({
    id: 'sub-' + id, name: name + ' Caption', cat: 'Subtitles', role: base.cat,
    texts: [sentence], colors: [index ? base.colors[0] : bold ? ink : '#ffffff', bold ? accent : ink, accent],
    font: body, dur: 3,
    draw(ctx, S) {
      const { W, H, u, d, colors } = S;
      const fade = Math.min(0.12, d / 4);
      const a = phase(S, fade, fade).vis;
      const style = { font: body, weight: film ? 400 : 700, size: 52, lineHeight: 1.23 };
      const text = String(S.texts[0] ?? '').split('\n').map(s => wrap(ctx, S, s, body, style.weight, style.size, 0.78)).join('\n');
      const m = measure(ctx, S, text, style);
      const fit = Math.min(1, W * 0.8 / Math.max(m.w, 1), H * 0.32 / Math.max(m.h, 1));
      const w = Math.min(0.88 * W, m.w * fit + 68*u), h = m.h * fit + 32*u;
      const x = (W - w)/2, y = H * 0.91 - h;
      growRect(ctx, x, y, w, h, 1, 'c', colors[1], hand ? 32*u : 4*u, a * (film ? 0.76 : 0.94));
      if (pro || index) growRect(ctx, x, y, 8*u, h, 1, 'l', colors[2], 0, a);
      if (hand) line(ctx, W/2 - 48*u, y + h, W/2 + 48*u, y + h, a, colors[2], 5*u);
      animText(ctx, S, text, W/2, y + h/2, { ...style, size: style.size * fit, color: colors[0],
        maxWidth: 0.8, anim: 'fade', inDur: fade, outDur: fade });
    },
  });
}

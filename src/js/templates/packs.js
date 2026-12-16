// Sequences: intros, outros and mid-rolls, as ready-made stacks of separate clips (background, titles,
// stickers, sound).
// Each layer becomes its own clip, so text can be edited and every piece moved or resized.
// Layers are listed bottom to top. Layer: [kind, templateId, opts]
//   kind: 'background' | 'title' | 'element' | 'audio'   (audio = library sound id)
//   opts: { at, dur, x, y, scale, texts, colors, params }

import { SEQ_PACKS, SECTION_CATS } from './sequences.js';
import { STARTER_PACKS } from './projects.js';

const P = [];
// role: where + puts it. 'intro' at the start, 'outro' at the end, 'mid' at the playhead.
const roleOf = (cat) => (cat === 'Intros' ? 'intro' : cat === 'Outros' ? 'outro' : 'mid');
const pack = (cat, id, name, dur, layers, role = roleOf(cat)) => P.push({ id, name, cat, dur, role, layers: layers.map(([kind, tid, o = {}]) => ({ kind, id: tid, ...o })) });
const intro = (id, name, dur, layers) => pack('Intros', `intro-${id}`, name, dur, layers);
const outro = (id, name, dur, layers) => pack('Outros', `outro-${id}`, name, dur, layers);

// ---------------- Intros ----------------
intro('schoolhouse', 'Chalk Lesson', 5, [['background','bg-blackboard'], ['title','chalk-lesson', { colors: ['#fffbed','#ffe178','#9cf2d8'] }]]);
outro('schoolhouse', 'Class Dismissed · Chalk', 5, [['background','bg-blackboard'], ['title','chalk-lesson', { texts: ['Thanks for learning!','Class dismissed'], colors: ['#fffbed','#ffe178','#9cf2d8'] }]]);
// Professional: calm openers for lessons and company videos, each with a matching outro below.
intro('pro-block', 'Block Reveal', 5, [['background', 'bg-white', { colors: ['#f3efe6'] }], ['title', 'pro-block'], ['audio', 'sfx-swipe', { at: 0.45 }]]);
intro('pro-lesson', 'Lesson Opener', 5, [['background', 'bg-navy', { colors: ['#0f1e36'] }], ['title', 'pro-lesson'], ['audio', 'sfx-swipe', { at: 0.2 }]]);
intro('pro-panel', 'Side Panel', 5, [['background', 'bg-white', { colors: ['#f4f6f9'] }], ['title', 'pro-panel'], ['audio', 'sfx-swipe']]);
intro('pro-frame', 'Line Frame', 5, [['background', 'bg-charcoal', { colors: ['#15181d'] }], ['title', 'pro-frame']]);
intro('pro-bands', 'Bold Bands', 5, [['background', 'bg-black', { colors: ['#0e1116'] }], ['title', 'pro-bands'], ['audio', 'sfx-whoosh', { at: 0.05 }]]);
intro('pro-chart', 'Chart Rise', 5, [['background', 'bg-black', { colors: ['#111827'] }], ['title', 'pro-chart'], ['audio', 'sfx-whoosh', { at: 0.15 }]]);
intro('pro-number', 'Chapter Number', 5, [['background', 'bg-white', { colors: ['#faf3e3'] }], ['title', 'chapter-book'], ['audio', 'sfx-swipe', { at: 0.35 }]]);
intro('pro-number-classic', 'Chapter Number · Classic', 5, [['background', 'bg-charcoal', { colors: ['#18181b'] }], ['title', 'pro-number'], ['audio', 'sfx-swipe', { at: 0.35 }]]);
intro('pro-monogram', 'Monogram', 5, [['background', 'bg-white'], ['title', 'pro-monogram'], ['audio', 'sfx-pop', { at: 0.1 }]]);
intro('pro-shutter', 'Shutter', 5, [['background', 'bg-white', { colors: ['#fdf6e3'] }], ['title', 'pro-shutter'], ['audio', 'sfx-swipe', { at: 0.35 }]]);
// Charts in the vein of Chart Rise (scenes in seq-charts.js), each with a matching outro.
SEQ_PACKS.filter(([c]) => c === 'Intros').forEach((a) => pack(...a));
intro('neon', 'After Hours', 5, [['background', 'bg-sleeve'], ['title', 'open-retro'], ['audio', 'sfx-whoosh']]);
intro('cinematic', 'Cinematic Opener', 6, [['background', 'bg-stars'], ['title', 'open-cinematic'], ['element', 'el-frame-bars'], ['audio', 'sfx-boom', { at: 0.2 }]]);
intro('vlog', 'Vlog Journal', 5, [['background','bg-notebook'], ['title','daily-notes'], ['audio','sfx-pop',{at:.3}]]);
intro('welcome', 'Welcome to the Channel', 5, [['background', 'bg-navy', { colors: ['#382b44'] }], ['title', 'open-welcome'], ['audio', 'sfx-swipe']]);
intro('corporate', 'Clean Corporate', 5, [['background', 'bg-charcoal', { colors: ['#162c33'] }], ['title', 'open-brand'], ['audio', 'sfx-swipe']]);
intro('glitch', 'Glitch Tech', 5, [['background', 'bg-particles'], ['element', 'el-rings'], ['title', 'cine-glitch-logo'], ['audio', 'sfx-glitch']]);
intro('elegant', 'Elegant Script', 6, [['background', 'bg-bokeh'], ['element', 'el-dust'], ['title', 'open-elegant']]);
intro('logo-orbit', 'Logo Reveal · Orbit', 5, [['background','bg-navy',{colors:['#101d27']}],['title','logo-orbit']]);
intro('logo-shutter', 'Logo Reveal · Shutter', 5, [['background','bg-white',{colors:['#fff6dc']}],['title','logo-shutter']]);
intro('logo', 'Logo Reveal', 5, [['background', 'bg-white', { colors: ['#eeede5'] }], ['title', 'logo-slate', { texts: ['AB','Your brand'], colors: ['#203136','#35685e','#52665f'] }]]);
intro('logo-classic', 'Logo Reveal · Classic', 5, [['background', 'bg-g-night-sky'], ['element', 'el-logo-badge', { y: -0.08, params: { initials: 'AB' } }], ['title', 'basic-track', { y: 0.26, scale: 0.55, texts: ['YOUR BRAND'] }], ['element', 'el-light-sweep', { at: 0.9, dur: 2.5 }], ['audio', 'sfx-magic', { at: 0.2 }]]);
intro('leader', 'Film Leader Countdown', 5, [['background','bg-reel'], ['audio','sfx-tick']]);
intro('travel', 'Travel Journal', 5, [['background','bg-paper'], ['title','travel-notes'], ['audio','sfx-whoosh']]);
intro('kinetic', 'Kinetic Bold', 4, [['background', 'bg-charcoal', { colors: ['#17171d'] }], ['title', 'kinetic-bold'], ['audio', 'sfx-hit', { at: .7 }]]);
intro('year', 'Year in Review', 5, [['background', 'bg-charcoal', { colors: ['#382330'] }], ['title', 'open-year']]);
intro('neon-sign', 'Neon Sign', 5, [['background', 'bg-photo-city'], ['title', 'open-folio', { texts: ['Open Late', 'Stories after dark'], colors: ['#fff8e9','#ffd687'] }]]);
intro('gaming', 'Level Up Gaming', 5, [['background', 'bg-sleeve', { colors: ['#131b32','#3b6178'] }], ['title', 'fun-pixel', { texts: ['LEVEL UP', 'PRESS START'], colors: ['#e4eaf5','#c3ff80'] }], ['audio', 'sfx-level-up', { at: 0.3 }]]);
intro('comic', 'Comic Pow', 3, [['background', 'bg-white', { colors: ['#f5be55'] }], ['title', 'open-folio', { texts: ['POW!', 'Comic short'], colors: ['#281d22','#61232b'] }], ['audio', 'sfx-hit']]);
intro('news', 'Breaking News', 5, [['background', 'bg-g-royal'], ['title', 'open-box'], ['title', 'lt-news', { at: 0.8, dur: 4.2 }], ['audio', 'sfx-notify']]);
intro('lesson', 'Lesson Opener Card', 5, [['background', 'bg-white', { colors: ['#edf2e8'] }], ['title', 'lesson-slate', { texts: ['Working with formulas','Lesson 01'], colors: ['#203136','#35685e','#52665f'] }]]);
intro('countdown', 'Countdown', 4, [['background', 'bg-charcoal', { colors: ['#142433'] }], ['title', 'timer-slate'], ['audio', 'sfx-tick']]);
intro('countdown-classic', 'Countdown · Classic', 4, [['background', 'bg-r-blue-glow'], ['title', 'open-countdown'], ['audio', 'sfx-tick']]);
intro('aurora', 'Aurora Dream', 6, [['background', 'bg-photo-dusk'], ['title', 'open-meridian', { texts: ['Last Light', 'Into the mountains'] }]]);
intro('chrome', 'Headline Cut', 5, [['background', 'bg-charcoal', { colors: ['#162344'] }], ['title', 'open-folio', { texts: ['THE LINEUP', 'LIVE   /   SATURDAY'], colors: ['#fef2db','#ff9b76'] }], ['audio', 'sfx-riser', { dur: 3 }]]);
intro('stomp', 'Stomp', 4, [['background', 'bg-charcoal', { colors: ['#16171b'] }], ['title', 'open-stomp', { colors: ['#ffde42','#80421a'] }], ['audio', 'sfx-boom']]);
intro('chill', 'Chill Vibes', 6, [['background', 'bg-photo-shore'], ['title', 'open-meridian', { texts: ['Slow Morning', 'A moment by the water'] }]]);
intro('party', 'Party Time', 5, [['background', 'bg-sleeve', { colors: ['#562337','#ad5a66'] }], ['title', 'open-postcard', { texts: ['On the dance floor', 'SATURDAY   /   8 PM'] }], ['audio', 'sfx-success']]);
intro('podcast', 'Podcast Episode', 5, [['background', 'bg-charcoal', { colors: ['#172945'] }], ['title', 'studio-wave', { texts: ['In conversation', 'EPISODE 09', 'The night shift'], colors: ['#fff5dd','#71ddda','#a8cae9'] }], ['audio', 'sfx-swipe']]);
intro('hacker', 'Access Granted', 5, [['background', 'bg-code-rain'], ['element', 'el-corner-frame'], ['title', 'basic-glitch', { texts: ['ACCESS GRANTED'] }], ['audio', 'sfx-glitch']]);

// ---------------- Outros ----------------
// Professional: the matching closers for the professional intros above.
outro('pro-block', 'Block Reveal Thanks', 6, [['background', 'bg-white', { colors: ['#f3efe6'] }], ['title', 'pro-block-end']]);
outro('pro-lesson', 'Lesson Complete', 6, [['background', 'bg-navy', { colors: ['#0f1e36'] }], ['title', 'pro-lesson-end'], ['audio', 'sfx-ding', { at: 1.0 }]]);
outro('pro-panel', 'Side Panel Contact', 6, [['background', 'bg-white', { colors: ['#f4f6f9'] }], ['title', 'pro-panel-end']]);
outro('pro-frame', 'Line Frame Questions', 6, [['background', 'bg-charcoal', { colors: ['#15181d'] }], ['title', 'pro-frame-end']]);
outro('pro-bands', 'Bold Bands Thanks', 6, [['background', 'bg-black', { colors: ['#0e1116'] }], ['title', 'pro-bands-end'], ['audio', 'sfx-swipe', { at: 5.3 }]]);
outro('pro-chart', 'Chart Rise Thanks', 6, [['background', 'bg-black', { colors: ['#111827'] }], ['title', 'pro-chart-end']]);
outro('pro-number', 'Chapter Complete', 6, [['background', 'bg-white', { colors: ['#faf3e3'] }], ['title', 'chapter-book', { texts: ['02','Chapter complete','Next up: Charts'] }]]);
outro('pro-number-classic', 'Chapter Complete · Classic', 6, [['background', 'bg-charcoal', { colors: ['#18181b'] }], ['title', 'pro-number-end']]);
outro('pro-monogram', 'Monogram Contact', 6, [['background', 'bg-white'], ['title', 'pro-monogram-end']]);
outro('pro-shutter', 'Shutter Close', 6, [['background', 'bg-white', { colors: ['#fdf6e3'] }], ['title', 'pro-shutter-end'], ['audio', 'sfx-swipe', { at: 5.4 }]]);
SEQ_PACKS.filter(([c]) => c === 'Outros').forEach((a) => pack(...a));
outro('endscreen', 'End Screen', 8, [['background', 'bg-charcoal', { colors: ['#152522'] }], ['title', 'endcards-slate']]);
outro('endscreen-classic', 'End Screen · Classic', 8, [['background', 'bg-flow'], ['element', 'el-endcards'], ['title', 'end-thanks', { y: -0.3, scale: 0.6, texts: ['Thanks for watching!', ''] }], ['title', 'social-subscribe', { y: 0.06 }]]);
outro('neon-thanks', 'B Side', 6, [['background', 'bg-sleeve'], ['title', 'open-retro', { texts: ['THANK YOU', 'SIDE B   /   END OF TAPE'] }]]);
outro('credits', 'Rolling Credits', 12, [['background', 'bg-black'], ['title', 'end-roll']]);
outro('coming', 'Coming Soon', 6, [['background', 'bg-stars'], ['title', 'end-coming'], ['element', 'el-light-sweep', { at: 1.6, dur: 2.5 }]]);
outro('follow', 'Follow Me', 6, [['background', 'bg-navy', { colors: ['#302043'] }], ['title', 'end-see-you', { y: -0.12, texts: ['Follow for more', '@yourchannel'] }], ['title', 'social-like', { at: 0.8, dur: 5.2 }]]);
outro('the-end', 'The End', 6, [['background', 'bg-charcoal'], ['title', 'end-chapter', { texts: ['FIN', 'The End'] }], ['element', 'el-frame-vignette']]);
outro('logo', 'Logo Outro', 6, [['background', 'bg-white', { colors: ['#eeede5'] }], ['title', 'logo-slate', { texts: ['AB','yourwebsite.com'], colors: ['#203136','#35685e','#52665f'] }]]);
outro('logo-classic', 'Logo Outro · Classic', 6, [['background', 'bg-bokeh'], ['element', 'el-logo-badge', { y: -0.08, params: { initials: 'AB' } }], ['title', 'basic-fade', { y: 0.27, scale: 0.5, texts: ['yourwebsite.com'] }]]);
outro('see-ya', 'See Ya!', 3, [['background', 'bg-white', { colors: ['#84bdb3'] }], ['title', 'open-folio', { texts: ['See ya!', 'Until the next short'], colors: ['#172525','#204d47'] }], ['audio', 'sfx-pop']]);
outro('subscribe', 'Subscribe Reminder', 6, [['background', 'bg-navy', { colors: ['#192c3e'] }], ['title', 'open-briefing', { texts: ['Follow the series', 'Subscribe for the next episode'] }]]);
outro('next-time', 'See You Next Time', 6, [['background', 'bg-charcoal', { colors: ['#133934'] }], ['title', 'end-see-you', { colors: ['#fff6df','#9fe2c7'] }]]);
outro('like-share', 'Like & Share', 6, [['background', 'bg-white', { colors: ['#eeeae1'] }], ['title', 'social-slate', { texts: ['Like & share','If it helped, pass it along'], colors: ['#203136','#35685e','#52665f'] }]]);
outro('like-share-classic', 'Like & Share · Classic', 6, [['background', 'bg-g-ocean'], ['title', 'end-thanks', { y: -0.18, scale: 0.8, texts: ['Thanks for watching!', ''] }], ['title', 'social-like', { at: 0.6, dur: 5.4 }], ['element', 'emo-thumbs-up', { x: 0.36, y: -0.3, scale: 0.35 }]]);
outro('quote', 'Closing Quote', 7, [['background', 'bg-black'], ['title', 'call-quote']]);
outro('chalk', 'Class Dismissed', 5, [['background', 'bg-white', { colors: ['#edf2e8'] }], ['title', 'lesson-slate', { texts: ['Thanks for learning','Lesson complete'], colors: ['#203136','#35685e','#52665f'] }]]);
outro('neon-bye', 'Neon Goodbye', 5, [['background', 'bg-photo-city'], ['title', 'open-folio', { texts: ['Closing Time', 'See you next time'], colors: ['#fff8e9','#ffd687'] }]]);
outro('party', 'Party Outro', 5, [['background', 'bg-sleeve', { colors: ['#562337','#ad5a66'] }], ['title', 'open-postcard', { texts: ['What a night', 'THANK YOU FOR COMING'] }], ['audio', 'sfx-applause', { dur: 4 }]]);
outro('next-year', 'See You Next Year', 5, [['background', 'bg-charcoal', { colors: ['#382330'] }], ['title', 'open-year', { texts: ['2027', 'SEE YOU NEXT YEAR'] }]]);
outro('comment', 'Comment Below', 6, [['background', 'bg-white', { colors: ['#e6e3dc'] }], ['title', 'open-index', { texts: ['What did you think?', 'Leave a comment'] }]]);
outro('gg', 'GG Gaming', 5, [['background', 'bg-sleeve', { colors: ['#131b32','#3b6178'] }], ['title', 'fun-pixel', { texts: ['GG!', 'THANKS FOR PLAYING'], colors: ['#e4eaf5','#c3ff80'] }], ['audio', 'sfx-coin', { at: 0.4 }]]);
outro('contact', 'Contact Card', 6, [['background', 'bg-charcoal', { colors: ['#162c33'] }], ['title', 'open-brand', { texts: ['THANK YOU', 'hello@forma.example'] }]]);
outro('travel', 'Next Adventure', 6, [['background','bg-paper'], ['title','travel-notes',{texts:['Arrivederci','Until our next trip','Venice   /   Italy']}]]);
outro('cinema', 'Cinematic Ending', 6, [['background', 'bg-stars'], ['title', 'cine-bars-title', { texts: ['THE END'] }]]);
outro('goodnight', 'Good Night', 6, [['background', 'bg-photo-downtown'], ['title', 'open-meridian', { texts: ['Good Night', 'Until next time'] }]]);
outro('watch-next', 'Watch Next', 8, [['background', 'bg-charcoal', { colors: ['#172332'] }], ['title', 'endcards-slate', { texts: ['Watch Next','Continue the series','Explore another topic'] }]]);
outro('watch-next-classic', 'Watch Next · Classic', 8, [['background', 'bg-flow'], ['element', 'el-endcards'], ['title', 'basic-fade', { y: -0.3, scale: 0.6, texts: ['Watch these next'] }], ['element', 'el-arrow-bounce', { y: 0.33, scale: 0.45 }]]);
outro('swipe', 'Swipe Up', 6, [['background', 'bg-charcoal', { colors: ['#222335'] }], ['title', 'social-slate', { params: { swipe: true }, texts: ['Swipe up','Explore the full story'], colors: ['#ffffff','#d6c9ff','#c4c7d0'] }]]);
outro('swipe-classic', 'Swipe Up · Classic', 6, [['background', 'bg-g-lavender'], ['title', 'end-thanks', { y: -0.15, texts: ['Thanks for watching!', ''] }], ['title', 'social-swipe']]);
outro('stay-tuned', 'Stay Tuned', 5, [['background', 'bg-charcoal', { colors: ['#241d1c'] }], ['title', 'basic-zoom', { texts: ['STAY TUNED'], colors: ['#ffbc68'] }], ['element', 'el-loading', { y: 0.28, scale: 0.6, at: 0.8, dur: 4.2 }]]);

// Playful social cards with the same editable lettering as Comic Burst.
for (const [id, name, headline, caption, paper, dots, panel] of [
  ['like-share', 'Like & Share', 'Pass it on!', 'Like & share', '#ffde78', '#a46028', '#ae2936'],
  ['swipe', 'Swipe Up', 'Swipe up!', 'Get the full story', '#8de1d5', '#046f7a', '#453076'],
  ['comment', 'Comment Below', 'Your turn!', 'Drop a comment', '#ffa99c', '#ab4244', '#27366d'],
  ['subscribe', 'Subscribe Reminder', 'Encore?', 'Subscribe for more', '#e9c8ff', '#8553a7', '#24243a'],
]) {
  outro(id + '-print', name + ' · Pop Print', 5, [
    ['background','bg-newsprint',{ colors:[paper,dots] }],
    ['title','fun-comic',{ y:-.055, texts:[headline], colors:['#fffbe6',panel,'#171629'] }],
    ['title','basic-fade',{ at:.42, y:.21, scale:.56, texts:[caption], colors:['#171629'] }],
    ['audio','sfx-pop',{ at:.12 }],
  ]);
}

// ---------------- Mid-rolls ----------------
// Pieces for the middle of a video; + puts them at the playhead and moves everything after it along.
pack('Education', 'edu-agenda', 'Lesson Agenda', 6, [['background', 'bg-white', { colors: ['#f7f7fb'] }], ['title', 'pro-agenda'], ['audio', 'sfx-swipe', { at: 0.1 }]]);
pack('Education', 'edu-recap', 'Lesson Recap', 6, [['background', 'bg-white', { colors: ['#f7f7fb'] }], ['title', 'pro-agenda-end'], ['audio', 'sfx-ding', { at: 1.5 }]]);
SEQ_PACKS.filter(([c]) => c === 'Education').forEach((a) => pack(...a));
SEQ_PACKS.filter(([c]) => c === 'Professional').forEach((a) => pack(...a));
// Themed sections, each with its own intros, mid-rolls and outros.
for (const sec of SECTION_CATS) SEQ_PACKS.filter(([c]) => c === sec).forEach((a) => pack(...a));

for (const args of STARTER_PACKS) pack(...args);

const motionBackgrounds = {
  'game-hearts':['bg-stars','#181533','#ffffff'],
  'game-loading':['bg-charcoal','#0c2030'],
  'game-glitch':['bg-black','#11101c'],
  'game-versus':['bg-charcoal','#101b2b'],
  'travel-stamp':['bg-paper','#f0e6ce','#9c8455'],
  'travel-map-fold':['bg-paper','#f4eede','#ad9870'],
  'travel-flight':['bg-navy','#0d2030'],
  'news-weather':['bg-navy','#0e2440'],
};
for (const p of P) {
  const base = p.id.replace(/-end$/, '');
  const replacement = motionBackgrounds[base];
  if (replacement) {
    const [id,...colors]=replacement;
    Object.assign(p.layers.find(l=>l.kind==='background'),{id,colors});
    p.layers.find(l=>l.kind==='title').id += '-motion';
  }
  p.authored = !!replacement || p.role==='mid' || p.id.startsWith('intro-pro-') ||
    p.id.startsWith('outro-pro-') || p.layers.some(l => ['daily-notes','travel-notes','logo-orbit','logo-shutter'].includes(l.id));
}
export const PACKS = P;
export const PACK_CATS = ['Intros', 'Outros', 'Education', 'Professional', ...SECTION_CATS];
export const MIDROLL_CATS = ['Education', 'Professional'];
export const packById = (id) => P.find((p) => p.id === id);

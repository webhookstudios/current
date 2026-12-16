// Each starter's cover and closing card are editable sequences. The thumbnail
// and the timeline use the same pack ID. Scene overlays stay on separate tracks.
const starters = [
  {
    id: 'vlog', name: 'Vlog', music: 'm-acoustic', style: 'postcard',
    desc: 'A handwritten day journal with a location, a caption and a closing note.',
    cover: ['#f6e9d1', 'open-postcard', ['Sunday market', 'LISBON   /   DAY 12'], ['#a43b27','#3a3631']],
    end: ['See you Sunday', 'NEW FILMS EVERY WEEK'],
    scenes: [['Market entrance', 6, ['lt-postcard', ['Alfama', 'LISBON']]], ['Market stall', 8, ['sub-postcard', ['We got there just before noon.']]], ['Walk home', 6]],
  },
  {
    id: 'travel', name: 'Travel Montage', music: 'm-inspire', style: 'baseline',
    desc: 'A coastal travel journal with four stops and quiet push transitions.',
    cover: ['#f3efe6', 'pro-block', ['Portugal   /   01', 'The Atlantic coast', 'Lisbon to the Algarve']],
    end: ['The road south', 'PORTUGAL   /   FIELD NOTES'],
    scenes: [['City', 4, ['lt-baseline', ['Lisbon', '38.72° N   9.14° W']]], ['Cliffs', 4, ['lt-baseline', ['Sagres', '37.01° N   8.94° W']]], ['Coast', 4, ['lt-baseline', ['Lagos', '37.10° N   8.67° W']]], ['Sunset', 4]],
  },
  {
    id: 'promo', name: 'Product Promo', music: 'm-edm', style: 'briefing',
    desc: 'A product launch with a split cover, two feature callouts and a store link.',
    cover: ['#f5f6fa', 'pro-panel', ['Studio One', 'Wireless headphones', '01']],
    end: ['Listen for yourself', 'STUDIO.EXAMPLE'],
    scenes: [['Product hero shot', 5], ['Headband', 4, ['callout-briefing', ['Aluminum frame', '01   /   BUILD']]], ['Ear cup', 4, ['callout-briefing', ['Memory foam', '02   /   FIT']]], ['Offer', 4, ['lt-briefing', ['30% off', 'Through Sunday']]]],
  },
  {
    id: 'tutorial', name: 'Tutorial / How-To', music: 'm-piano', style: 'briefing',
    desc: 'A lesson opener and three numbered instructions over screen recordings.',
    cover: ['#0f1e36', 'pro-lesson', ['Lesson 01', 'Setting up your workspace', 'A three-step guide']],
    end: ['Workspace saved', 'NEXT   /   KEYBOARD SHORTCUTS'],
    scenes: ['Open settings','Choose a layout','Save your changes'].map((text,i) =>
      ['Step ' + (i+1) + ' screen recording', 8, ['lt-briefing', [text, 'Step 0' + (i+1) + ' of 03']]]),
  },
  {
    id: 'podcast', name: 'Podcast Clip', aspect: '1:1', music: 'm-chillwave', style: 'baseline',
    desc: 'A square audio edition with a waveform cover, guest ID and timed captions.',
    cover: ['#231733', 'studio-wave', ['Off Record', 'EPISODE 24', 'With Nina Cole']],
    end: ['Off Record', 'NEW EPISODES ON FRIDAYS'],
    scenes: [['Guest introduction', 4, ['lt-baseline', ['Nina Cole', 'Sound designer']]], ['Speaker camera', 12, ['sub-karaoke', ['It started with a single sound.']]]],
  },
  {
    id: 'reel', name: 'Vertical Clip', aspect: '9:16', music: 'm-funk', style: 'folio',
    desc: 'A vertical process reel with a bold headline, split cuts and a follow prompt.',
    cover: ['#21241f', 'open-folio', ['IN THE MAKING', 'STUDIO VISIT   /   03']],
    end: ['FOLLOW ALONG', 'MORE STUDIO VISITS'],
    scenes: [['Hook shot', 3, ['sub-folio', ['From sketch to print']]], ['Sketch', 3], ['Process', 3, ['sub-folio', ['One color at a time']]], ['Final print', 3]],
  },
  {
    id: 'birthday', name: 'Birthday Celebration', music: 'm-kids', style: 'postcard',
    desc: 'An illustrated birthday invitation, three photo moments and a thank-you note.',
    cover: ['#532539', 'studio-candles', ['Happy birthday, Mia', 'JULY 18   /   2026']],
    end: ['Thank you', 'FOR CELEBRATING WITH US'],
    scenes: [['Photo 1', 4, ['lt-postcard', ['The first year', '2016']]], ['Photo 2', 4], ['Photo 3', 4, ['open-postcard', ['Ten today!', 'JULY 18']]]],
  },
  {
    id: 'gaming', name: 'Gaming Highlights', music: 'm-dark', style: 'folio',
    desc: 'A match recap with a broadcast opener and three labeled plays.',
    cover: ['#0e1116', 'pro-bands', ['MATCH POINT', 'Season 04   /   Finals'], ['#ffffff','#4937ce','#caff43','#0e1116','#ffffff']],
    end: ['GOOD GAME', 'SEASON 04   /   FINALS'],
    scenes: ['First round','One versus four','Match point'].map((text,i) =>
      ['Play ' + (i+1), 6, ['lt-folio', [text, 'PLAY 0' + (i+1)]]]),
  },
  {
    id: 'wedding', name: 'Wedding & Events', music: 'm-piano', style: 'meridian',
    desc: 'A formal invitation with ceremony, dance and reception chapters.',
    cover: ['#f8f2e8', 'open-meridian', ['June & Ellis', 'TUSCANY   /   JUNE 14, 2026'], ['#243b31','#81552d']],
    end: ['June & Ellis', 'WITH LOVE AND GRATITUDE'],
    scenes: [['Ceremony', 7, ['lt-meridian', ['The ceremony', 'SAN GIMIGNANO']]], ['First dance', 7], ['Celebration', 7, ['lt-meridian', ['The reception', 'AFTER SUNSET']]]],
  },
  {
    id: 'family', name: 'Family Memories', music: 'm-acoustic', style: 'postcard',
    desc: 'A family album with handwritten notes, photo frames and a closing dedication.',
    cover: ['#20493e', 'studio-album', ['Lake days', 'THE JOHNSONS', 'Summer 2026']],
    end: ['Until next summer', 'THE JOHNSON FAMILY'],
    scenes: [['Family photo or clip', 5, ['el-frame-polaroid', { caption: 'The whole family' }]], ['Kids playing', 5, ['lt-postcard', ['Mia & Leo', 'AT THE LAKE']]], ['Holiday moment', 5, ['el-frame-polaroid', { caption: 'July at the cabin' }]], ['Together', 5]],
  },
  {
    id: 'travel-highlights', name: 'Travel Highlights', music: 'm-epic', style: 'meridian',
    desc: 'A short Iceland film with location titles and a closing film credit.',
    cover: ['#10202a', 'studio-ridge', ['Northbound', 'ICELAND   /   64° N']],
    end: ['Northbound', 'A FILM BY NOA LANE'],
    scenes: [['Arrival shot', 3, ['lt-meridian', ['Reykjavík', '64.14° N   21.94° W']]], ['Adventure clip', 3], ['Drone shot', 3], ['Night clip', 3, ['lt-meridian', ['Vík', 'SOUTH COAST']]], ['Final view', 4]],
  },
  {
    id: 'recap', name: 'Year in Review', music: 'm-epic', style: 'baseline',
    desc: 'An annual retrospective with four seasonal chapter titles.',
    cover: ['#18181b', 'pro-number', ['26', 'Year in Review', 'Four seasons of 2026']],
    end: ['See you in 2027', 'YEAR IN REVIEW'],
    scenes: ['Winter','Spring','Summer','Autumn'].map((text,i) =>
      [text + ' highlight', 4, ['chapter-baseline', [text, '2026   /   0' + (i+1)]]]),
  },
];

export const PROJECT_TEMPLATES = starters.map(({ cover, end, style, scenes, ...project }) => {
  const intro = 'intro-starter-' + project.id;
  return { aspect: '16:9', ...project, intro, preview: intro, outro: 'outro-starter-' + project.id,
    scenes: scenes.map(([label, dur, overlay]) => [label, dur, 'bg-charcoal', 'tr-' + style, overlay || null]) };
});

export const STARTER_PACKS = starters.flatMap(({ id, name, cover, end, style }) => {
  const [bg, title, texts, colors] = cover;
  return [
    ['Intros', 'intro-starter-' + id, name + ' Intro', 4, [
      ['background', 'bg-white', { colors: [bg] }], ['title', title, { texts, colors }],
    ]],
    ['Outros', 'outro-starter-' + id, name + ' Outro', 4, [
      ['background', 'bg-black'], ['title', 'outro-' + style, { texts: end }],
    ]],
  ];
});

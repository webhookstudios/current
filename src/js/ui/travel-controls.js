import { h, clamp, mediaKind } from '../util.js';
import { store, edit, clipById, mediaById } from '../state.js';
import { importPaths, app } from '../actions.js';
import { mapImage, stopsFor } from '../templates/route-map.js';
import { slider, select, section, toast } from './widgets.js';

const cities = {
  Amsterdam:[4.9,52.37], Bangkok:[100.5,13.76], Barcelona:[2.17,41.39], Berlin:[13.4,52.52],
  Brussels:[4.35,50.85], 'Buenos Aires':[-58.38,-34.6], Cairo:[31.24,30.04], 'Cape Town':[18.42,-33.93],
  Chicago:[-87.63,41.88], Delhi:[77.21,28.61], Denver:[-104.99,39.74], Dubai:[55.27,25.2],
  Honolulu:[-157.86,21.31], Istanbul:[28.98,41.01], Lisbon:[-9.14,38.72], London:[-.13,51.5],
  'Los Angeles':[-118.24,34.05], Madrid:[-3.7,40.42], 'Mexico City':[-99.13,19.43],
  Nairobi:[36.82,-1.29], 'New York':[-74.01,40.71], Omaha:[-95.93,41.26], Paris:[2.35,48.86],
  Prague:[14.44,50.08], 'Rio de Janeiro':[-43.17,-22.91], Rome:[12.5,41.9],
  'San Francisco':[-122.42,37.77], Seattle:[-122.33,47.61], Seoul:[126.98,37.57],
  Singapore:[103.82,1.35], Sydney:[151.21,-33.87], Tokyo:[139.69,35.68], Toronto:[-79.38,43.65],
  Venice:[12.32,45.44], Vienna:[16.37,48.2],
  Accra:[-.2,5.55], 'Addis Ababa':[38.76,9.03], Algiers:[3.05,36.75], Athens:[23.73,37.98],
  Auckland:[174.76,-36.85], Austin:[-97.74,30.27], Beijing:[116.4,39.9], Bogotá:[-74.07,4.71],
  Boston:[-71.06,42.36], Brisbane:[153.03,-27.47], Budapest:[19.04,47.5], Calgary:[-114.07,51.05],
  Casablanca:[-7.59,33.57], Colombo:[79.86,6.93], Copenhagen:[12.57,55.68], Dakar:[-17.45,14.69],
  Dallas:[-96.8,32.78], Dhaka:[90.41,23.81], Dublin:[-6.26,53.35], Edinburgh:[-3.19,55.95],
  Florence:[11.26,43.77], Geneva:[6.14,46.2], Helsinki:[24.94,60.17], 'Hong Kong':[114.17,22.32],
  Houston:[-95.37,29.76], Jakarta:[106.85,-6.21], Johannesburg:[28.05,-26.2], Kathmandu:[85.32,27.72],
  Kingston:[-76.79,18], 'Kuala Lumpur':[101.69,3.14], Kyoto:[135.77,35.01], Lagos:[3.38,6.52],
  Lima:[-77.04,-12.05], Manila:[120.98,14.6], Marrakesh:[-8,31.63], Melbourne:[144.96,-37.81],
  Miami:[-80.19,25.76], Milan:[9.19,45.46], Montréal:[-73.57,45.5], Mumbai:[72.88,19.08],
  Muscat:[58.41,23.59], Naples:[14.27,40.85], Osaka:[135.5,34.69], Oslo:[10.75,59.91],
  Perth:[115.86,-31.95], Philadelphia:[-75.17,39.95], Phoenix:[-112.07,33.45], Porto:[-8.61,41.15],
  Quito:[-78.47,-.18], Reykjavík:[-21.94,64.15], Riyadh:[46.72,24.69], 'San Diego':[-117.16,32.72],
  Santiago:[-70.67,-33.45], 'São Paulo':[-46.63,-23.55], Shanghai:[121.47,31.23],
  Stockholm:[18.07,59.33], Taipei:[121.56,25.04], Tallinn:[24.75,59.44], Tunis:[10.18,36.8],
  Vancouver:[-123.12,49.28], Warsaw:[21.01,52.23], Wellington:[174.78,-41.29], Zurich:[8.54,47.37],
};
const cityNames = Object.keys(cities).sort((a,b) => a.localeCompare(b));
const selected = new WeakMap();
const cityAt = point => Object.keys(cities).find(name => cities[name].every((v,i) => v === point[i]));
const button = (name, onclick, disabled = false) => h('button.btn.small', { onclick, disabled }, name);

function routeControls(c) {
  const p = c.params, fold = c.template.includes('map-fold');
  const points = stopsFor(p, fold, c.template.endsWith('-end-motion'));
  const last = points.length - 1, index = Math.min(selected.get(c) || 0, last);
  const update = fn => {
    edit(fn);
    store.emit('inspect','text');
    app.player.requestRender();
  };
  const move = (stop, coords) => update(() => {
    selected.set(c,stop);
    p.route = points.map((pair,i) => i === stop ? [...coords] : pair);
    if (!fold && (stop === 0 || stop === last)) {
      const field = stop === 0 ? 1 : 2;
      const name = cityAt(coords);
      if (name) p.texts[field] = name;
      else if (p.texts[field] === cityAt(points[stop])) p.texts[field] = field === 1 ? 'Departure' : 'Arrival';
    }
  });
  const stops = select({
    value: String(index),
    options: points.map((pair,i) => [String(i), (i === 0 ? 'Start' : i === last ? 'End' : 'Stop ' + i) + ' · ' + (cityAt(pair) || pair[1] + ', ' + pair[0])]),
    onChange: value => { selected.set(c,+value); store.emit('inspect','text'); }
  });
  stops.setAttribute('aria-label','Route stop');
  const map = h('canvas.route-map', { width: 720, height: 360, title: 'Click to move the selected stop' });
  const ctx = map.getContext('2d');
  ctx.drawImage(mapImage(false,{ left:960, top:480, scale:1920/360 }),0,0,720,360);
  const coords = points.map(([lon,lat]) => [360+2*lon,180-2*lat]);
  ctx.strokeStyle='#ffcb6b'; ctx.lineWidth=3;
  coords.slice(1).forEach(([x,y],i) => {
    const [a,b] = coords[i];
    const dx = x-a > 360 ? -720 : x-a < -360 ? 720 : 0;
    ctx.beginPath(); ctx.moveTo(a,b); ctx.lineTo(x+dx,y);
    if (dx) { ctx.moveTo(a-dx,b); ctx.lineTo(x,y); }
    ctx.stroke();
  });
  for (const i of [...coords.keys(), index]) {
    ctx.beginPath(); ctx.arc(...coords[i], i === index ? 11 : 7,0,Math.PI*2);
    ctx.fillStyle=i === index ? '#ffcb6b' : '#ffffff'; ctx.fill();
    ctx.strokeStyle='#102739'; ctx.stroke();
  }
  map.onclick = e => {
    const rect = map.getBoundingClientRect();
    move(index,[+(360*(e.clientX-rect.left)/rect.width-180).toFixed(3), +(90-180*(e.clientY-rect.top)/rect.height).toFixed(3)]);
  };
  const locationFields = (stop, label = '') => {
    const point = points[stop];
    const city = select({
      options: [['','Manual coordinates'], ...cityNames.map(name => [name,name])],
      value: cityAt(point) || '', onChange: name => { if (name) move(stop,cities[name]); },
    });
    city.setAttribute('aria-label',label ? label + ' city' : 'City');
    const coordinate = (axisName, axis, limit) => h('div.row', h('label',axisName), h('input.grow',{
      'aria-label':label ? label + ' ' + axisName.toLowerCase() : axisName,
      type:'number', step:'any', min:-limit, max:limit, value:point[axis],
      onchange:e => {
        const input = e.target;
        if (!input.value || !input.validity.valid) { input.value=point[axis]; toast('Enter a value from −'+limit+' to '+limit+'.','err'); return; }
        const pair=[...point]; pair[axis]=Number(input.value); move(stop,pair);
      },
    }));
    return h('fieldset.route-location', h('legend',label || 'Selected stop'),
      h('div.row',city), coordinate('Latitude',1,90), coordinate('Longitude',0,180));
  };
  return section('Route', h('div.row',stops), map,
    h('div.hint','Set From and To below. To edit a stop on the map, select it and click the new location.'),
    locationFields(0,'From'), locationFields(last,'To'),
    index>0 && index<last ? locationFields(index) : null,
    h('div.row',button('Add stop',()=>update(()=>{
      const i = Math.min(index,last-1), [a,b] = points[i], [x,y] = points[i+1];
      const lon = a + ((x-a+540)%360-180)/2;
      p.route = [...points]; p.route.splice(i+1,0,[(lon+540)%360-180,(b+y)/2]); selected.set(c,i+1);
    }),points.length>=16),button('Remove',()=>update(()=>{
      p.route = points.filter((_,i)=>i!==index); selected.set(c,index-1);
    }), index===0 || index===last)),
    h('div.row',button('Reverse',()=>update(()=>{
      p.route=[...points].reverse(); selected.set(c,last-index);
      if (!fold) [p.texts[1],p.texts[2]]=[p.texts[2],p.texts[1]];
    })),button('Reset route',()=>update(()=>{
      delete p.route; selected.set(c,0);
      if (!fold) {
        const defaults=stopsFor(p,false,c.template.endsWith('-end-motion'));
        [p.texts[1],p.texts[2]]=defaults.map(cityAt);
      }
    }))),
    h('div.hint','Edit the title, trip details and labels separately below.'));
}

function journalControls(c, live) {
  const p = c.params, slot = p.journal;
  const media = store.project.media.filter(m => ['image','video'].includes(m.type));
  const choose = id => {
    const m = mediaById(id);
    if (clipById(c.id) !== c || (id && !m) || id === slot?.mediaId) return;
    edit(() => {
      if (!m) delete p.journal;
      else p.journal = {mediaId:m.id, type:m.type};
    });
    app.player.requestRender();
  };
  const picker = select({value:slot?.mediaId || '', options:[['','Original photo'], ...media.map(m => [m.id,m.name])], onChange:choose});
  picker.setAttribute('aria-label','Journal media');
  const add = button('Import photo or video…', async () => {
    const paths = await window.native.importMedia();
    if (!paths?.length) return;
    const files = paths.filter(path => ['image','video'].includes(mediaKind(path)));
    if (!files.length) { toast('Choose a photo or video.','err'); return; }
    const [m] = await importPaths(files);
    if (m) choose(m.id);
  });
  const controls = [];
  if (slot) {
    const m = mediaById(slot.mediaId);
    if (!m) controls.push(h('div.hint','Missing media. Choose another file.'));
    if (m?.type === 'video') controls.push(
      slider({label:'Start',unit:'s',max:Math.max(0,m.duration-.04),step:.01,value:slot.offset||0,reset:0,...live(v=>slot.offset=v)}),
      h('div.hint','Video plays muted and holds its last frame if it ends early.'));
    for (const [key,label,base] of [['zoom','Zoom',100],['x','Horizontal',50],['y','Vertical',50]]) {
      controls.push(slider({ label, unit:'%', min:key==='zoom'?100:0, max:key==='zoom'?400:100,
        value:slot[key] == null ? base : slot[key]*100, reset:base, ...live(v=>slot[key]=v/100) }));
    }
    controls.push(button('Restore original photo',()=>choose('')));
  }
  return section('Journal media',h('div.row',picker),h('div.row',add),...controls);
}

export function travelControls(c, live) {
  if (/^seq-travel-(flight|map-fold)(-end)?-motion$/.test(c.template)) return [routeControls(c)];
  if (['daily-notes','travel-notes'].includes(c.template)) return [journalControls(c,live)];
  return [];
}

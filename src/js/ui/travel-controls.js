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
};
const selected = new WeakMap();
const cityAt = point => Object.keys(cities).find(name => cities[name].every((v,i) => v === point[i]));
const button = (name, onclick, disabled = false) => h('button.btn.small', { onclick, disabled }, name);

function routeControls(c) {
  const p = c.params, fold = c.template.includes('map-fold');
  const points = stopsFor(p, fold, c.template.endsWith('-end-motion'));
  const last = points.length - 1, index = Math.min(selected.get(c) || 0, last);
  const point = points[index];
  const update = fn => {
    edit(fn);
    store.emit('inspect','text');
    app.player.requestRender();
  };
  const move = coords => update(() => {
    p.route = points.map((pair,i) => i === index ? [...coords] : pair);
    if (!fold && (index === 0 || index === last)) {
      const field = index === 0 ? 1 : 2;
      const name = cityAt(coords);
      if (name) p.texts[field] = name;
      else if (p.texts[field] === cityAt(point)) p.texts[field] = field === 1 ? 'Departure' : 'Arrival';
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
    move([+(360*(e.clientX-rect.left)/rect.width-180).toFixed(3), +(90-180*(e.clientY-rect.top)/rect.height).toFixed(3)]);
  };
  const city = select({ options:[['','Custom location'], ...Object.keys(cities).map(name => [name,name])],
    value:cityAt(point) || '', onChange:name => { if (name) move(cities[name]); } });
  city.setAttribute('aria-label','City');
  const coordinate = (label, axis, limit) => h('div.row', h('label',label), h('input.grow',{
    'aria-label':label, type:'number', step:'any', min:-limit, max:limit, value:point[axis],
    onchange:e => {
      const input = e.target;
      if (!input.value || !input.validity.valid) { input.value=point[axis]; toast('Enter a value from −'+limit+' to '+limit+'.','err'); return; }
      const pair=[...point]; pair[axis]=Number(input.value); move(pair);
    }
  }));
  return section('Route', h('div.row',stops), map, h('div.hint','Choose a stop, then click the map or set its location below.'),
    h('div.row',city), coordinate('Latitude',1,90), coordinate('Longitude',0,180),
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

import { store, select, undo, redo } from '../src/js/state.js';
import { insertItem } from '../src/js/actions.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { titleById } from '../src/js/templates/titles.js';
import { conditions, weatherIcon } from '../src/js/templates/weather.js';

const wait = () => new Promise(resolve => setTimeout(resolve, 220));
function check(ok, msg) { if (!ok) throw Error(msg); }
async function insert(id, template) {
  await insertItem({kind:'pack', id});
  const clip = store.project.clips.find(c => c.template === template);
  check(clip, template);
  select(clip.id);
  store.emit('inspect', 'text');
  await wait();
  return clip;
}
const cv = document.createElement('canvas');
cv.width = 960; cv.height = 540;
const ctx = cv.getContext('2d');
let text = '';
const fill = ctx.fillText;
ctx.fillText = function(s, ...args) { text += s; fill.call(this, s, ...args); };
function render(clip, time) {
  text = '';
  drawTemplateTo(ctx, clip, cv.width, cv.height, clip.start + time);
  return text;
}
function type(box, value) {
  box.focus(); box.value = value;
  box.dispatchEvent(new Event('input')); box.blur();
}
try {
  document.querySelector('.start button.primary')?.click();
  const weather = await insert('news-weather', 'seq-news-weather-motion');
  const days = () => document.querySelectorAll('.insp-body .forecast-day');
  check(days().length === 5, 'five rows');
  const expected = weather.params.texts[12].split(' ');
  for (const [i, value] of ['partly', 'snow', 'storm', 'fog', 'night'].entries()) {
    const picker = days()[i].querySelector('select');
    check(picker.clientWidth > 60 && picker.closest('.sec').scrollWidth <= picker.closest('.sec').clientWidth + 2, 'forecast row fits');
    picker.value = value;
    picker.dispatchEvent(new Event('change'));
    await wait();
    expected[i] = value;
    check(weather.params.texts[12] === expected.join(' '), 'independent day ' + i);
  }
  undo(); await wait();
  check(days()[4].querySelector('select').value === 'sun', 'undo weather');
  redo(); await wait();
  check(days()[4].querySelector('select').value === 'night', 'redo weather');
  for (const [i, temp] of ['4°C', '−2°C', '9°C', '7°C', '3°C'].entries()) {
    type(days()[i].querySelectorAll('textarea')[1], temp);
    await wait();
  }
  const saved = JSON.parse(JSON.stringify(store.project.clips.find(c => c.id === weather.id)));
  check(saved.params.texts[12] === expected.join(' ') && render(saved, 3).includes('9°C'), 'saved forecast');
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#0e2440'; ctx.fillRect(0,0,960,540);
  const out = decodeURIComponent(new URL('./out/', import.meta.url).pathname);
  await window.native.writeText(out+'forecast.b64', cv.toDataURL().split(',')[1]);
  const icons = new Set();
  for (const [kind] of conditions) {
    ctx.clearRect(0,0,960,540);
    weatherIcon(ctx, kind, 100, 100, 80);
    icons.add(cv.toDataURL());
  }
  check(icons.size === conditions.length, 'distinct weather icons');

  const big = await insert('intro-pro-count', 'seq-count');
  const box = [...document.querySelectorAll('.insp-body .hint')].find(e => e.textContent === 'Count to')?.nextElementSibling;
  check(box, 'Count to field');
  type(box, '$12,345.67'); await wait();
  for (const [id, i] of [['seq-count',3],['seq-count-end',3],['seq-biz-kpi',1],['seq-donut',3],['seq-game-loot',1]]) {
    const tpl = titleById(id);
    const clip = id === 'seq-count' ? big : {type:'title', template:id, start:0, duration:tpl.dur, params:{texts:[...tpl.texts]}};
    if (clip !== big) clip.params.texts[i] = '$12,345.67';
    const values = [.85, 1.2, 2.5].map(t => Number(render(clip,t).match(/\$([\d,]+\.\d\d)/)?.[1].replaceAll(',','')));
    check(values[0] > 0 && values[0] < values[1] && values[1] < values[2] && values[2] === 12345.67, id + ' ' + values.join('/') + ' ' + text);
  }
  for (const count of [0, 310]) {
    const likes = {type:'element', template:'el-like-count', start:0, duration:1, params:{count}};
    check(render(likes,.7).endsWith(String(count)), 'likes ' + count);
  }
  const film = {type:'background',template:'bg-reel',start:0,duration:5,params:{startNumber:8}};
  check(render(film, .1)==='8' && render(film, 2.6)==='4' && render(film, 4.9)==='1', 'film countdown');
  console.log('[test] ALL OK');
  window.native.selftestDone(0);
} catch (e) {
  console.log('[test] FAILED', e.message, e.stack);
  window.native.selftestDone(1);
}

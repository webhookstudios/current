import { editorReady } from '../src/js/app.js';
import { app, insertItem } from '../src/js/actions.js';
import { changed, clipById, redo, select, store, trackById, undo } from '../src/js/state.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { projectDocument } from '../src/js/engine/pack-paths.js';

const check = (ok, message) => { if (!ok) throw Error(message); };
const pressDelete = repeat => document.dispatchEvent(new KeyboardEvent('keydown', {key:'Delete', bubbles:true, repeat}));
const clickPiece = selector => {
  const el = document.querySelector(selector);
  check(el, 'missing piece '+selector);
  el.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, button:0}));
  window.dispatchEvent(new PointerEvent('pointerup'));
  check(el.classList.contains('sel'), 'piece not selected');
  return el.dataset.piece;
};
function resizeSelected() {
  const box = document.querySelector('.part.sel').getBoundingClientRect();
  const handle = document.querySelector('.part.sel [data-corner="1-1"]');
  check(handle,'missing resize handle');
  const r = handle.getBoundingClientRect();
  const x = r.left+r.width/2, y = r.top+r.height/2;
  handle.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,clientX:x,clientY:y}));
  window.dispatchEvent(new PointerEvent('pointermove',{
    clientX:x+.5*(x-box.left-box.width/2), clientY:y+.5*(y-box.top-box.height/2),
  }));
  window.dispatchEvent(new PointerEvent('pointerup'));
}
function rotateSelected() {
  const box = document.querySelector('.part.sel');
  const handle = box.querySelector('.piece-rotate');
  check(handle,'missing rotation handle');
  const rect = box.getBoundingClientRect(), r = handle.getBoundingClientRect();
  const cx = rect.x+rect.width/2, cy = rect.y+rect.height/2;
  const x = r.x+r.width/2, y = r.y+r.height/2;
  handle.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,clientX:x,clientY:y}));
  window.dispatchEvent(new PointerEvent('pointermove',{clientX:cx-(y-cy),clientY:cy+x-cx}));
  window.dispatchEvent(new PointerEvent('pointerup'));
}

try {
  await editorReady;
  document.querySelector('.start button.primary').click();
  await insertItem({kind:'pack', id:'intro-travel'},{time:0});
  const id = store.project.clips.find(c=>c.template==='travel-notes').id;
  const clip = () => clipById(id);
  select(id);
  app.player.seek(2.5);
  const cv = document.createElement('canvas');
  cv.width = 640; cv.height = 360;
  const ctx = cv.getContext('2d');
  function render() {
    const parts = [];
    drawTemplateTo(ctx, clip(), cv.width, cv.height, 2.5, parts);
    return {parts, image: cv.toDataURL()};
  }

  const count = store.project.clips.length;
  const initial = render();
  const imageKey = clickPiece('.part.t-image');
  resizeSelected();
  const enlarged = render();
  const widthOf = (result,key) => result.parts.find(p=>p.key===key)?.w;
  check(Math.abs(clip().params.pieceScales[imageKey]-1.5)<.04 &&
    widthOf(enlarged,imageKey)>widthOf(initial,imageKey)*1.4 &&
    enlarged.image!==initial.image, 'photo did not resize');
  check(initial.parts.filter(p=>p.key!==imageKey).every(p=>p.w===widthOf(enlarged,p.key)), 'photo resize changed a sibling piece');
  check(projectDocument(store.project,'/tmp/piece-test.splice').clips.find(c=>c.id===id).params.pieceScales[imageKey],
    'photo size missing from document');
  undo();
  check(render().image===initial.image,'undo did not restore photo size');
  redo();
  check(render().image===enlarged.image,'redo did not restore enlarged photo');
  undo();
  clickPiece('.part.t-image');
  rotateSelected();
  const rotated = render();
  check(clip().params.pieceRotations[imageKey]===90 && clip().transform.rotation===0 &&
    rotated.parts.find(p=>p.key===imageKey).angle===90 && rotated.image!==initial.image,'photo did not rotate independently');
  check(rotated.parts.filter(p=>p.key!==imageKey).every(p=>p.angle===0),'rotation changed sibling pieces');
  check(document.querySelector('.part.sel').style.transform==='rotate(90deg)','rotation handle did not follow the piece');
  check(projectDocument(store.project,'/tmp/piece-test.splice').clips.find(c=>c.id===id).params.pieceRotations[imageKey]===90,
    'rotation missing from document');
  undo();
  check(render().image===initial.image,'undo did not restore orientation');
  redo();
  check(render().image===rotated.image,'redo did not restore orientation');
  undo();
  clickPiece('.part.t-image');
  pressDelete(false);
  pressDelete(true);
  const withoutPhoto = render();
  check(store.project.clips.length===count, 'whole clip was deleted');
  check(!withoutPhoto.parts.some(p=>p.key===imageKey) && initial.image!==withoutPhoto.image, 'photo still drawn');
  check(withoutPhoto.parts.filter(p=>p.type==='text').length===3, 'journal text was removed');
  const doc = projectDocument(store.project, '/tmp/piece-test.splice');
  check(doc.clips.find(c=>c.id===id).params.hiddenPieces[imageKey], 'deletion missing from document');
  undo();
  check(render().image===initial.image, 'undo did not restore photo');
  redo();
  check(render().image===withoutPhoto.image, 'redo did not remove photo');

  clip().params.texts[0] = 'Along the river\nVenice';
  changed();
  const line = clickPiece('.part.t-text[data-piece$=":0"]');
  const nextLine = line.replace(/:0$/, ':1');
  const beforeLine = render();
  resizeSelected();
  const largerLine = render();
  check(widthOf(largerLine,line)>widthOf(beforeLine,line)*1.4 &&
    widthOf(largerLine,nextLine)===widthOf(beforeLine,nextLine) &&
    largerLine.image!==beforeLine.image,'multiline text resized as a block');
  rotateSelected();
  const turnedLine = render();
  check(turnedLine.parts.find(p=>p.key===line).angle===90 &&
    turnedLine.parts.find(p=>p.key===nextLine).angle===0 &&
    turnedLine.image!==largerLine.image,'multiline text did not rotate independently');
  const decoration = clickPiece('.part.t-shape');
  const beforeDecoration = render();
  resizeSelected();
  check(widthOf(render(),decoration)>widthOf(beforeDecoration,decoration)*1.4,'decoration did not resize');
  clickPiece(`.part[data-piece="${line}"]`);
  const track = trackById(clip().trackId);
  track.locked = true;
  pressDelete(false);
  check(!clip().params.hiddenPieces[line], 'locked clip changed');
  track.locked = false;
  pressDelete(false);
  const afterLine = render();
  check(afterLine.image!==beforeLine.image && !afterLine.parts.some(p=>p.key===line)
    && afterLine.parts.some(p=>p.key===nextLine), 'both text lines changed or the selected line stayed visible');

  select(id);
  pressDelete(false);
  check(!clip() && store.project.clips.length===count-1, 'timeline selection could not delete whole clip');
  console.log('[test] ALL OK');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }

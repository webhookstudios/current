// A demo is assembled in a fresh project. No changes to the open timeline
// until every source has been loaded and the soundtrack has been prepared.
import { newProject, makeClip } from '../state.js';
import { probe } from '../engine/media.js';
import { titleById } from './titles.js';
import { elementById } from './elements.js';
import { AUDIO_LIBRARY, libraryAudioPath } from './audiolib.js';
import { scenePhotos } from './photo-scenes.js';

export const DEMOS = [
  {id:'soundings', name:'Snow to Sea', style:'Essential', music:'m-acoustic',
    desc:'Follow the water from a high mountain pass to the coast.',
    shots:[
      ['alpine','open','Snow to Sea','FIELD NOTES / 01'],
      ['dusk','chapter','The descent','CHAPTER 01'],
      ['highway','graphic','ink-compass',.29,.25],
      ['shore','callout','Low tide','AT FIRST LIGHT'],
      ['venice','lt','The lagoon','Venice, Italy'],
      ['shore','credit','Nora Bell','FIELD PRODUCER','Finn Reid','SOUND RECORDIST'],
      ['flight','outro','Island skies','NEXT EPISODE'],
    ]},
  {id:'ledger',name:'City Connections',style:'Professional',music:'m-focus',
    desc:'A transport briefing with a location marker and a summary slide.',
    shots:[
      ['city','open','City connections','MOBILITY BRIEF'],
      ['flight','chapter','Getting around','SECTION 01'],
      ['highway','callout','By road','REGIONAL LINKS'],
      ['venice','graphic','ink-pin',.08,.03],
      ['venice','lt','Venice','Water transport'],
      ['city','credit','Mina Shah','RESEARCH','Elliot Kim','EDITOR'],
      ['downtown','outro','Questions?','mobility@example.com'],
    ]},
  {id:'nocturne',name:'Night Shift',style:'Cinematic',music:'m-jazz',
    desc:'A late-night city portrait with film grain and highlight halation.',
    shots:[
      ['downtown','open','Night Shift','A SHORT FILM'],
      ['dusk','chapter','Last Light','ACT I'],
      ['city','callout','Midtown','11:47 PM'],
      ['downtown','graphic','ink-meters',0,.22],
      ['city','lt','The skyline','Before sunrise'],
      ['downtown','credit','Lena Park','DIRECTED BY','Leon Vale','CINEMATOGRAPHY'],
      ['city','outro','The End','NIGHT SHIFT'],
    ]},
  {id:'overprint',name:'Road Prints',style:'Creative',music:'m-funk',
    desc:'Turn a road trip into a print series with halftone and paper textures.',
    shots:[
      ['highway','open','ROAD PRINTS','Studio sessions'],
      ['alpine','chapter','THE OUTLINE','Pass one'],
      ['alpine','graphic','ink-trace',0,.14],
      ['dusk','callout','ADD INK','Pass two'],
      ['highway','lt','FINAL PROOF','On cotton paper'],
      ['alpine','credit','MIRA WELLS','Printmaker','JO LEE','Art direction'],
      ['highway','outro','ON THE ROAD','More prints next week'],
    ]},
  {id:'matinee',name:'Weekend Away',style:'Playful',music:'m-bossa',
    desc:'A holiday home movie with a ticket opener and a marquee finish.',
    shots:[
      ['flight','open','Weekend Away','ADMIT ONE'],
      ['venice','chapter','Canal Ride','REEL ONE'],
      ['venice','graphic','ink-frame',0,0],
      ['shore','callout','Beach day!','REEL TWO'],
      ['shore','lt','Penny Lane','Your host'],
      ['dusk','credit','Penny Lane','HOST','Jules Hall','CAMERA'],
      ['flight','outro','The End!','THANKS FOR COMING'],
    ]},
];

export function photoPath(id) {
  const path=decodeURIComponent(new URL('../../img/scenes/'+id+'.jpg',import.meta.url).pathname);
  return path.replace(/^\/(?=[a-z]:\/)/i,'');
}

export async function buildDemo(demo) {
  const p=newProject({name:demo.name, fps:24});
  const [art,titles,base,audio]=p.tracks;
  art.name='Graphics'; titles.name='Titles'; base.name='Photography'; audio.name='Score';
  const stills=new Map();
  let start=0;
  for(const [id,role,...values] of demo.shots) {
    if(!stills.has(id)) {
      const media=await probe(photoPath(id));
      media.name=scenePhotos[id];
      stills.set(id,media); p.media.push(media);
    }
    const m=stills.get(id), graphic=role==='graphic';
    const duration=role==='credit'?4:graphic?2.5:3;
    const photo=makeClip('image',{mediaId:m.id,trackId:base.id,name:m.name,start,duration});
    const ratio=m.width/m.height/(p.width/p.height);
    photo.transform.scale=Math.max(ratio,1/ratio);
    photo.anim.loop=['ken-burns-in','pan-left','ken-burns-out','pan-right'][p.clips.length/2%4];
    if(start) photo.tIn={id:'dissolve',duration:.5};
    if(demo.id==='nocturne') {
      photo.effects.push({id:'film-halation',amount:.66},{id:'negative-grain',amount:.23});
    } else if(demo.id==='overprint') {
      photo.effects.push({id:role==='lt'?'cotton-stock':'print-dots',amount:role==='lt' ? .76:.44});
    }
    const tpl=graphic?elementById(values[0]):titleById(role+'-'+demo.id);
    const layer=makeClip(graphic?'element':'title',{template:tpl.id,trackId:graphic?art.id:titles.id,
      start,duration,name:tpl.name,params:{colors:[...tpl.colors]}});
    if(graphic) {
      Object.assign(layer.transform,{x:values[1],y:values[2],scale:values[0]==='ink-frame'?1:.52});
      Object.assign(layer.anim,{in:'fade',inDur:.25,out:'fade',outDur:.35});
    } else layer.params.texts=values;
    p.clips.push(photo,layer);
    start+=duration;
  }
  const song=AUDIO_LIBRARY.find(item=>item.id===demo.music);
  const score=await probe(await libraryAudioPath(song));
  score.name=song.name; score.library=song.id;
  p.media.push(score);
  const music=makeClip('audio',{name:song.name,mediaId:score.id,trackId:audio.id,start:0,duration:Math.min(score.duration,start)});
  Object.assign(music,{volume:.54,fadeIn:.35,fadeOut:1.7});
  p.clips.push(music);
  return p;
}

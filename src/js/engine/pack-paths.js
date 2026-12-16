// Keep references relative when saving beside the extracted Media folder.
// A Save As outside that folder retains the original resolved media paths.
function parent(path) {
  return path.slice(0,Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'))+1);
}
const bundled = /^Media\/[a-z0-9_-]+\.(?:jpg|wav)$/i;

export function resolvePackMedia(project,path) {
  if(project.mediaLayout!=='current-pack-v1') return;
  const dir=parent(path);
  for(const m of project.media) {
    if(bundled.test(m.path)) m.path=dir+m.path.replace('/',dir.endsWith('\\')?'\\':'/');
  }
}

export function projectDocument(project,path) {
  if(project.mediaLayout!=='current-pack-v1') return {app:'splice',...project};
  const dir=parent(path);
  return {app:'splice',...project,media:project.media.map(m=>{
    const relative=m.path.slice(dir.length).replace(/\\/g,'/');
    return m.path.startsWith(dir)&&bundled.test(relative)?{...m,path:relative}:m;
  })};
}

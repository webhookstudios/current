"""Run tests/demo-projects.js in Current first, then build offline project ZIPs."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json

root = Path(__file__).resolve().parents[1]
out = root / 'tests' / 'out'
folder = out / 'demo-packs'
folder.mkdir(exist_ok=True)
projects = json.loads((out / 'demo-build.json').read_text())
sources = (root / 'src/img/scenes/SOURCES.md').read_text()
intro = """Open these projects in the local Current build with the 8E demo gallery.
Extract the ZIP first. Keep the Media folder beside the .splice files.
In Current, choose Open Project and select a .splice file. Use Save As to
work on a copy. Keep the original media in place when saving elsewhere.

The Photography, Titles, Graphics and Score tracks can be edited separately.
Select a title to rewrite its text or change colours. Use the graphic's Style
panel to adjust the artwork. Select a photo to edit motion or effects.

The photographs come from Current's bundled CC0 scene collection. See
SOURCES.md for the source records. The WAV files were generated from
Current's built-in music library. No font files or third-party music downloads
are included. Project credits and contact details are illustrative.
"""

def package(name, records):
    path = folder / (name + '.zip')
    assets = {}
    notes = [intro]
    with ZipFile(path,'w',ZIP_DEFLATED,compresslevel=5) as archive:
        for demo, local, portable in records:
            for media, ref in zip(local['media'],portable['media'],strict=True):
                src = Path(media['path'])
                assert src.is_file() and ref['path'] == 'Media/' + src.name
                if src.suffix == '.jpg':
                    assert src.parent.resolve() == (root/'src/img/scenes').resolve()
                else:
                    assert src.name == 'lib-' + demo['music'] + '-v2.wav'
                assert assets.setdefault(ref['path'],src) == src
            data = json.dumps(portable,indent=1,ensure_ascii=False)
            assert str(root) not in data and '/tmp/' not in data
            archive.writestr(name+'/'+demo['name']+'.splice',data)
            notes.append(demo['name']+' ('+demo['style']+')\n'+demo['desc']+'\nScore by Current, '+local['media'][-1]['name']+'\n')
        archive.writestr(name+'/README.txt','\n'.join(notes))
        archive.writestr(name+'/SOURCES.md',sources)
        for dest,src in assets.items():
            archive.write(src,name+'/'+dest)
    with ZipFile(path) as archive:
        assert archive.testzip() is None
    print(name,len(records),'projects,',len(assets),'media files')

for row in projects:
    package(row[0]['id'],[row])
package('Current-Demos',projects)

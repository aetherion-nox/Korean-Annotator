from pathlib import Path
import hashlib, io, os, urllib.request, zipfile

ROOT=Path(__file__).resolve().parent
URL='https://github.com/aetherion-nox/korean-srt-annotator/releases/download/v1.0.45/Korean-SRT-Annotator-v1.0.45.zip'
EXPECTED='5b1d129175a8c3074eca100a29f0a0c53808c2acd6189e0835a4c27acf0802df'
source=os.environ.get('KRA_RUNTIME_ZIP')
if source:
    print('Restoring verified bundled runtime from:', source)
    data=Path(source).read_bytes()
else:
    print('Downloading verified bundled runtime...')
    data=urllib.request.urlopen(URL,timeout=180).read()
if hashlib.sha256(data).hexdigest()!=EXPECTED:
    raise SystemExit('Archive checksum mismatch')
with zipfile.ZipFile(io.BytesIO(data)) as archive:
    if archive.testzip() is not None:raise SystemExit('Archive integrity check failed')
    for name in archive.namelist():
        parts=Path(name).parts[1:]
        if not parts or parts[0] not in {'runtime','icons'} or '..' in parts or name.endswith('/'):continue
        if parts==('runtime','python-sources.json'):continue
        target=ROOT.joinpath(*parts);target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(archive.read(name))
    source_json=next((n for n in archive.namelist() if n.endswith('/runtime/python-sources.json')),None)
    if source_json:
        target=ROOT/'runtime/python-sources.json'
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(archive.read(source_json))
print('Runtime restored. Refresh the Python source bundle before packaging.')

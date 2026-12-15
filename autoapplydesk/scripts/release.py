"""Build a source-only archive. Run from a reviewed, clean source tree."""
from pathlib import Path
import json, re, zipfile

root = Path(__file__).resolve().parents[1]
dest = root/'public/AutoApplyDesk-Source.zip'
config = json.loads((root/'wrangler.jsonc').read_text())
db = config['d1_databases'][0]
placeholder = 'REPLACE_WITH_YOUR_D1_DATABASE_ID'
private = [v.encode() for v in (db['database_id'],config.get('vars',{}).get('ADMIN_HASH')) if v and v != placeholder]
db['database_id'] = placeholder
config['vars'] = dict(SIGNUP='invite', BROWSER_STARTS_DAY='500')
files = ['LICENSE','README.md','package.json','package-lock.json','schema.sql','migration-010.sql','migration-012.sql','wrangler.jsonc']
for folder in ('public','src','scripts','tests','workday-helper'):
    for path in (root/folder).iterdir():
        if path.is_symlink() or not path.is_file() or path.name.startswith('.'):
            continue
        if path.suffix in ('.mjs','.js','.css','.html','.svg','.png','.txt','.json','.py') or path.name in ('_headers','Workday-Helper.zip'):
            files.append(path.relative_to(root).as_posix())
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
    for name in sorted(files):
        data = (root/name).read_bytes()
        if name == 'wrangler.jsonc':
            data = (json.dumps(config,indent=2)+'\n').encode()
        if name == 'src/google.mjs':
            data = re.sub(rb'https://autoapplydesk\.[a-zA-Z0-9-]+\.workers\.dev',b'https://autoapplydesk.example.workers.dev',data)
        if name == 'src/initial-feed.mjs':
            data = b'export const snapshot=[]\n'
        if any(secret in data for secret in private):
            raise ValueError('Private configuration in '+name)
        entry = zipfile.ZipInfo(name)
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
print('Source files',len(files))

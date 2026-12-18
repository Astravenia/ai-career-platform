from pathlib import Path
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
root=Path(__file__).resolve().parents[1]
with ZipFile(root/'public/Workday-Helper.zip','w') as out:
 for file in ('README.txt','manifest.json','popup.html','popup.mjs','apply.mjs'):
  out.writestr(ZipInfo(file),(root/'workday-helper'/file).read_bytes(),compress_type=ZIP_DEFLATED)

"""QC: build a bounded public preview; never include a future edition or original."""
import base64, hashlib, io, json, re, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import Request, urlopen, HTTPRedirectHandler, build_opener
from PIL import Image, ImageOps
MAX=200_000
ROOT=Path(__file__).resolve().parents[1]
SITE="https://revista-quilmes-conectado.pages.dev/"
R2="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/"
REF=re.compile(r"anuncios/[A-Za-z0-9._-]+\.(?:webp|png|jpe?g)",re.I)
R2REF=re.compile(re.escape(R2)+r"imagenes/qc/[0-9a-f-]{36}\.webp")
Image.MAX_IMAGE_PIXELS=20_000_000
def stamp(value):
    try:
        d=datetime.fromisoformat(value.replace("Z","+00:00"))
        return d if d.tzinfo else None
    except (ValueError,AttributeError,TypeError): return None
def active_selection(root, now):
    files=[]
    for name in ("anuncios.json","borrador.json"):
        p=root/name
        if p.exists():
            m=json.loads(p.read_text()); files.append((name,m,stamp(m.get("_publishAt"))))
    if not files or files[0][0]!="anuncios.json": raise ValueError("Sin publicación")
    candidates=[x for x in files if x[2] and x[2]<=now]
    name,m,published_at=max(candidates,key=lambda x:x[2]) if candidates else files[0]
    if name=="borrador.json" and not candidates: raise ValueError("Borrador no publicado")
    cover=m.get("_cover") or {}; month=cover.get("month")
    if not isinstance(month,str) or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])",month):
        month=(published_at or now).astimezone(timezone(timedelta(hours=-3))).strftime("%Y-%m")
    allowed=[]
    for p in range(1,min(10000,int(m.get("_pages",25)))+1):
        if int(m.get("_layouts",{}).get(str(p),2))!=1: continue
        r=(m.get(str((p-1)*6+1)) or {}).get("image")
        if isinstance(r,str) and (REF.fullmatch(r) or R2REF.fullmatch(r)) and r not in allowed: allowed.append(r)
    first=next((r for r in (cover.get("overrideImage"),cover.get("autoImage")) if r in allowed),None)
    if not first:
        # A complete first page is the default cover; never use a future draft.
        page_one=(m.get("1") or {}).get("image")
        if int(m.get("_layouts",{}).get("1",2))==1 and page_one in allowed:
            first=page_one
        else: raise ValueError("Sin portada válida")
    refs=[first]+[r for r in allowed if r!=first][:5]
    upcoming=[at for _,_,at in files if at and at>now]
    # Do not serve old preview past a scheduled transition. Refresh before expiration.
    expiry=min([now+timedelta(hours=26)]+upcoming)
    identity=hashlib.sha256(json.dumps([name,m.get("_editionId"),month,refs],ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
    return month,refs,identity,expiry
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
def fetch(ref,root):
    if REF.fullmatch(ref):
        p=root/ref
        if p.is_file():
            if p.stat().st_size>4_000_000: raise ValueError("Imagen demasiado grande")
            return p.read_bytes()
        url=SITE+ref
    elif R2REF.fullmatch(ref): url=ref
    else: raise ValueError("Referencia inválida")
    with build_opener(NoRedirect()).open(Request(url,headers={"User-Agent":"QC-public-preview"}),timeout=15) as r:
        data=r.read(4_000_001)
        if len(data)>4_000_000: raise ValueError("Imagen demasiado grande")
        return data
def package(root,now,reader=fetch,previous=None):
    month,refs,key,expiry=active_selection(root,now)
    if previous and previous.get("key")==key and stamp(previous.get("expiresAt")) and now+timedelta(hours=3)<stamp(previous["expiresAt"])<=expiry:
        b=json.dumps(previous,separators=(",",":"),ensure_ascii=True).encode()
        if len(b)<=MAX:return b
    images=[]
    for ref in refs:
        with Image.open(io.BytesIO(reader(ref,root))) as im:
            im=ImageOps.exif_transpose(im).convert("RGB")
            if im.height<=im.width: raise ValueError("Se esperaba página vertical")
            images.append(im.copy())
    # Max applies to actual serialized UTF-8 including base64 and metadata.
    for height,quality in [(560,77),(480,70),(400,65),(320,58),(240,52),(160,45),(96,35)]:
        encoded=[]
        for image in images:
            small=image.copy();small.thumbnail((height,height),Image.Resampling.LANCZOS)
            out=io.BytesIO();small.save(out,"JPEG",quality=quality,optimize=True)
            encoded.append(base64.b64encode(out.getvalue()).decode("ascii"))
        payload={"schema":1,"month":month,"key":key,"expiresAt":expiry.isoformat(),"images":encoded}
        b=json.dumps(payload,separators=(",",":"),ensure_ascii=True).encode()
        if len(b)<=MAX:return b
    raise ValueError("No se logró el límite de 200 KB")
def main():
    output=ROOT/"qc-home-preview.json"; now=datetime.now(timezone.utc)
    try: previous=json.loads(output.read_text()) if output.exists() else None
    except (ValueError,OSError): previous=None
    try: data=package(ROOT,now,previous=previous)
    except Exception as e:
        # Fail closed: never replace with originals or an unvalidated oversized pack.
        print("Miniaturas no disponibles:",type(e).__name__,file=sys.stderr);return 1
    if len(data)>MAX:raise AssertionError("200 KB")
    # Re-evaluate the active edition immediately before writing.
    if json.loads(data)["key"]!=active_selection(ROOT,datetime.now(timezone.utc))[2]:return 1
    if not output.exists() or output.read_bytes()!=data:
        temp=output.with_suffix(".tmp");temp.write_bytes(data);temp.replace(output)
    print("Paquete:",len(data),"bytes");return 0
if __name__=="__main__":sys.exit(main())

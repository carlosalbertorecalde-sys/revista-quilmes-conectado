"""Respaldo editorial local. Solo lecturas HTTP públicas; no modifica Cloudflare."""
import argparse, datetime as dt, hashlib, json, os, pathlib, re, tempfile, urllib.request, urllib.parse, zipfile
from email.utils import parsedate_to_datetime

PAGES="https://revista-quilmes-conectado.pages.dev/"
R2="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/imagenes/"
API="https://api.github.com/repos/carlosalbertorecalde-sys/revista-quilmes-conectado/"
RAW="https://raw.githubusercontent.com/carlosalbertorecalde-sys/revista-quilmes-conectado/"
NAMES=("anuncios.json","borrador.json")
MAX_IMAGE=10_000_000
MAX_TOTAL=5_000_000_000
UTC=dt.timezone.utc
AR=dt.timezone(dt.timedelta(hours=-3))
R2_KEY=re.compile(r"qc/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp")
LEGACY=re.compile(r"anuncios/[A-Za-z0-9_.-]+\.(?:webp|png|jpe?g)",re.I)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

def read(url,limit):
    req=urllib.request.Request(url,headers={"User-Agent":"Quilmes-Conectado-Respaldo/1","Cache-Control":"no-cache"})
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=30) as r:
        data=r.read(limit+1)
        if len(data)>limit: raise ValueError("Archivo supera límite")
        return data, r.headers.get("Date")

def digest(data): return hashlib.sha256(data).hexdigest()
def encoded(value): return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()
def date(value):
    d=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
    if d.tzinfo is None: raise ValueError("Fecha sin zona")
    return d

def snapshot(get):
    raw,_=get(API+"git/ref/heads/main",100000)
    head=json.loads(raw)["object"]["sha"]
    if not re.fullmatch(r"[a-f0-9]{40}",head): raise ValueError("Commit inválido")
    live=[]; pinned=[]; now=None
    for name in NAMES:
        a,header=get(PAGES+name,2_000_000)
        b,_=get(RAW+head+"/"+name,2_000_000)
        live.append(json.loads(a)); pinned.append(json.loads(b))
        if name==NAMES[0]:
            now=parsedate_to_datetime(header) if header else dt.datetime.now(UTC)
    if live!=pinned: raise ValueError("Pages y GitHub no coinciden")
    for m in live:
        if not isinstance(m,dict) or type(m.get("_pages")) is not int or not 1<=m["_pages"]<=10000 or not isinstance(m.get("_layouts"),dict):
            raise ValueError("Edición inválida")
        if "_publishAt" in m: date(m["_publishAt"])
    due=[(date(m["_publishAt"]),i) for i,m in enumerate(live) if "_publishAt" in m and date(m["_publishAt"])<=now]
    selected=max(due,key=lambda x:(x[0],-x[1]))[1] if due else 0
    viewer,_=get(RAW+head+"/index.html",2_000_000)
    deployed,_=get(PAGES+"index.html",2_000_000)
    if viewer!=deployed: raise ValueError("Visor publicado no coincide")
    return head,live,selected,now,viewer

def asset_url(ref,head):
    if not isinstance(ref,str): raise ValueError("Referencia inválida")
    if ref.startswith(R2) and R2_KEY.fullmatch(ref[len(R2):]): return ref
    if LEGACY.fullmatch(ref) and ".." not in ref: return RAW+head+"/"+ref
    raise ValueError("Imagen fuera de las ubicaciones permitidas")

def image_type(data):
    if len(data)>=12 and data[:4]==b"RIFF" and data[8:12]==b"WEBP": return "webp"
    if data.startswith(b"\x89PNG\r\n\x1a\n"): return "png"
    if data.startswith(b"\xff\xd8\xff"): return "jpg"
    raise ValueError("Imagen inválida")

def archive(folder,get=read):
    head,manifests,selected,now,viewer=snapshot(get)
    m=manifests[selected]
    refs={}
    for k,item in m.items():
        if not re.fullmatch(r"[1-9]\d*",k): continue
        if int(k)>m["_pages"]*6 or not isinstance(item,dict) or "image" not in item: raise ValueError("Espacio inválido")
        refs[k]=asset_url(item["image"],head)
    if not refs: return None
    # La edición original conserva toda su estructura; el visor local usa referencias reescritas.
    if m.get("_cover"):
        raise ValueError("Portada con estructura nueva: revisar antes de archivar")
    for a in m.get("_articles",{}).values():
        if not isinstance(a,dict) or type(a.get("start")) is not int or type(a.get("count")) is not int or a["count"]<1 or a["start"]<1 or a["start"]+a["count"]-1>m["_pages"]: raise ValueError("Informe inválido")
        for p in range(a["start"],a["start"]+a["count"]):
            if str((p-1)*6+1) not in refs: raise ValueError("Informe incompleto")
    revision=digest(encoded(m)+viewer)
    month=(date(m["_publishAt"]) if "_publishAt" in m else now).astimezone(AR).strftime("%Y-%m")
    folder=pathlib.Path(folder);folder.mkdir(parents=True,exist_ok=True)
    dest=folder/("QC_EDITORIAL_"+month+"_"+revision[:16]+".zip")
    if dest.exists():
        verify(dest,revision)
        return dest
    tmp=None
    try:
        with tempfile.NamedTemporaryFile(prefix=".qc-editorial-",suffix=".zip",dir=folder,delete=False) as f: tmp=pathlib.Path(f.name)
        hashes={}; local=json.loads(json.dumps(m)); saved={}; total=0
        with zipfile.ZipFile(tmp,"w",compression=zipfile.ZIP_DEFLATED,allowZip64=True) as z:
            def add(name,data):
                hashes[name]=digest(data);z.writestr(name,data)
            for k,url in refs.items():
                if url not in saved:
                    data,_=get(url,MAX_IMAGE)
                    total+=len(data)
                    if total>MAX_TOTAL: raise ValueError("Edición excede límite local")
                    ext=image_type(data)
                    name="anuncios/"+digest(data)+"."+ext
                    if name not in hashes: add(name,data)
                    saved[url]=name
                local[k]["image"]=saved[url]
            # El mismo visor aprobado carga anuncios.json y tolera que borrador.json no exista.
            add("index.html",viewer)
            add("anuncios.json",encoded(local))
            add("original/edicion.json",encoded(m))
            add("LEEME.txt",("Copia editorial independiente. Descomprimir en carpeta privada. Abrir con servidor HTTP local: python -m http.server 8765 --bind 127.0.0.1 y visitar http://127.0.0.1:8765/ . Cerrar el servidor al terminar. No subir esta carpeta a producción.\n").encode())
            z.writestr("integridad.json",encoded({"version":1,"revision":revision,"commit":head,"fecha":now.isoformat(),"origen":NAMES[selected],"sha256":hashes}))
        end=snapshot(get)
        if end[0]!=head or end[1]!=manifests or end[2]!=selected or end[4]!=viewer: raise ValueError("Edición cambió durante la copia")
        verify(tmp,revision)
        # Enlace atómico: no reemplaza archivos existentes, incluso con ejecuciones simultáneas.
        try: os.link(tmp,dest)
        except FileExistsError: verify(dest,revision)
        return dest
    finally:
        if tmp is not None: tmp.unlink(missing_ok=True)

def verify(path,revision=None):
    with zipfile.ZipFile(path) as z:
        names=z.namelist()
        if len(names)!=len(set(names)): raise ValueError("ZIP duplicado")
        meta=json.loads(z.read("integridad.json"))
        if revision and meta["revision"]!=revision: raise ValueError("Revisión incorrecta")
        hashes=meta["sha256"]
        if set(names)!=set(hashes)|{"integridad.json"}: raise ValueError("ZIP incompleto")
        for name,h in hashes.items():
            if digest(z.read(name))!=h: raise ValueError("Integridad incorrecta")
        original=json.loads(z.read("original/edicion.json"))
        if digest(encoded(original)+z.read("index.html"))!=meta["revision"]: raise ValueError("Revisión no coincide")
        local=json.loads(z.read("anuncios.json"))
        for k,v in local.items():
            if re.fullmatch(r"[1-9]\d*",k) and v["image"] not in hashes: raise ValueError("Imagen faltante")
        return meta

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("destino",type=pathlib.Path)
    args=p.parse_args()
    try:
        result=archive(args.destino)
        print("Copia verificada:",result.name if result else "Edición vacía; omitida")
    except Exception as e:
        raise SystemExit("Respaldo no confirmado: "+str(e))

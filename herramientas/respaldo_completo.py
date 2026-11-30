"""Motor de backup completo. Nunca envía APK ni firma a la nube."""
import base64, datetime as dt, hashlib, json, os, pathlib, re, tempfile, urllib.request, zipfile
from respaldo_editorial import archive, NoRedirect
API="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/api/"
ORIGIN="https://revista-quilmes-conectado.pages.dev"
MAX_APK=1_000_000_000
MAX_KEY=8_000_000

def digest(data): return hashlib.sha256(data).hexdigest()
def atomic_save(folder,name,data):
    folder=pathlib.Path(folder);folder.mkdir(parents=True,exist_ok=True)
    dest=folder/name
    fd,tmp=tempfile.mkstemp(prefix=".qc-",dir=folder)
    try:
        with os.fdopen(fd,"wb") as f:f.write(data);f.flush();os.fsync(f.fileno())
        try:os.link(tmp,dest)
        except FileExistsError:pass
        if dest.read_bytes()!=data:raise ValueError("Copia existente no coincide")
        return dest
    finally:pathlib.Path(tmp).unlink(missing_ok=True)

def read_source(path,limit):
    p=pathlib.Path(path)
    if not p.is_file():raise ValueError("Archivo de origen no disponible")
    before=p.stat()
    if before.st_size<1 or before.st_size>limit:raise ValueError("Tamaño fuera de rango")
    with p.open("rb") as f:data=f.read(limit+1)
    after=p.stat()
    if len(data)!=before.st_size or (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):raise ValueError("Archivo cambió durante lectura")
    return data

def backup_apk(source,folder):
    import io
    p=pathlib.Path(source)
    if p.suffix.lower()!=".apk":raise ValueError("Seleccionar APK")
    data=read_source(p,MAX_APK)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if "AndroidManifest.xml" not in z.namelist() or z.testzip() is not None:raise ValueError("APK inválida")
    return atomic_save(folder,"QC_APK_"+digest(data)+".apk",data)

def new_recovery(public_path,private_path,password):
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives import serialization as ser
    public_path=pathlib.Path(public_path);private_path=pathlib.Path(private_path)
    if len(password)<16 or public_path.exists() or private_path.exists():raise ValueError("Clave de recuperación no válida o existente")
    key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
    private=key.private_bytes(ser.Encoding.PEM,ser.PrivateFormat.PKCS8,ser.BestAvailableEncryption(password.encode()))
    public=key.public_key().public_bytes(ser.Encoding.PEM,ser.PublicFormat.SubjectPublicKeyInfo)
    # Primero la clave privada protegida, sin sobrescribir.
    atomic_save(private_path.parent,private_path.name,private)
    atomic_save(public_path.parent,public_path.name,public)
    return public_path

def backup_signature(source,folder,public_path):
    from cryptography.hazmat.primitives import serialization as ser, hashes
    from cryptography.hazmat.primitives.asymmetric import padding,rsa
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    p=pathlib.Path(source)
    if p.suffix.lower() not in (".jks",".keystore",".p12",".pfx"):raise ValueError("Formato de firma no admitido")
    data=read_source(p,MAX_KEY)
    pub=ser.load_pem_public_key(pathlib.Path(public_path).read_bytes())
    if not isinstance(pub,rsa.RSAPublicKey) or pub.key_size<3072:raise ValueError("Clave pública inválida")
    fp=digest(pub.public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo))
    # Un archivo nuevo por ejecución: no confiar en una copia previa no descifrada.
    key=AESGCM.generate_key(bit_length=256);nonce=os.urandom(12)
    meta={"version":1,"recipient":fp,"suffix":p.suffix.lower(),"sha256":digest(data)}
    aad=json.dumps(meta,sort_keys=True,separators=(",",":")).encode()
    cipher=AESGCM(key).encrypt(nonce,data,aad)
    wrapped=pub.encrypt(key,padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
    def b64(x):return base64.b64encode(x).decode("ascii")
    body=json.dumps({**meta,"nonce":b64(nonce),"wrapped":b64(wrapped),"cipher":b64(cipher)},separators=(",",":")).encode()
    # No se escribe el archivo original sin cifrar en el destino.
    name="QC_FIRMA_"+dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S")+"_"+digest(body)[:16]+".json"
    return atomic_save(folder,name,body)

def recover_signature(source,private_path,password,destination):
    from cryptography.hazmat.primitives import serialization as ser, hashes
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    e=json.loads(read_source(source,12_000_000))
    meta={k:e[k] for k in ("version","recipient","suffix","sha256")}
    if meta["version"]!=1 or meta["suffix"] not in (".jks",".keystore",".p12",".pfx"):raise ValueError("Formato inválido")
    private=ser.load_pem_private_key(read_source(private_path,100_000),password.encode())
    if digest(private.public_key().public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo))!=meta["recipient"]:raise ValueError("Clave no coincide")
    decode=lambda v:base64.b64decode(e[v],validate=True)
    key=private.decrypt(decode("wrapped"),padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
    aad=json.dumps(meta,sort_keys=True,separators=(",",":")).encode()
    data=AESGCM(key).decrypt(decode("nonce"),decode("cipher"),aad)
    if digest(data)!=meta["sha256"]:raise ValueError("Firma alterada")
    dest=pathlib.Path(destination)
    if dest.suffix.lower()!=meta["suffix"] or dest.exists():raise ValueError("Destino ya existe o extensión incorrecta")
    return atomic_save(dest.parent,dest.name,data)

def commercial_request(route,token,method):
    if route not in ("respaldo-manual","respaldo-exportar"):raise ValueError("Ruta inválida")
    if not re.fullmatch(r"[A-Za-z0-9_]{20,255}",token):raise ValueError("Credencial inválida")
    req=urllib.request.Request(API+route,headers={"Authorization":"Bearer "+token,"Origin":ORIGIN,"Cache-Control":"no-store","User-Agent":"QC-Backup/1"},method=method)
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=90) as r:
        data=r.read(4_000_257)
        if len(data)>4_000_256:raise ValueError("Respuesta demasiado grande")
        return data,r.headers

def backup_commercial(folder,token,request=commercial_request):
    data,_=request("respaldo-manual",token,"POST")
    state=json.loads(data)
    if state.get("realizado") is not True or state.get("estado")!="confirmado":raise ValueError("Respaldo comercial no confirmado")
    body,headers=request("respaldo-exportar",token,"GET")
    m=re.fullmatch(r'attachment; filename="QC_RESPALDO_(\d{4}-\d{2}-\d{2})\.json"',headers.get("Content-Disposition",""))
    if not m or headers.get("Content-Type")!="application/octet-stream":raise ValueError("Exportación inválida")
    e=json.loads(body)
    if e.get("version")!=1 or not re.fullmatch(r"[a-f0-9]{24}",e.get("iv","")) or not re.fullmatch(r"(?:[a-f0-9]{2}){16,}",e.get("cipher","")):raise ValueError("Copia cifrada inválida")
    return atomic_save(folder,"QC_RESPALDO_"+m[1]+"_"+digest(body)[:16]+".json",body)

def complete(config,token,editorial=archive,commercial=backup_commercial,apk=backup_apk,signature=backup_signature):
    dest=pathlib.Path(config["destino"])
    if not dest.is_absolute() or not dest.is_dir():raise ValueError("Destino no disponible")
    jobs={
      "comercial":lambda:commercial(dest/"Comercial",token),
      "editorial":lambda:editorial(dest/"Editorial"),
      "apk":lambda:apk(config["apk"],dest/"APK"),
      "firma":lambda:signature(config["firma"],dest/"Firma",config["publica"])
    }
    result={}
    for name,job in jobs.items():
        try:
            file=job()
            result[name]={"estado":"verificado" if file else "sin-contenido","archivo":file.name if file else None}
        except Exception:
            result[name]={"estado":"error","archivo":None}
    return {"estado":"verificado" if all(x["estado"]=="verificado" for x in result.values()) else "parcial","componentes":result}

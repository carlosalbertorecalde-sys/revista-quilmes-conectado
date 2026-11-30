import os,json,urllib.request,urllib.error,time
BASE="https://api.cloudflare.com/client/v4/accounts/63e748e62304c244f40ea6cbde655bef"
WORKER=BASE+"/workers/scripts/revista-quilmes-r2"
PAGES=BASE+"/pages/projects/revista-quilmes-conectado"
LIVE="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev"
OLD="46459c39-c77b-47cf-bcfc-5602dd2faa91"
NEW="27af4cdc-9c05-480f-99f7-b267127f70e9"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
op=urllib.request.build_opener(NoRedirect())
def request(url,token=None,method="GET",payload=None):
    h={"User-Agent":"Mozilla/5.0","Accept":"application/json","Cache-Control":"no-cache"}
    if token:h["Authorization"]="Bearer "+token
    if payload is not None:h["Content-Type"]="application/json"
    try:
        with op.open(urllib.request.Request(url,headers=h,method=method,data=json.dumps(payload).encode() if payload is not None else None),timeout=20) as r:return r.status,json.load(r)
    except urllib.error.HTTPError as e:return e.code,None
def api(url,token,method="GET",payload=None):
    code,d=request(url,token,method,payload)
    if code!=200 or not d or not d.get("success"):raise RuntimeError("Cloudflare API HTTP "+str(code))
    return d["result"]
def w(path,method="GET",payload=None):return api(WORKER+path,os.environ["CF_WORKER"],method,payload)
def active():
    d=w("/deployments")
    ds=d["deployments"] if isinstance(d,dict) else d
    latest=sorted(ds,key=lambda x:x["created_on"],reverse=True)[0]
    v=latest["versions"]
    assert len(v)==1 and v[0]["percentage"]==100
    return v[0]["version_id"]
def page_state():
    p=api(PAGES,os.environ["CF_PAGES"])
    assert p["production_branch"]=="main"
    for env in ("preview","production"):
        cfg=p["deployment_configs"][env]
        val=(cfg.get("env_vars") or {}).get("QC_ADVERTISERS_ENABLED") or {}
        assert val.get("value") in (None,"0")
    return p["canonical_deployment"]["id"]
def verify_bindings():
    prev=None
    for ver in (OLD,NEW):
        d=w("/versions/"+ver)
        b={x["name"]:x for x in d["resources"]["bindings"]}
        for k,v in {"QC_ACTIVAR":"1","QC_MONITOR_ACTIVO":"1","QC_LIMPIEZA_AUTOMATICA":"1","QC_AVISOS_ACTIVOS":"0","QC_REVISION_ACTIVA":"0"}.items():assert b[k]["text"]==v
        for k in ("QC_MONITOR_SECRET","QC_PREVIEW_SECRET"):assert b[k]["type"]=="secret_text"
        assert b["QC_IMAGENES"]["bucket_name"]=="quilmes-conectado-imagenes"
        assert b["QC_CUOTA"]["type"]=="durable_object_namespace"
        if ver==OLD:prev=b["QC_CUOTA"]
        else:
            assert b["QC_ADVERTISERS"]["bucket_name"]=="quilmes-conectado-anunciantes-privado"
            assert b["QC_R2_PRUEBAS"]["bucket_name"]=="quilmes-conectado-pruebas"
            assert b["QC_PORTAL_INTERNO"]["text"]=="0" and b["QC_CUOTA_CONJUNTA_READY"]["text"]=="1"
            for k in ("namespace_id","class_name","script_name"):assert b["QC_CUOTA"].get(k)==prev.get(k)
def check(minimum):
    status,h=request(LIVE+"/health")
    assert status==200 and h["cargasHabilitadas"] and h["control"] and h["vinculacion"], "salud del Worker"
    status,m=request(LIVE+"/monitor/estado",os.environ["QC_MONITOR_SECRET"])
    assert status==200 and m["version"]==1 and type(m["bytes"]) is int and minimum<=m["bytes"]<9000000000 and m["limite"]==9000000000, "monitor de cuota; HTTP "+str(status)
    status,_=request(LIVE+"/monitor/estado")
    assert status==401, "monitor sin autenticacion"
    status,_=request(LIVE+"/portal/put",method="POST",payload={})
    assert status==404, "ruta publica interna"
    return m["bytes"]
def deploy(ver,message):
    d=w("/deployments","POST",{"strategy":"percentage","versions":[{"version_id":ver,"percentage":100}],"code_update_strategy":{"mode":"immediate"},"annotations":{"workers/message":message}})
    print("Solicitud de despliegue aceptada; se verificará por GET independiente.",flush=True)
current=active()
print("Version activa antes de continuar:",current,flush=True)
assert current in (OLD,NEW)
verify_bindings()
page=page_state()
before=check(0)
assert before<9000000000-23
print("Precondiciones confirmadas: version anterior activa, portal cerrado, estado inicial bytes:",before,flush=True)
try:
    if current==OLD:deploy(NEW,"QC cuota conjunta tres R2; portal cerrado")
    for i in range(8):
        try:
            assert active()==NEW, "version activa"
            n=check(23)
            assert page_state()==page, "Pages produccion"
            print("CONFIRMADO: controlador conjunto activo al 100%, monitor autenticado, bytes:",n,flush=True)
            print("CONFIRMADO: portal cerrado y Pages produccion intacta.",flush=True)
            break
        except Exception as e:
            print("Comprobacion",i+1,type(e).__name__,str(e) if isinstance(e,AssertionError) else "",flush=True)
            time.sleep(5)
    else:raise RuntimeError("No se confirma el contador conjunto")
except Exception as e:
    print("Activacion no confirmada:",type(e).__name__,flush=True)
    current=active()
    if current==NEW:
        assert page_state()==page
        deploy(OLD,"QC retorno preventivo; portal siempre cerrado")
        for i in range(8):
            try:
                assert active()==OLD
                check(0)
                print("RETORNO CONFIRMADO: version anterior activa.",flush=True)
                break
            except Exception:time.sleep(5)
        else:raise RuntimeError("Retorno no verificable; inspeccion requerida")
    elif current==OLD:print("Version anterior permanece activa.",flush=True)
    else:raise RuntimeError("Version inesperada; no se escribe")
    raise SystemExit(1)

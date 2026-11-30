import os,json,urllib.request,urllib.error,time,sys,pathlib
BASE="https://api.cloudflare.com/client/v4/accounts/63e748e62304c244f40ea6cbde655bef"
WORKER=BASE+"/workers/scripts/revista-quilmes-r2"
PAGES=BASE+"/pages/projects/revista-quilmes-conectado"
LIVE="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev"
OLD="27af4cdc-9c05-480f-99f7-b267127f70e9"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
op=urllib.request.build_opener(NoRedirect())
def req(url,token=None,method="GET",payload=None):
    h={"User-Agent":"Mozilla/5.0","Accept":"application/json","Cache-Control":"no-cache"}
    if token:h["Authorization"]="Bearer "+token
    if payload is not None:h["Content-Type"]="application/json"
    try:
        with op.open(urllib.request.Request(url,headers=h,method=method,data=json.dumps(payload).encode() if payload is not None else None),timeout=20) as r:
            return r.status,json.loads(r.read())
    except urllib.error.HTTPError as e:return e.code,None
def api(url,token,method="GET",payload=None):
    code,d=req(url,token,method,payload)
    if code!=200 or not d or not d.get("success"):raise RuntimeError("Cloudflare API HTTP "+str(code))
    return d["result"]
def w(path,method="GET",payload=None):return api(WORKER+path,os.environ["CF_WORKER"],method,payload)
def active():
    d=w("/deployments")
    ds=d["deployments"] if isinstance(d,dict) else d
    v=sorted(ds,key=lambda x:x["created_on"],reverse=True)[0]["versions"]
    assert len(v)==1 and v[0]["percentage"]==100
    return v[0]["version_id"]
def latest():
    d=w("/versions")
    return (d["items"] if isinstance(d,dict) else d)[0]["id"]
def pages():
    p=api(PAGES,os.environ["CF_PAGES"])
    assert p["production_branch"]=="main"
    for env in ("preview","production"):
        x=p["deployment_configs"][env]
        assert ((x.get("env_vars") or {}).get("QC_ADVERTISERS_ENABLED") or {}).get("value") in (None,"0")
        assert ((x.get("env_vars") or {}).get("QC_PORTAL_QA_ENABLED") or {}).get("value") in (None,"0")
    return p["canonical_deployment"]["id"]
def binding(ver):
    return {x["name"]:x for x in w("/versions/"+ver)["resources"]["bindings"]}
def verify(ver,qa):
    b=binding(ver)
    expected={"QC_ACTIVAR":"1","QC_MONITOR_ACTIVO":"1","QC_LIMPIEZA_AUTOMATICA":"1","QC_AVISOS_ACTIVOS":"0","QC_REVISION_ACTIVA":"0","QC_CUOTA_CONJUNTA_READY":"1","QC_PORTAL_INTERNO":"0"}
    if qa:expected.update({"QC_PORTAL_QA":"0","QC_PORTAL_ADMIN_READONLY":"1"})
    buckets={"QC_IMAGENES":"quilmes-conectado-imagenes","QC_ADVERTISERS":"quilmes-conectado-anunciantes-privado","QC_R2_PRUEBAS":"quilmes-conectado-pruebas"}
    assert set(b)==set(expected)|set(buckets)|{"QC_MONITOR_SECRET","QC_PREVIEW_SECRET","QC_CUOTA"}
    for k,v in expected.items():assert b[k]["text"]==v
    for k,v in buckets.items():assert b[k]["bucket_name"]==v
    for k in ("QC_MONITOR_SECRET","QC_PREVIEW_SECRET"):assert b[k]["type"]=="secret_text"
    assert b["QC_CUOTA"]["type"]=="durable_object_namespace"
    return {k:b["QC_CUOTA"].get(k) for k in ("namespace_id","class_name","script_name")}
def check():
    status,h=req(LIVE+"/health")
    assert status==200 and all(h[k] for k in ("vinculacion","control","cargasHabilitadas")),"salud"
    status,m=req(LIVE+"/monitor/estado",os.environ["MONITOR"])
    assert status==200 and m["version"]==1 and m["limite"]==9000000000 and 23<=m["bytes"]<9000000000,"cuota"
    assert req(LIVE+"/monitor/estado")[0]==401,"monitor privado"
    for p in ("/portal/put","/qa-portal/put"):
        assert req(LIVE+p,method="POST",payload={})[0]==404,"ruta interna"
    return m["bytes"]
def deploy(ver,msg):
    w("/deployments","POST",{"strategy":"percentage","versions":[{"version_id":ver,"percentage":100}],"code_update_strategy":{"mode":"immediate"},"annotations":{"workers/message":msg}})
snapshot=pathlib.Path(os.environ["RUNNER_TEMP"])/"qc-qa-before.json"
if sys.argv[1]=="before":
    assert active()==OLD and latest()=="1502ba10-655b-464d-96ab-f4392eff2c40"
    last=binding(latest())
    for k in ("QC_MONITOR_SECRET","QC_PREVIEW_SECRET"):assert last[k]["type"]=="secret_text"
    ns=verify(OLD,False)
    assert ns["namespace_id"] or ns["class_name"]
    page=pages()
    print("Estado inicial verificado; bytes:",check(),flush=True)
    snapshot.write_text(json.dumps({"page":page,"ns":ns}))
else:
    old=json.loads(snapshot.read_text())
    assert active()==OLD and pages()==old["page"]
    new=latest()
    assert new!=OLD and verify(new,True)==old["ns"]
    print("Version solo lectura cargada, verificada sin trafico:",new,flush=True)
    try:
        deploy(new,"QC listado administrativo solo lectura; portal comercial cerrado")
        for i in range(6):
            try:
                assert active()==new and pages()==old["page"]
                n=check()
                print("CONFIRMADO servicio administrativo solo lectura activo:",new,"bytes:",n,"portal comercial cerrado; rutas publicas rechazadas",flush=True)
                break
            except Exception as e:
                print("Verificacion",i+1,type(e).__name__,str(e) if isinstance(e,AssertionError) else "",flush=True)
                time.sleep(3)
        else:raise RuntimeError("Activacion no confirmada")
    except Exception:
        if active()==new:
            deploy(OLD,"QC retorno a controlador conjunto comprobado")
            for i in range(6):
                try:
                    assert active()==OLD
                    check()
                    print("RETORNO CONFIRMADO",flush=True)
                    break
                except Exception:time.sleep(3)
            else:raise RuntimeError("Retorno no confirmado")
        raise

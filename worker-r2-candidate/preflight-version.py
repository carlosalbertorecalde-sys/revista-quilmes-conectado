import json, os, pathlib, urllib.request, urllib.error, sys
base="https://api.cloudflare.com/client/v4/accounts/63e748e62304c244f40ea6cbde655bef/workers/scripts/revista-quilmes-r2"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
op=urllib.request.build_opener(NoRedirect())
def get(path):
    req=urllib.request.Request(base+path,headers={"Authorization":"Bearer "+os.environ["CLOUDFLARE_API_TOKEN"]})
    try:
        with op.open(req,timeout=20) as r: d=json.load(r)
    except urllib.error.HTTPError as e: raise SystemExit("GET "+path+" HTTP "+str(e.code))
    if not d.get("success"):raise SystemExit("Consulta no confirmada")
    return d["result"]
def active():
    d=get("/deployments")
    deployments=d.get("deployments") if isinstance(d,dict) else d
    assert isinstance(deployments,list) and deployments
    latest=sorted(deployments,key=lambda x:x["created_on"],reverse=True)[0]
    v=latest["versions"]
    assert len(v)==1 and v[0]["percentage"]==100
    return {"deployment":latest["id"],"version":v[0]["version_id"]}
def bindings():
    s=get("/settings")
    b={x["name"]:x for x in s["bindings"]}
    assert s["compatibility_date"]=="2026-11-23"
    expected={"QC_ACTIVAR":"1","QC_MONITOR_ACTIVO":"1","QC_AVISOS_ACTIVOS":"0","QC_REVISION_ACTIVA":"0","QC_LIMPIEZA_AUTOMATICA":"1"}
    assert set(b)==set(expected)|{"QC_IMAGENES","QC_CUOTA","QC_MONITOR_SECRET","QC_PREVIEW_SECRET"}
    for k,v in expected.items():assert b[k].get("text")==v
    assert b["QC_IMAGENES"].get("bucket_name")=="quilmes-conectado-imagenes"
    assert b["QC_CUOTA"]["type"]=="durable_object_namespace"
    for k in ["QC_MONITOR_SECRET","QC_PREVIEW_SECRET"]:assert b[k]["type"]=="secret_text"
    return {k:{a:v.get(a) for a in ("type","text","bucket_name","namespace_id","class_name","script_name")} for k,v in b.items()}
p=pathlib.Path(os.environ["RUNNER_TEMP"])/"qc-before.json"
if sys.argv[1]=="before":
    a=active();b=bindings()
    versions=get("/versions")
    vs=versions.get("items") if isinstance(versions,dict) else versions
    if not isinstance(vs,list) or not vs:raise SystemExit("No se confirmo la ultima version")
    if vs[0]["id"]!=a["version"]:raise SystemExit("La ultima version subida no es la activa; revisar antes de heredar secretos")
    p.write_text(json.dumps({"active":a,"bindings":b}))
    print("Version activa y punto de retorno:",a["version"])
    print("Configuracion y secretos existentes confirmados; sin escrituras.")
else:
    old=json.loads(p.read_text())
    assert active()==old["active"],"Despliegue activo cambio"
    assert bindings()==old["bindings"],"Configuracion activa cambio"
    print("CONFIRMADO: trafico y configuracion activa intactos.")
    versions=get("/versions")
    vs=versions.get("items") if isinstance(versions,dict) else versions
    assert isinstance(vs,list) and vs
    new=vs[0]["id"]
    assert new!=old["active"]["version"],"Version candidata no encontrada"
    detail=get("/versions/"+new)
    b={x["name"]:x for x in detail["resources"]["bindings"]}
    for k,v in {"QC_CUOTA_CONJUNTA_READY":"1","QC_PORTAL_INTERNO":"0","QC_LIMPIEZA_AUTOMATICA":"1","QC_ACTIVAR":"1","QC_MONITOR_ACTIVO":"1","QC_AVISOS_ACTIVOS":"0","QC_REVISION_ACTIVA":"0"}.items():assert b[k].get("text")==v
    for k,v in {"QC_IMAGENES":"quilmes-conectado-imagenes","QC_ADVERTISERS":"quilmes-conectado-anunciantes-privado","QC_R2_PRUEBAS":"quilmes-conectado-pruebas"}.items():assert b[k].get("bucket_name")==v
    for k in ["QC_MONITOR_SECRET","QC_PREVIEW_SECRET"]:assert b[k]["type"]=="secret_text"
    assert b["QC_CUOTA"]["type"]=="durable_object_namespace"
    oldns=old["bindings"]["QC_CUOTA"]["namespace_id"]
    if oldns:assert b["QC_CUOTA"].get("namespace_id")==oldns
    print("CONFIRMADO: version candidata sin trafico, tres bindings R2, portal interno desactivado:",new)

"""Instalador y panel local de respaldo editorial (Windows, Python 3.11+)."""
import argparse, datetime, json, os, pathlib, shutil, subprocess, sys, tempfile, webbrowser
from respaldo_editorial import archive

TASK="QC Respaldo Editorial"
ADMIN="https://revista-quilmes-conectado.pages.dev/admin.html"
def app_folder():
    return pathlib.Path(os.environ["LOCALAPPDATA"])/"QuilmesConectado"/"Respaldo"
def save_status(app, state, message):
    app.mkdir(parents=True,exist_ok=True)
    data={"fecha":datetime.datetime.now().astimezone().isoformat(),"estado":state,"mensaje":message}
    fd,name=tempfile.mkstemp(dir=app,prefix=".estado-",suffix=".json")
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as f: json.dump(data,f,ensure_ascii=False)
        os.replace(name,app/"estado.json")
    finally: pathlib.Path(name).unlink(missing_ok=True)
    return data
def run_backup(app, archive_fn=archive):
    try:
        config=json.loads((app/"config.json").read_text(encoding="utf-8"))
        dest=pathlib.Path(config["destino"])
        if not dest.is_absolute() or not dest.is_dir():
            raise ValueError("Conectá el disco o elegí la carpeta de destino.")
        result=archive_fn(dest)
        return save_status(app,"verificado" if result else "sin-contenido",result.name if result else "Edición vacía; no se guardó una copia.")
    except Exception:
        return save_status(app,"error","Respaldo no confirmado. Revisá la conexión, la carpeta y la edición; no se eliminaron copias.")
def powershell(command,env):
    return subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",command],env=env,check=True,capture_output=True,text=True)
def install(dest,app=None):
    if os.name!="nt": raise RuntimeError("Instalador disponible para Windows.")
    if not dest.is_absolute() or not dest.is_dir(): raise ValueError("Seleccioná una carpeta existente.")
    app=app or app_folder()
    env={**os.environ,"QC_APP":str(app),"QC_TASK":TASK}
    powershell("if(Get-ScheduledTask -TaskName $env:QC_TASK -ErrorAction SilentlyContinue){exit 9}",env)
    if app.exists(): raise ValueError("Ya existe una instalación o archivos de respaldo. No se sobrescribieron.")
    app.mkdir(parents=True)
    try:
        for name in ("respaldo_editorial.py","backup_windows.py"):
            shutil.copyfile(pathlib.Path(__file__).resolve().with_name(name),app/name)
        (app/"config.json").write_text(json.dumps({"destino":str(dest)},ensure_ascii=False),encoding="utf-8")
        exe=pathlib.Path(sys.executable)
        pythonw=exe.with_name("pythonw.exe")
        if not pythonw.is_file(): raise ValueError("Python para Windows no incluye pythonw.exe.")
        env["QC_PY"]=str(pythonw);env["QC_SCRIPT"]=str(app/"backup_windows.py")
        # No privilegios de administrador, sin guardar contraseñas, sin sustituir tareas existentes.
        powershell("""
$ErrorActionPreference='Stop'
$desktop=[Environment]::GetFolderPath('Desktop')
$link=Join-Path $desktop 'Backup Quilmes Conectado.lnk'
if(Test-Path -LiteralPath $link){throw 'Acceso directo existente'}
$user=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action=New-ScheduledTaskAction -Execute $env:QC_PY -Argument ('"'+$env:QC_SCRIPT+'" --auto') -WorkingDirectory $env:QC_APP
$daily=New-ScheduledTaskTrigger -Daily -At '20:00'
$logon=New-ScheduledTaskTrigger -AtLogOn -User $user
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $env:QC_TASK -Action $action -Trigger @($daily,$logon) -Settings $settings -Principal $principal | Out-Null
try{
 $shell=New-Object -ComObject WScript.Shell
 $s=$shell.CreateShortcut($link);$s.TargetPath=$env:QC_PY;$s.Arguments=('"'+$env:QC_SCRIPT+'"');$s.WorkingDirectory=$env:QC_APP;$s.Save()
}catch{Unregister-ScheduledTask -TaskName $env:QC_TASK -Confirm:$false;throw}
""",env)
    except Exception:
        # No eliminar carpetas ni archivos ajenos; mantener la instalación parcial para diagnóstico.
        raise RuntimeError("Instalación no confirmada. Revisar carpeta y tarea antes de repetir.")
    return app
def panel(app):
    import tkinter as tk
    from tkinter import messagebox
    import threading
    root=tk.Tk();root.title("Backup Quilmes Conectado");root.geometry("540x360")
    tk.Label(root,text="Quilmes Conectado",font=("Segoe UI",20,"bold")).pack(pady=14)
    status=tk.StringVar(value="Listo para realizar un respaldo editorial.")
    try:
        last=json.loads((app/"estado.json").read_text(encoding="utf-8"))
        status.set(last["fecha"]+" · "+last["mensaje"])
    except (OSError,ValueError,KeyError): pass
    tk.Label(root,text="Automático: todos los días a las 20:00 y al iniciar sesión.").pack()
    def finish(result):
        status.set(result["fecha"]+" · "+result["mensaje"]);btn.config(state="normal")
    def manual():
        if not messagebox.askyesno("Backup","Se guardará o verificará el ZIP editorial en la carpeta elegida. No se cambia Cloudflare. ¿Continuar?"): return
        btn.config(state="disabled");status.set("Comprobando edición y copia…")
        def job():
            result=run_backup(app);root.after(0,lambda:finish(result))
        threading.Thread(target=job,daemon=True).start()
    btn=tk.Button(root,text="BACKUP EDITORIAL AHORA",command=manual,height=2);btn.pack(pady=14)
    tk.Button(root,text="Respaldo comercial — abrir panel",command=lambda:webbrowser.open(ADMIN)).pack()
    tk.Label(root,text="El respaldo comercial diario se ejecutará en la nube cuando se active.\nLa descarga cifrada se realiza desde el administrador.",wraplength=480).pack(pady=12)
    tk.Label(root,textvariable=status,wraplength=480,justify="left").pack(pady=12)
    root.mainloop()
def main():
    p=argparse.ArgumentParser();p.add_argument("--install",action="store_true");p.add_argument("--auto",action="store_true");args=p.parse_args()
    if os.name!="nt": raise SystemExit("Este lanzador está destinado a Windows.")
    app=app_folder()
    if args.auto:
        state=run_backup(app)
        return 1 if state["estado"]=="error" else 0
    if args.install:
        import tkinter as tk
        from tkinter import filedialog,messagebox
        root=tk.Tk();root.withdraw()
        folder=filedialog.askdirectory(title="Elegí la carpeta de respaldos editoriales")
        if not folder:return 0
        if not messagebox.askyesno("Instalar Backup","Se guardarán dos programas y una configuración en tu perfil, un acceso directo y una tarea diaria de Windows a las 20:00. No se modificará la revista. ¿Instalar?"):return 0
        try:install(pathlib.Path(folder),app)
        except Exception as e:messagebox.showerror("Instalación",str(e));return 1
        messagebox.showinfo("Instalación","Tarea y acceso directo creados. Comprobá el primer respaldo desde el botón.")
        root.destroy()
    panel(app);return 0
if __name__=="__main__":sys.exit(main())

"""Recuperar firma cifrada localmente, con contraseña solicitada sin eco."""
import argparse,getpass
from respaldo_completo import recover_signature
p=argparse.ArgumentParser();p.add_argument("copia");p.add_argument("clave_privada");p.add_argument("destino");a=p.parse_args()
if input("Se guardará el keystore recuperado. ¿Confirmar? [SI]: ")!="SI":raise SystemExit("Cancelado")
try: print("Firma recuperada:",recover_signature(a.copia,a.clave_privada,getpass.getpass("Contraseña de recuperación: "),a.destino))
except Exception:raise SystemExit("No se pudo recuperar. Revisá copia, clave y destino.")

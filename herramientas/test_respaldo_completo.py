import json,pathlib,tempfile,unittest,zipfile
from respaldo_completo import *
class CompleteTests(unittest.TestCase):
    def test_apk_preserves_bytes_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d);apk=p/"original.apk"
            with zipfile.ZipFile(apk,"w") as z:z.writestr("AndroidManifest.xml","fixture")
            out=backup_apk(apk,p/"copies");self.assertEqual(out.read_bytes(),apk.read_bytes());self.assertEqual(backup_apk(apk,p/"copies"),out)
    def test_signature_roundtrip_and_wrong_password(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d);source=p/"original.jks";source.write_bytes(b"FICTITIOUS-KEYSTORE")
            new_recovery(p/"public.pem",p/"private.pem","passphrase-fixture-123")
            copy=backup_signature(source,p/"copies",p/"public.pem")
            self.assertNotIn(source.read_bytes(),copy.read_bytes())
            with self.assertRaises(ValueError):recover_signature(copy,p/"private.pem","wrong",p/"new.jks")
            recovered=recover_signature(copy,p/"private.pem","passphrase-fixture-123",p/"new.jks")
            self.assertEqual(recovered.read_bytes(),source.read_bytes())
            with self.assertRaises(ValueError):recover_signature(copy,p/"private.pem","passphrase-fixture-123",p/"new.jks")
    def test_commercial_new_then_download(self):
        with tempfile.TemporaryDirectory() as d:
            calls=[];body=json.dumps({"version":1,"iv":"a"*24,"cipher":"b"*64}).encode()
            def request(route,token,method):
                calls.append((route,method))
                if method=="POST":return b'{"realizado":true,"estado":"confirmado"}',{}
                return body,{"Content-Disposition":'attachment; filename="QC_RESPALDO_2026-11-30.json"',"Content-Type":"application/octet-stream"}
            out=backup_commercial(d,"fixture",request);self.assertEqual(out.read_bytes(),body);self.assertEqual(calls,[("respaldo-manual","POST"),("respaldo-exportar","GET")])
    def test_complete_reports_partial_and_continues(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d);calls=[]
            def fail(*args):raise ValueError("private")
            def success(*args):calls.append(args);return p/"fixture"
            cfg={"destino":d,"apk":"a.apk","firma":"a.jks","publica":"public.pem"}
            r=complete(cfg,"fixture",editorial=success,commercial=fail,apk=success,signature=success)
            self.assertEqual(r["estado"],"parcial");self.assertEqual(r["componentes"]["comercial"]["estado"],"error");self.assertEqual(len(calls),3)
            r=complete(cfg,"fixture",editorial=success,commercial=success,apk=success,signature=success);self.assertEqual(r["estado"],"verificado")
    def test_tampered_signature(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d);source=p/"a.jks";source.write_bytes(b"test")
            new_recovery(p/"public.pem",p/"private.pem","passphrase-fixture-123")
            copy=backup_signature(source,p/"copies",p/"public.pem")
            e=json.loads(copy.read_text());e["sha256"]="0"*64;copy.write_text(json.dumps(e))
            with self.assertRaises(Exception):recover_signature(copy,p/"private.pem","passphrase-fixture-123",p/"new.jks")
            self.assertFalse((p/"new.jks").exists())
if __name__=="__main__":unittest.main()

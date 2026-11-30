import pathlib, tempfile, unittest, json
from backup_windows import run_backup,save_status
class WindowsBackupTests(unittest.TestCase):
    def test_manual_and_auto_share_same_engine(self):
        with tempfile.TemporaryDirectory() as d:
            app=pathlib.Path(d);dest=app/"editorial";dest.mkdir()
            (app/"config.json").write_text(json.dumps({"destino":str(dest)}),encoding="utf-8")
            calls=[]
            def engine(folder): calls.append(folder);return folder/"QC_EDITORIAL_test.zip"
            result=run_backup(app,engine)
            self.assertEqual(result["estado"],"verificado");self.assertEqual(calls,[dest])
            self.assertEqual(json.loads((app/"estado.json").read_text())["mensaje"],"QC_EDITORIAL_test.zip")
    def test_empty_not_false_success(self):
        with tempfile.TemporaryDirectory() as d:
            app=pathlib.Path(d);(app/"config.json").write_text(json.dumps({"destino":d}),encoding="utf-8")
            self.assertEqual(run_backup(app,lambda x:None)["estado"],"sin-contenido")
    def test_missing_disk_never_writes_to_wrong_destination(self):
        with tempfile.TemporaryDirectory() as d:
            app=pathlib.Path(d);(app/"config.json").write_text(json.dumps({"destino":str(app/"absent")}),encoding="utf-8")
            calls=[];self.assertEqual(run_backup(app,lambda x:calls.append(x))["estado"],"error");self.assertEqual(calls,[])
    def test_error_does_not_disclose_exception(self):
        with tempfile.TemporaryDirectory() as d:
            app=pathlib.Path(d);(app/"config.json").write_text(json.dumps({"destino":d}),encoding="utf-8")
            def fail(x):raise ValueError("SENSITIVE")
            r=run_backup(app,fail);self.assertEqual(r["estado"],"error");self.assertNotIn("SENSITIVE",r["mensaje"])
if __name__=="__main__":unittest.main()

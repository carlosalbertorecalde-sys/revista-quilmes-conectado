import copy, json, pathlib, tempfile, unittest, zipfile
from respaldo_editorial import *
HEAD="a"*40
IMG=R2+"qc/11111111-1111-4111-8111-111111111111.webp"
IMAGE=b"RIFF"+b"0000"+b"WEBP"+b"fixture"
NOW="Mon, 30 Nov 2026 22:00:00 GMT"
def fixture():
    live=[{"_pages":2,"_layouts":{"1":1,"2":2},"1":{"name":"Portada","image":IMG},"7":{"name":"Publicidad","image":"anuncios/legacy.webp"},"8":{"name":"Duplicada","image":IMG},"_articles":{"a":{"title":"Informe","start":1,"count":1}}},{"_pages":1,"_layouts":{"1":1},"_publishAt":"2026-12-01T03:00:00Z"}]
    def get(url,limit):
        if url==API+"git/ref/heads/main": return encoded({"object":{"sha":HEAD}}),NOW
        for i,n in enumerate(NAMES):
            if url in (PAGES+n,RAW+HEAD+"/"+n): return encoded(live[i]),NOW
        if url in (PAGES+"index.html",RAW+HEAD+"/index.html"): return b"<html>visor original</html>",NOW
        if url in (IMG,RAW+HEAD+"/anuncios/legacy.webp"): return IMAGE,NOW
        raise ValueError("Ruta inesperada")
    return live,get
class Tests(unittest.TestCase):
    def test_archive(self):
        live,get=fixture()
        with tempfile.TemporaryDirectory() as folder:
            p=archive(folder,get); self.assertTrue(p.name.startswith("QC_EDITORIAL_2026-11_"));verify(p)
            with zipfile.ZipFile(p) as z:
                m=json.loads(z.read("anuncios.json"));self.assertEqual(m["1"]["image"],m["8"]["image"]);self.assertEqual(z.read(m["1"]["image"]),IMAGE);self.assertEqual(json.loads(z.read("original/edicion.json")),live[0]);self.assertEqual(z.read("index.html"),b"<html>visor original</html>")
            self.assertEqual(archive(folder,get),p);self.assertEqual(len(list(pathlib.Path(folder).iterdir())),1)
    def test_empty(self):
        live,get=fixture();live[0]={"_pages":1,"_layouts":{"1":1}}
        with tempfile.TemporaryDirectory() as f: self.assertIsNone(archive(f,get));self.assertEqual(list(pathlib.Path(f).iterdir()),[])
    def test_due(self):
        live,get=fixture();live[1].update({"_publishAt":"2026-11-29T03:00:00Z","1":{"image":IMG}})
        with tempfile.TemporaryDirectory() as f: self.assertEqual(verify(archive(f,get))["origen"],"borrador.json")
    def test_external(self):
        live,get=fixture();live[0]["1"]["image"]="https://example.com/private"
        with tempfile.TemporaryDirectory() as f:
            with self.assertRaises(ValueError): archive(f,get)
            self.assertEqual(list(pathlib.Path(f).iterdir()),[])
    def test_missing(self):
        _,get=fixture()
        def fail(url,limit):
            if url==IMG: raise ValueError("Imagen faltante")
            return get(url,limit)
        with tempfile.TemporaryDirectory() as f:
            with self.assertRaises(ValueError): archive(f,fail)
            self.assertEqual(list(pathlib.Path(f).iterdir()),[])
    def test_mismatch(self):
        _,get=fixture()
        def fail(url,limit):
            if url==PAGES+"anuncios.json": return b'{}',NOW
            return get(url,limit)
        with tempfile.TemporaryDirectory() as f:
            with self.assertRaises(ValueError): archive(f,fail)
    def test_change(self):
        live,get=fixture()
        def change(url,limit):
            if url==IMG: live[0]["1"]["name"]="Cambio"
            return get(url,limit)
        with tempfile.TemporaryDirectory() as f:
            with self.assertRaises(ValueError): archive(f,change)
            self.assertEqual(list(pathlib.Path(f).iterdir()),[])
    def test_corrupt_existing(self):
        _,get=fixture()
        with tempfile.TemporaryDirectory() as f:
            p=archive(f,get);p.write_bytes(b"corrupto")
            with self.assertRaises(zipfile.BadZipFile): archive(f,get)
            self.assertEqual(p.read_bytes(),b"corrupto")
if __name__=="__main__": unittest.main()

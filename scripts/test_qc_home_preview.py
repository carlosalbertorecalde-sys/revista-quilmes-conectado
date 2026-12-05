import base64,io,json,tempfile,unittest
from pathlib import Path
from datetime import datetime,timezone,timedelta
from PIL import Image
import qc_home_preview as q
class PreviewTest(unittest.TestCase):
 def test_cap_and_no_future_draft(self):
  now=datetime(2026,12,5,10,tzinfo=timezone.utc)
  with tempfile.TemporaryDirectory() as td:
   root=Path(td)
   refs=["anuncios/page%d.jpg"%i for i in range(6)]
   pub={"_pages":6,"_layouts":{str(i+1):1 for i in range(6)},"_cover":{"month":"2026-12","autoImage":refs[0]},"_editionId":"public"}
   pub.update({str(i*6+1):{"image":r} for i,r in enumerate(refs)})
   draft=dict(pub,_editionId="future",_publishAt=(now+timedelta(hours=2)).isoformat(),_cover={"month":"2027-01","autoImage":"anuncios/private.jpg"},**{"1":{"image":"anuncios/private.jpg"}})
   (root/"anuncios.json").write_text(json.dumps(pub));(root/"borrador.json").write_text(json.dumps(draft))
   im=Image.effect_noise((1000,1800),100).convert("RGB");buf=io.BytesIO();im.save(buf,"JPEG",quality=95);raw=buf.getvalue()
   seen=[]
   def reader(ref,root):seen.append(ref);return raw
   data=q.package(root,now,reader=reader);j=json.loads(data)
   print("Paquete de 6 imágenes:",len(data),"bytes")
   self.assertLessEqual(len(data),200000);self.assertEqual(seen,refs);self.assertEqual(len(j["images"]),6)
   self.assertEqual(q.stamp(j["expiresAt"]),now+timedelta(hours=2))
   for img in j["images"]:
    with Image.open(io.BytesIO(base64.b64decode(img))) as mini:self.assertLessEqual(max(mini.size),560)
   self.assertEqual(q.package(root,now,reader=reader,previous=j),data)
 def test_missing_cover_fails_closed(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/"anuncios.json").write_text("{}")
   with self.assertRaises(ValueError):q.package(root,datetime.now(timezone.utc))
if __name__=="__main__":unittest.main()

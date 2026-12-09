import base64, io, json, tempfile, unittest
from pathlib import Path
from datetime import datetime, timezone, timedelta
from PIL import Image
import qc_home_preview as q

class YearTransition(unittest.TestCase):
 def test_midnight_and_unscheduled(self):
  arg=timezone(timedelta(hours=-3))
  midnight=datetime(2027,1,1,0,0,tzinfo=arg)
  old={"_pages":1,"_layouts":{"1":1},"1":{"image":"anuncios/dec.jpg"},"_publishAt":"2026-12-09T00:00:00-03:00","_cover":{"month":"2026-12"}}
  new={"_pages":1,"_layouts":{"1":1},"1":{"image":"anuncios/jan.jpg"},"_publishAt":midnight.isoformat()}
  with tempfile.TemporaryDirectory() as td:
   root=Path(td)
   pub=root/"anuncios.json"; draft=root/"borrador.json"
   pub.write_text(json.dumps(old)); draft.write_text(json.dumps(new))
   originals=[pub.read_bytes(),draft.read_bytes()]
   def reader(ref,root):
    b=io.BytesIO();Image.new("RGB",(90,160),"red" if ref.endswith("dec.jpg") else "blue").save(b,"JPEG");return b.getvalue()
   for t,month,ref in [(midnight-timedelta(seconds=1),"2026-12","anuncios/dec.jpg"),(midnight,"2027-01","anuncios/jan.jpg"),(midnight+timedelta(minutes=17),"2027-01","anuncios/jan.jpg")]:
    selection=q.active_selection(root,t)
    self.assertEqual(selection[:2],(month,[ref]))
    pack=q.package(root,t,reader=reader); j=json.loads(pack)
    self.assertEqual(j["month"],month);self.assertLessEqual(len(pack),200000)
    with Image.open(io.BytesIO(base64.b64decode(j["images"][0]))) as im:
     rgb=im.getpixel((0,0));self.assertGreater(rgb[0] if month=="2026-12" else rgb[2],240)
    if t<midnight:self.assertEqual(q.stamp(j["expiresAt"]),midnight)
    print(t.isoformat(),month,ref,len(pack),"bytes")
   self.assertEqual([pub.read_bytes(),draft.read_bytes()],originals)
   new.pop("_publishAt");draft.write_text(json.dumps(new))
   self.assertEqual(q.active_selection(root,midnight+timedelta(days=1))[:2],("2026-12",["anuncios/dec.jpg"]))
   print("OK: unscheduled draft remains private and December stays active")
if __name__=="__main__":unittest.main()

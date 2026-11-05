"""Put the three web files back the way they were before web_patch5.py (snapshots in web_v4/)."""
import shutil, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
SITES = {"www": Path("Z:/home/ddev/www/barullo"), "DEV": Path("C:/DEV/barullo")}
for n in (sys.argv[1:] or SITES):
    site = SITES[n]
    for rel in ("src/components/home/HeroRiad.tsx", "src/content/brand.ts", "src/app/globals.css"):
        shutil.copyfile(HERE / "web_v4" / n / Path(rel).name, site / rel)
        print("restored", site / rel)

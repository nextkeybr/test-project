"""Download National Museum of Korea collection images that are published under KOGL Type 1.
usage: python nmk_fetch.py OUTDIR relicId:key ...
"""
import json, re, subprocess, sys, html
out = sys.argv[1]; items = [a.split(':') for a in sys.argv[2:]]
BASE = 'https://www.museum.go.kr'
credits = []
for rid, key in items:
    page = subprocess.run(['curl', '-s', '-m', '40', f'{BASE}/MUSEUM/contents/M0502000000.do?schM=view&searchId=search&relicId={rid}'], capture_output=True, text=True).stdout
    kogl1 = '공공누리 1유형' in page or 'licenseType1' in page
    title = re.search(r'<title>([^<]+)</title>', page)
    name = re.search(r'alt="([^"]+?) 대표이미지"', page)
    imgs = [p for p in re.findall(r'/relic_image/[^"\'\s]+\.(?:jpg|JPG|png|PNG)', page) if '/700/' not in p]
    print(rid, key, 'KOGL1' if kogl1 else 'NO-KOGL1', name.group(1) if name else '?', len(imgs))
    if not kogl1 or not imgs:
        continue
    url = BASE + imgs[0].replace('//', '/')
    path = f'{out}/{key}.jpg'
    subprocess.run(['curl', '-s', '-m', '120', '-o', path, url], check=True)
    credits.append({'key': key, 'relicId': rid, 'title': html.unescape(re.sub('<!H[SE]>', '', name.group(1))) if name else '',
                    'source': f'{BASE}/MUSEUM/contents/M0502000000.do?schM=view&searchId=search&relicId={rid}',
                    'license': '공공누리 제1유형(출처표시) — 국립중앙박물관', 'image': url})
json.dump(credits, open(f'{out}/credits.json', 'w'), ensure_ascii=False, indent=1)

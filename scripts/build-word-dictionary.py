"""Extract headwords only from the NIKL 2026-06-05 Standard Korean Dictionary XML snapshot.
The source is pinned to immutable Git blobs. No glosses, examples or media redistributed.
Derived list: CC BY-SA 2.0 KR. See src/word-chain/DICTIONARY.md.
"""
import argparse, concurrent.futures, gzip, hashlib, io, json, os, pathlib, re, time, urllib.request, xml.etree.ElementTree as ET
ROOT=pathlib.Path(__file__).resolve().parents[1]
REV='c31ae259de4cd0a355cf8a19b16e75578fd396e2'
BASE=f'https://raw.githubusercontent.com/spellcheck-ko/korean-dict-nikl/{REV}/stdict/'
SHARDS=json.loads((ROOT/'scripts/stdict-shards.json').read_text())
COUNT=436578
SOURCE='국립국어원 표준국어대사전 (2026-06-05 공개 자료)'
LICENSE='CC BY-SA 2.0 KR'
def valid_word(info):
    if info.findtext('word_unit') != '단어': return None
    word=info.findtext('word','').strip()
    word=re.sub(r'\d+$','',word).replace('-','')
    if not re.fullmatch('[가-힣]{2,}',word): return None
    for pos in info.findall('pos_info'):
        if pos.findtext('pos') != '명사': continue
        for sense in pos.findall('.//sense_info'):
            typ=sense.findtext('type','')
            # Dialects, archaic, North Korean, nonstandard words are excluded.
            if typ != '일반어': continue
            cats={c.text or '' for c in sense.findall('.//cat')}
            if any(('인명' in c or '지명' in c or '국명' in c) for c in cats): continue
            # All headwords must be standard dictionary nouns, not tagged names.
            return word
    return None
def extract(data):
    words=set(); seen=0
    for _, node in ET.iterparse(io.BytesIO(data),events=('end',)):
        if node.tag=='item':
            seen+=1
            info=node.find('word_info')
            if info is not None:
                w=valid_word(info)
                if w: words.add(w)
            node.clear()
    return seen, words
def download(shard):
    url=BASE+shard['name']
    last=None
    for i in range(3):
        try:
            req=urllib.request.Request(url,headers={'Accept-Encoding':'gzip','User-Agent':'UdongGameWordChain/1.0'})
            with urllib.request.urlopen(req,timeout=100) as res:
                data=res.read()
                if res.headers.get('Content-Encoding','').lower()=='gzip': data=gzip.decompress(data)
            sha=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
            if sha!=shard['sha']: raise ValueError('Source hash mismatch: '+shard['name'])
            n, words=extract(data)
            print(f"{shard['name']}: {n} entries / {len(words)} nouns",flush=True)
            return n,words
        except Exception as e:
            last=e;time.sleep(1+i*2)
    raise RuntimeError(f'Cannot download {shard["name"]}: {last}')
def write(words,out,fixture=False):
    data={'version':REV,'source':SOURCE,'license':LICENSE,'words':sorted(set(words)),'fixture':fixture}
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=pathlib.Path,required=True)
    parser.add_argument('--fixture',type=pathlib.Path,help='Only for local tests; must never be published.')
    args=parser.parse_args()
    if args.fixture:
        if os.environ.get('NETLIFY')=='true' or os.environ.get('CI')=='true': raise RuntimeError('Fixture not allowed in CI')
        write(args.fixture.read_text().splitlines(),args.output,True);return
    cache=ROOT/'node_modules/.cache/udong-wordchain'/f'{REV}.json'
    # Accept locally cached file only if it was generated from this verified snapshot.
    if cache.exists():
        try:
            x=json.loads(cache.read_text())
            if x['version']==REV and not x.get('fixture') and len(x['words'])>100000 and all(re.fullmatch('[가-힣]{2,}',w) for w in x['words']):
                args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_bytes(cache.read_bytes())
                print(f"Reused {len(x['words'])} dictionary nouns from build cache");return
        except (ValueError,KeyError): pass
    count=0;words=set()
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for n, ws in pool.map(download,SHARDS):
            count+=n;words.update(ws)
    if count!=COUNT or len(words)<100000:
        raise RuntimeError(f'Incomplete dictionary: {count} items / {len(words)} words')
    write(words,args.output);cache.parent.mkdir(parents=True,exist_ok=True);cache.write_bytes(args.output.read_bytes())
    print(f"Verified {count} entries; extracted {len(words)} unique nouns.")
if __name__=='__main__':main()

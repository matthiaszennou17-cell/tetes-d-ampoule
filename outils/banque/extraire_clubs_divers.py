import re, json, sys, glob, os
from collections import Counter
SECT = [(r'(9|neuf)\s*points?\s*gagnants?', '9pg'), (r'(4|quatre)\s*à\s*la\s*suite', '4als'), (r'jeu\s*d[ée]cisif', 'jd'), (r'face[\s-]*à[\s-]*face', 'faf')]
def sect_of(fn):
    b=os.path.basename(fn).lower()
    if b.startswith('9pg'): return '9pg'
    if b.startswith('4a'): return '4als'
    if b.startswith('faf'): return 'faf'
    if b.startswith('jd'): return 'jd'
    return None
def public(fn):
    b=fn.lower()
    for k,v in (('maternelle','enfants'),('ecole','enfants'),('cm1','enfants'),('cm2','enfants'),('enfant','enfants'),('junior','ados'),('sixieme','ados'),('ados','ados'),('jeunes','ados'),('lyc','ados'),('famill','familles'),('adultes','adultes'),('facile','adultes')):
        if k in b: return v
    return 'adultes'
def parse(path):
    src=os.path.basename(path)[:-4]
    L=[l.strip().replace('​','') for l in open(path,encoding='utf-8-sig',errors='replace').read().replace('\f','\n').split('\n')]
    L=[l for l in L if l]
    sect=sect_of(path); theme=None; out=[]; i=0; stars=None; buf=[]
    while i<len(L):
        l=L[i]; low=l.lower()
        hit=None
        for pat,name in SECT:
            if re.fullmatch(r'[\W\d]*'+pat+r'[\W\d]*', low) or (len(l)<40 and re.search(pat,low)): hit=name
        if hit: sect=hit; theme=None; buf=[]; i+=1; continue
        m=re.match(r'th[èe]me\s*(n?°?\s*\d+)?\s*[:\-]\s*(.+)',l,re.I)
        if m and '?' not in l: theme=m.group(2).strip(); buf=[]; i+=1; continue
        if re.fullmatch(r'\*{1,3}',l): stars=len(l); i+=1; continue
        if sect in ('faf','jd'):
            m=re.match(r'^(?:je suis|r[ée]ponse)\s*:?\s*(.+)$',l,re.I)
            if m and buf:
                out.append({'source':src,'manche':sect,'theme':theme,'question':' '.join(buf),'reponse':m.group(1)}); buf=[]
            elif re.search(r'\bje\b|\bj[’\']', low) or buf:
                if not re.fullmatch(r'\d+|qui suis-je.*',low): buf.append(l)
            i+=1; continue
        if '?' in l and sect:
            q=re.sub(r'^\d+\s*[/.)\-]?\s*','',l)
            j=i+1
            # gather answer
            ans=None
            while j<len(L) and j<i+4:
                a=L[j]
                if re.fullmatch(r'\d+|\*{1,3}',a): j+=1; continue
                if '?' in a and not ans:
                    q+=' '+a; j+=1; continue
                ans=a; break
            if ans and len(ans)<80 and not re.match(r'^\d+\s*[/.)]\s*\S.*\?',ans):
                out.append({'source':src,'manche':sect,'theme':theme,'question':re.sub(r'\s+',' ',q),'reponse':re.sub(r'\s+',' ',ans),'niveau_source':stars,'public':public(path)}); stars=None
                i=j+1; continue
        i+=1
    for q in out: q.setdefault('public',public(path))
    return out
allq=[]
for p in sorted(glob.glob(sys.argv[1]+'/*.txt')): allq+=parse(p)
# dedupe
seen=set(); res=[]
for q in allq:
    k=(q['question'][:60].lower())
    if k in seen: continue
    seen.add(k); res.append(q)
json.dump(res,open(sys.argv[2],'w'),ensure_ascii=False,indent=0)
print(len(res),Counter(q['manche'] for q in res),Counter(q['public'] for q in res))

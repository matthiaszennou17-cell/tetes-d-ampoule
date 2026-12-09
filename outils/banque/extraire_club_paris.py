import re, json, sys, glob, os
SECT = [(r'9\s*points\s*gagnants', '9pg'), (r'4\s*à\s*la\s*suite', '4als'), (r'jeu\s*d[ée]cisif', 'jd'), (r'face[\s-]*à[\s-]*face', 'faf')]
ANS_UP = re.compile(r"^[A-ZÀ-ÖØ-Þ0-9Œ][A-ZÀ-ÖØ-Þ0-9Œ'’\-\.,/&: ]*(\([^)]*\)?)?$")
def split_line(s):
    # returns (left, right)
    parts = re.split(r'\s{2,}', s.strip())
    if len(parts) >= 2:
        return ' '.join(parts[:-1]) if len(parts) > 2 and not ANS_UP.match(parts[-2]) else parts[0], ' '.join(parts[1:]) if len(parts) > 2 and ANS_UP.match(parts[-2]) else parts[-1]
    # single-space answer at end: trailing uppercase words
    m = re.search(r"\s((?:[A-ZÀ-ÖØ-ÞŒ0-9][A-ZÀ-ÖØ-ÞŒ0-9'’\-\.]+\s?)+(\([^)]*\)?)?)$", s.strip())
    if m and len(re.sub(r'[^A-ZÀ-ÖØ-ÞŒ]','',m.group(1))) >= 4:
        return s.strip()[:m.start()].strip(), m.group(1).strip()
    return s.strip(), ''
def parse(path):
    lines = open(path, encoding='utf-8', errors='replace').read().replace('\f', '\n').replace('\u200b', '   ').split('\n')
    src = os.path.basename(path)[:-4]
    sect = None; theme = None; out = []; cur = None
    faf_buf = []; faf_theme = None
    def close():
        nonlocal cur
        if cur and cur['question'].strip():
            cur['question'] = re.sub(r'\s+', ' ', cur['question']).strip()
            cur['reponse'] = re.sub(r'\s+', ' ', cur['reponse']).strip()
            out.append(cur)
        cur = None
    for raw in lines:
        s = raw.rstrip()
        st = s.strip()
        if not st: continue
        if re.search(r'^\S.*(jeu|Jeu)\s*\d+.*20\d\d$', st) and len(st) < 80 and sect: continue  # page header
        low = st.lower()
        hit = None
        for pat, name in SECT:
            if re.fullmatch(r'[\W\d]*' + pat + r'[\W\d]*', low): hit = name
        if hit:
            close(); sect = hit; theme = None; faf_buf = []; continue
        if sect in ('9pg', '4als'):
            m = re.match(r'th[èe]me\s*n?°?\s*\d*\s*:\s*(.*)', st, re.I)
            if m: close(); theme = m.group(1).strip(); continue
            if re.match(r'^Pts\s+Question', st): continue
            lead = len(s) - len(s.lstrip())
            m = re.match(r'^(\d{1,2})[.)/]?\s+(.*)$', st)
            if m and lead < 6 and not re.match(r'^\d+\s*(m|km|%|ans)\b', m.group(2)):
                close()
                l, r = split_line(m.group(2))
                cur = {'source': src, 'manche': sect, 'theme': theme, 'rang': int(m.group(1)), 'question': l, 'reponse': r}
            elif cur is not None:
                if lead >= 40: cur['reponse'] += ' ' + st
                else:
                    l, r = split_line(st)
                    cur['question'] += ' ' + l; cur['reponse'] += (' ' + r if r else '')
        elif sect in ('faf', 'jd'):
            m = re.match(r'(?:th[èe]me\s*:\s*(.*?)|(?:qui|que) suis-je\s*\?.*)$', st, re.I)
            if m and len(st) < 100 and not st.lower().startswith('je suis'):
                faf_theme = (m.group(1) or '').strip(); faf_buf = []; continue
            m = re.match(r'^(?:je suis|r[ée]ponse)\s*:\s*(.*)$', st, re.I)
            if m:
                txt = re.sub(r'\s+', ' ', ' '.join(faf_buf)).strip()
                if txt: out.append({'source': src, 'manche': sect, 'theme': re.sub(r'\(\d+ mots\)', '', faf_theme or '').strip(' !'), 'question': txt, 'reponse': m.group(1).strip()})
                faf_buf = []; continue
            if st.startswith('*'): continue
            faf_buf.append(st)
    close()
    return out
allq = []
for p in sorted(glob.glob(sys.argv[1] + '/*.txt')): allq += parse(p)
json.dump(allq, open(sys.argv[2], 'w'), ensure_ascii=False, indent=0)
from collections import Counter
print(len(allq), Counter(q['manche'] for q in allq), sum(1 for q in allq if not q['reponse']))

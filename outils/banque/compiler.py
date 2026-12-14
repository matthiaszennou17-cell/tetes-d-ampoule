"""Compile les sources brutes (data/sources) en banque de questions au format du jeu (data/questions).

Usage : python3 outils/banque/compiler.py
Statut « brut » = reprise automatique, à relire ; « relu » = validé à la main.
"""
import json, re, hashlib, os
from collections import Counter, defaultdict

RACINE = os.path.join(os.path.dirname(__file__), '..', '..')
SRC = os.path.join(RACINE, 'data', 'sources')
OUT = os.path.join(RACINE, 'data', 'questions')
PETITS = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'à', 'au', 'aux', 'en', 'sur', 'sous', 'pour', 'von', 'van', 'der', 'di', 'da', 'del', 'y'}
ARTICLES = re.compile(r"^(le|la|les|l['’]|un|une|des|du|de la|de l['’])\s*", re.I)

PERSONNE = re.compile(r"\b(qui|acteur|actrice|chanteur|chanteuse|peintre|écrivain|écrivaine|auteur|autrice|réalisateur|réalisatrice|compositeur|roi|reine|empereur|président|ville|pays|capitale|groupe|personnage|héros|héroïne|sportif|joueur|joueuse|pilote|savant|philosophe|poète|dieu|déesse|île|fleuve|région|département|marque|entreprise|film|série|roman|album|chanson|oeuvre|œuvre)\b", re.I)
CONTEXTE = ['']

def casse(s, titre=None):
    s = s.strip()
    if s != s.upper() or not re.search(r'[A-ZÀ-Þ]', s):
        return s[:1].upper() + s[1:]
    if ' ' not in s and len(s) <= 4 and titre is None:
        return s  # sigle
    if titre is None:
        titre = bool(PERSONNE.search(CONTEXTE[0]))
    if not titre:
        b = s.lower()
        return b[0].upper() + b[1:]
    mots = re.split(r"(\s+|-|['’])", s.lower())
    res = []
    for i, m in enumerate(mots):
        if m and m not in PETITS and not re.fullmatch(r"\s+|-|['’]", m):
            m = m[0].upper() + m[1:]
        elif i == 0 and m:
            m = m[0].upper() + m[1:]
        res.append(m)
    out = ''.join(res)
    return re.sub(r"\b([LDld])['’]([a-zà-þ])", lambda x: x.group(1).upper() + '’' + x.group(2).upper(), out)

def normaliser(rep, question=''):
    CONTEXTE[0] = question
    """Renvoie (réponse affichée, variantes) à partir d'une réponse de questionnaire."""
    r = re.sub(r'\s+', ' ', rep).strip().strip('.;,').replace('…', '')
    variantes = []
    # NOM (PRÉNOM) -> Prénom Nom
    m = re.fullmatch(r"([A-ZÀ-ÞŒ' \-]+)\s*\(([A-ZÀ-ÞŒa-zà-ÿ' \-\.]+)\)", r)
    if m and len(m.group(2).split()) <= 3 and m.group(2)[:1].isupper():
        nom, prenom = casse(m.group(1).strip(), True), casse(m.group(2).strip(), True)
        return f'{prenom} {nom}', [nom]
    # parenthèses : courtes = variante, longues = commentaire
    for p in re.findall(r'\(([^)]*)\)?', r):
        if len(p.split()) <= 3 and not re.match(r'(pour|ou|cf|voir|et)\b', p, re.I):
            variantes.append(casse(p.strip()))
    r = re.sub(r'\s*\([^)]*\)?', '', r).strip()
    # alternatives
    alts = [a.strip() for a in re.split(r'\s+/\s+|\s+ou\s+(?=[A-ZÀ-Þ])|\s*;\s*', r) if a.strip()]
    r = alts[0] if alts else r
    variantes += alts[1:]
    r = casse(r)
    variantes = [casse(v) for v in variantes]
    sans = ARTICLES.sub('', r)
    if sans and sans != r:
        variantes.append(sans[0].upper() + sans[1:])
    vus, uniq = {r.lower()}, []
    for v in variantes:
        if v and v.lower() not in vus:
            vus.add(v.lower()); uniq.append(v)
    return r, uniq

def ident(prefixe, *parts):
    return prefixe + hashlib.sha1('|'.join(map(str, parts)).encode()).hexdigest()[:8]

def indices_faf(texte):
    morceaux = [m.strip() for m in re.split(r'\s*;\s*', texte) if m.strip()]
    if len(morceaux) < 4:
        morceaux = [m.strip() for m in re.split(r'(?<=[.;])\s+', texte) if m.strip()]
    if len(morceaux) <= 4:
        return morceaux
    # regrouper en 4 blocs en gardant l'ordre (du plus dur au plus facile)
    n = len(morceaux); taille = n / 4
    return ['; '.join(morceaux[round(i * taille):round((i + 1) * taille)]) for i in range(4)]

def bonne_question(q):
    t, r = q.get('question', ''), q.get('reponse', '')
    return len(t) > 15 and 0 < len(r) <= 60 and not re.search(r'\?\s*\S+\s*\?', t)

neuf, quatre, faf, jd = [], [], [], []

# Club de Paris (niveau émission, voire plus dur) : rang 1 -> 2, rang 2/3 -> 3
for q in json.load(open(os.path.join(SRC, 'club-paris.json'))):
    if not bonne_question(q):
        continue
    rep, var = normaliser(q['reponse'], q['question'])
    base = {'texte': q['question'], 'reponse': rep, 'variantes': var, 'source': 'club-paris:' + q['source'], 'statut': 'brut'}
    if q['manche'] == '9pg':
        niv = 2 if q.get('rang') == 1 else 3
        neuf.append({'id': ident('p', q['question']), 'theme': '', 'niveau': niv, 'points': q.get('rang') if q.get('rang') in (1, 2, 3) else None, **base})
    elif q['manche'] == '4als':
        quatre.append({'id': ident('p', q['question']), 'theme': casse(q.get('theme') or ''), 'rang': q.get('rang'), 'niveau': 2 if (q.get('rang') or 1) <= 2 else 3, 'serie': q['source'] + '|' + (q.get('theme') or ''), **base})
    elif q['manche'] == 'jd':
        jd.append({'id': ident('p', q['question']), 'niveau': 3, **base})
    else:
        faf.append({'id': ident('p', q['question']), 'theme': (q.get('theme') or '').strip(), 'niveau': 3, **base})

# Autres clubs (jeux faciles, familles, ados) : plus proches du niveau visé
NIV_PUBLIC = {'enfants': 1, 'familles': 1, 'ados': 1, 'adultes': 2}
for q in json.load(open(os.path.join(SRC, 'clubs-divers.json'))):
    if not bonne_question(q) or q.get('public') == 'enfants':
        continue
    rep, var = normaliser(q['reponse'], q['question'])
    niv = q.get('niveau_source') or NIV_PUBLIC.get(q.get('public'), 2)
    base = {'texte': q['question'], 'reponse': rep, 'variantes': var, 'source': 'clubs:' + q['source'], 'statut': 'brut', 'niveau': min(3, niv)}
    if q['manche'] == '9pg':
        neuf.append({'id': ident('c', q['question']), 'theme': '', **base})
    elif q['manche'] == '4als':
        quatre.append({'id': ident('c', q['question']), 'theme': casse(q.get('theme') or ''), 'serie': q['source'] + '|' + (q.get('theme') or ''), **base})
    elif q['manche'] == 'jd':
        jd.append({'id': ident('c', q['question']), **base})
    else:
        faf.append({'id': ident('c', q['question']), 'theme': q.get('theme') or '', **base})

# OpenQuizzDB (QCM) : seulement les questions qui tiennent sans les propositions
EXCLUS = re.compile(r'\b(parmi|intrus|ces|cette liste|lequel|laquelle|lesquel|suivant|ci-dessous|propos)', re.I)
for q in json.load(open(os.path.join(SRC, 'openquizzdb.json'))):
    cat = q.get('categorie', '')
    if cat in ('ALPHAQUIZZ', 'QUADRIQUIZZ', 'MOTS CROISÉS', 'ORTHOQUIZZ', 'POUR ADULTES') or EXCLUS.search(q['question']):
        continue
    if not q.get('reponse') or len(q['reponse']) > 40:
        continue
    rep, var = normaliser(q['reponse'], q['question'])
    ctx = q.get('anecdote') if q.get('anecdote') not in (None, '-', '') else None
    neuf.append({'id': ident('o', q['question']), 'theme': q.get('theme') or '', 'texte': q['question'], 'reponse': rep, 'variantes': var, 'contexte': ctx, 'niveau': 2, 'source': f"openquizzdb:{q['oq_id']}", 'statut': 'brut'})

# International (Jeopardy, Open Trivia DB) : déjà traduit et adapté au format du jeu
for q in json.load(open(os.path.join(SRC, 'international.json'))):
    neuf.append({'id': 'i' + q['id'], 'theme': q.get('theme', ''), 'bloc': 'international', 'texte': q['texte'], 'reponse': q['reponse'], 'variantes': q.get('variantes', []), 'contexte': q.get('contexte'), 'niveau': q.get('niveau', 2), 'source': q['source'], 'statut': 'brut'})

# Actualité (tâche « Actu du mois ») : retirée après 24 mois
import datetime, glob as _glob
_auj = datetime.date.today(); _limite = f'{_auj.year - 2:04d}-{_auj.month:02d}'
for f in sorted(_glob.glob(os.path.join(SRC, 'actu', '*.json'))):
    for q in json.load(open(f)):
        if q.get('date_actu', '9999') < _limite:
            continue
        neuf.append({**q, 'bloc': 'actu', 'statut': q.get('statut', 'brut')})

def dedoublonner(lst):
    vus, out = set(), []
    for q in lst:
        cle = re.sub(r'\W+', '', (q.get('texte') or q['reponse'] + ''.join(q.get('indices', [])))[:80].lower())
        if cle in vus:
            continue
        vus.add(cle); out.append(q)
    return out

os.makedirs(OUT, exist_ok=True)
# Neuf points : points 1/2/3 déduits du niveau quand la source ne les donne pas
for q in neuf:
    if not q.get('points'):
        q['points'] = q.get('niveau', 2)

# Quatre à la suite : regroupement par thème, questions de la plus facile à la plus dure
def titre_theme(t):
    t = re.sub(r'\(th[èe]me propos[ée].*$', '', t, flags=re.I)
    t = re.sub(r'\([^)]*$', '', t)          # parenthèse coupée
    t = re.sub(r'\([^)]*\)', '', t)
    t = re.sub(r'\s+', ' ', t).strip(' .…-!')
    if sum(c.isupper() for c in t) > sum(c.islower() for c in t):
        t = t.lower()
    return t[:1].upper() + t[1:]
groupes = defaultdict(list)
for q in dedoublonner(quatre):
    t = titre_theme(q.get('theme') or '')
    if t:
        groupes[(q['source'], t)].append(q)
themes = []
for (src, t), qs in groupes.items():
    if len(qs) < 8:
        continue
    qs.sort(key=lambda q: (q.get('niveau', 2), q.get('rang') or 0))
    for q in qs:
        for k in ('theme', 'serie'):
            q.pop(k, None)
    themes.append({'id': ident('t', src, t), 'theme': t, 'source': src, 'niveau': round(sum(q.get('niveau', 2) for q in qs) / len(qs), 1), 'questions': qs})
_titres = os.path.join(SRC, 'titres-themes.json')
if os.path.exists(_titres):
    corr = json.load(open(_titres))
    for t in themes:
        t['theme'] = corr.get(t['id'], t['theme'])
themes.sort(key=lambda x: x['niveau'])

# Versions relues (data/sources/relu) : remplacent les brutes de même id, passent en tête ;
# les entrées écartées à la relecture sortent de la banque.
RELU = os.path.join(SRC, 'relu')
def relu(nom):
    f = os.path.join(RELU, nom + '.json')
    return json.load(open(f)) if os.path.exists(f) else []
_ec = json.load(open(os.path.join(RELU, 'ecartes.json'))) if os.path.exists(os.path.join(RELU, 'ecartes.json')) else {}
def appliquer_relu(nom, lst):
    rel = relu(nom)
    orig = {q['id']: q for q in lst}
    retirer = set(_ec.get(nom, [])) | {q['id'] for q in rel}
    tete = []
    for r in rel:
        o = orig.get(r['id'], {})
        q = {**{k: v for k, v in o.items() if k in ('source', 'bloc')}, **r, 'statut': 'relu'}
        tete.append(q)
    return tete + [q for q in lst if q['id'] not in retirer]
_rel = relu('quatre-a-la-suite-themes')
for t in _rel:
    t['statut'] = 'relu'
    t['niveau'] = round(sum(q.get('niveau', 2) for q in t['questions']) / len(t['questions']), 1)
_out = {t['id'] for t in _rel} | set(_ec.get('quatre-a-la-suite-themes', []))
themes = _rel + [t for t in themes if t['id'] not in _out]
json.dump(themes, open(os.path.join(OUT, 'quatre-a-la-suite-themes.json'), 'w'), ensure_ascii=False, indent=1)
print('quatre-a-la-suite (thèmes)', len(themes), 'thèmes,', sum(len(t['questions']) for t in themes), 'questions')

for nom, lst in (('neuf-points', neuf), ('quatre-a-la-suite', quatre), ('face-a-face', faf), ('jeu-decisif', jd)):
    lst = appliquer_relu(nom, dedoublonner(lst))
    for q in lst:
        for k in [k for k, v in q.items() if v in (None, '', [])]:
            del q[k]
    json.dump(lst, open(os.path.join(OUT, nom + '.json'), 'w'), ensure_ascii=False, indent=1)
    print(nom, len(lst), dict(Counter(q.get('niveau') for q in lst)))

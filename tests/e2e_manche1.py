"""Manche 1 simulée (4 joueurs ou plus) : une console et plusieurs téléphones dans le même navigateur. Le test
s'arrête à la fin de la première manche (la partie complète : tests/e2e_partie.py). Sert aussi aux essais de voix.

Mode test local (?local=1, temps réel entre onglets) et accéléré (?rapide), réponses au clavier.
Lancer d'abord le serveur : npm run dev   (puis : python3 tests/e2e_manche1.py [nb_joueurs])
Navigateur : Chromium de Playwright, ou Chrome installé (variable CHROME=/chemin/vers/chrome).
"""
import os
import random
import sys
import time

from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:8888')
N = int(sys.argv[1]) if len(sys.argv) > 1 else 4
NOMS = ['Ana', 'Bilal', 'Chloé', 'Dov', 'Elsa', 'Farid', 'Gaëlle', 'Hugo', 'Inès', 'Jules', 'Kenza', 'Léo']
random.seed(7)
K = 12 if os.environ.get('VOIX') == 'reel' else 1  # la vraie voix parle en temps réel : délais allongés


def etat(page):
    return page.evaluate('() => JSON.parse(JSON.stringify(window.__ta.S))')


def main():
    with sync_playwright() as p:
        opts = {'headless': True, 'args': ['--autoplay-policy=no-user-gesture-required']}
        if os.environ.get('CHROME') or os.path.exists('/usr/bin/google-chrome'):
            opts['executable_path'] = os.environ.get('CHROME', '/usr/bin/google-chrome')
        nav = p.chromium.launch(**opts)
        ctx = nav.new_context()
        erreurs = []
        console = ctx.new_page()
        console.on('pageerror', lambda e: erreurs.append(f'console: {e}'))
        # VOIX=eleven : la console utilise la voix ElevenLabs (réponses de /api/voix simulées par un mp3 silencieux)
        if os.environ.get('VOIX') == 'eleven':
            import base64, json as _json
            muet = base64.b64encode(open(os.path.join(os.path.dirname(__file__), 'silence.mp3'), 'rb').read()).decode()
            appels = []
            def voix(route):
                texte = _json.loads(route.request.post_data)['texte']
                appels.append(texte)
                n = len(texte.split())
                route.fulfill(json={'audio': muet, 'mots': [{'debut_ms': i * 500 // n, 'fin_ms': (i + 1) * 500 // n} for i in range(n)], 'modele': 'test'})
            console.route('**/api/voix', voix)
            console.goto(f'{BASE}/?local=1&rapide&voix=eleven')
        elif os.environ.get('VOIX') == 'reel':
            # Vraie voix ElevenLabs (payante) : on mesure générations, lectures et ratés, et on garde les clips
            import json as _json
            appels, clips, avertissements = [], {}, []
            console.add_init_script('''(() => {
              window.__lectures = [];
              const play = HTMLMediaElement.prototype.play;
              HTMLMediaElement.prototype.play = function () {
                if (this.tagName !== 'VIDEO') { const e = { src: this.src, t0: performance.now(), depuis: this.currentTime }; window.__lectures.push(e);
                  const fin = () => { e.t1 = performance.now(); e.a = this.currentTime; this.removeEventListener('pause', fin); };
                  this.addEventListener('pause', fin); }
                return play.call(this);
              };
              const cu = URL.createObjectURL;
              window.__blobs = {};
              URL.createObjectURL = function (b) { const u = cu.call(URL, b); window.__blobs[u] = window.__dernierTexte; return u; };
            })()''')
            def reponse(r):
                if r.url.endswith('/api/voix') and r.request.method == 'POST':
                    texte = _json.loads(r.request.post_data)['texte']
                    try: corps = r.json()
                    except Exception: corps = {}
                    appels.append({'texte': texte, 'statut': r.status, 'ms': int(r.headers.get('x-duree-ms', r.request.timing.get('responseEnd', -1))), 'mots': len(corps.get('mots', [])), 'erreur': corps.get('error')})
                    if corps.get('audio'): clips[texte] = corps['audio']
            console.on('response', reponse)
            if 'localhost' in BASE:
                # En local il n'y a pas de clé : on relaie /api/voix vers le site de production
                PROD = os.environ.get('PROD', 'https://laconfiture.netlify.app')
                def relais(route):
                    t0 = time.time()
                    r = route.fetch(url=PROD + '/api/voix', headers={**route.request.headers, 'origin': PROD}, timeout=60000)
                    duree = int((time.time() - t0) * 1000)
                    route.fulfill(response=r, headers={**r.headers, 'x-duree-ms': str(duree)})
                console.route('**/api/voix', relais)
            console.on('console', lambda m: avertissements.append(m.text) if m.type in ('warning', 'error') else None)
            console.goto(f'{BASE}/?local=1&rapide&voix=eleven')
        else:
            console.goto(f'{BASE}/?local=1&rapide')
        console.wait_for_function("document.querySelector('#code').textContent.length === 4")
        code = console.inner_text('#code')
        print('Partie', code)

        tels = {}
        for i in range(N):
            pid = f'test{i}'
            t = ctx.new_page()
            t.on('pageerror', lambda e, i=i: erreurs.append(f'téléphone {i}: {e}'))
            t.goto(f'{BASE}/j/{code}?local=1&rapide&auto&nom={NOMS[i]}&pid={pid}')
            tels[pid] = t
        console.wait_for_function(f'window.__ta.S.joueurs.length === {N}', timeout=15000 * K)
        console.click('#btn-lancer')
        # « Passer » : visible sur le téléphone de l'hôte (premier arrivé) seulement, pendant l'accueil
        hote = tels['test0']
        # (mode accéléré : l'accueil est très court, on clique dès que le bouton apparaît)
        hote.wait_for_function("() => { const b = document.querySelector('#passer'); if (b.hidden) return false; b.click(); return true; }", polling=5, timeout=5000 * K)
        assert tels['test1'].is_hidden('#passer'), 'le bouton Passer ne doit apparaître que chez l’hôte'
        console.wait_for_function("window.__ta.S.phase === 'lecture' || window.__ta.S.q >= 1", timeout=5000 * K)
        print('Accueil passé depuis le téléphone de l’hôte')

        assert N >= 4, 'la manche 1 se joue à partir de 4 joueurs'
        s_fin = None
        debut = time.time()
        reponses = 0
        bonnes = 0
        dernier = None
        double_buzz = 0
        while time.time() - debut < 240 * (4 if K > 1 else 1):
            s = etat(console)
            if s['phase'] == 'fin':
                # État et écrans des téléphones avant de passer l'annonce (ensuite la manche 2 commence)
                for pid, t in tels.items():
                    t.wait_for_function("document.body.dataset.ecran === 'message'", timeout=5000 * K)
                console.wait_for_function('window.__ta.S.passable', polling=5, timeout=3000 * K)
                s_fin = etat(console)
                console.keyboard.press('Space')  # annonce des qualifiés passée depuis la console
                console.wait_for_function('!window.__ta.S.passable', timeout=3000 * K)
                print('Annonce des qualifiés passée avec la touche Espace')
                break
            cle = (s['q'], len(s['bloques']), s['phase'])
            if s['phase'] in ('lecture', 'attente') and s['buzzOuvert'] and cle != dernier:
                dernier = cle
                libres = [j['pid'] for j in s['joueurs'] if not j['qualifie'] and j['pid'] not in s['bloques']]
                if libres:
                    time.sleep(random.uniform(0.05, 0.4))
                    qui = random.sample(libres, min(len(libres), 2 if random.random() < 0.3 else 1))
                    if len(qui) == 2:
                        double_buzz += 1
                    for pid in qui:  # deux appuis quasi simultanés : l'arbitrage doit n'en garder qu'un
                        tels[pid].dispatch_event('#buzzer', 'pointerdown')
            elif s['phase'] == 'reponse' and cle != dernier:
                dernier = cle
                t = tels[s['repondant']]
                q = console.evaluate('() => window.__ta.question')
                juste = random.random() < 0.7
                txt = ('euh ' + q['reponse']) if juste else 'je ne sais pas'
                t.wait_for_selector('body[data-ecran="clavier"]', timeout=5000 * K)
                t.fill('#reponse-texte', txt)
                t.press('#reponse-texte', 'Enter')
                reponses += 1
                bonnes += juste
            time.sleep(0.05)

        s = s_fin
        qualifies = [j for j in s['joueurs'] if j['qualifie']]
        print(f"Phase finale : {s['phase']} · {s['q']} questions · {reponses} réponses ({bonnes} justes) · {double_buzz} doubles buzz")
        for j in sorted(s['joueurs'], key=lambda j: -j['score']):
            print(f"  {j['nom']:8} {j['score']:2} pts {'qualifié #' + str(j['rangQualif']) if j['qualifie'] else ''}")
        attendu = 3 if N == 4 else 4 if N <= 8 else 6
        assert s['phase'] == 'fin', 'la manche ne s’est pas terminée'
        assert len(qualifies) == attendu, f'{len(qualifies)} qualifiés au lieu de {attendu}'
        os.makedirs('tests/captures', exist_ok=True)
        console.screenshot(path='tests/captures/console-fin.png')
        assert not erreurs, erreurs
        if os.environ.get('VOIX') == 'reel':
            import base64, json as _json
            lectures = console.evaluate('() => window.__lectures')
            rapport = {'appels': appels, 'lectures': lectures, 'avertissements': avertissements}
            os.makedirs('/tmp/voix-reelle', exist_ok=True)
            _json.dump(rapport, open('/tmp/voix-reelle/rapport.json', 'w'), ensure_ascii=False, indent=1)
            for i, (t, a) in enumerate(clips.items()):
                open(f'/tmp/voix-reelle/{i:03d}.mp3', 'wb').write(base64.b64decode(a))
                open(f'/tmp/voix-reelle/{i:03d}.txt', 'w').write(t)
            print(f"Vraie voix : {len(appels)} générations, {sum(1 for a in appels if a['statut'] != 200)} échecs, {len(lectures)} lectures, {len(avertissements)} avertissements")
        if os.environ.get('VOIX') == 'eleven':
            nom = console.evaluate('() => document.querySelector("#voix-volt").textContent')
            assert 'ElevenLabs' in nom, nom
            assert len(appels) > 10, appels
            print(f"Voix ElevenLabs simulée : {len(appels)} phrases générées, {len(set(appels))} distinctes")
        print('OK')
        nav.close()


if __name__ == '__main__':
    main()

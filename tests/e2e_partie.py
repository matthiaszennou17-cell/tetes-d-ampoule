"""Partie complète simulée : Neuf points gagnants, Quatre à la suite (avec jeu décisif éventuel) et Face-à-face.

Une console et des téléphones dans le même navigateur, mode test local (?local=1) et accéléré (?rapide), réponses au
clavier. Lancer d'abord le serveur : npm run dev   (puis : python3 tests/e2e_partie.py [nb_joueurs] [graine])
"""
import os
import random
import sys
import time

from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:8888')
N = int(sys.argv[1]) if len(sys.argv) > 1 else 4
random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 7)
TOUR = os.environ.get('TOUR')  # dossier où ranger une capture de chaque écran (TOUR=tests/captures/tour)
NOMS = ['Ana', 'Bilal', 'Chloé', 'Dov', 'Elsa', 'Farid', 'Gaëlle', 'Hugo', 'Inès', 'Jules', 'Kenza', 'Léo']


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
        console.set_viewport_size({'width': 1600, 'height': 900})
        console.on('pageerror', lambda e: erreurs.append(f'console: {e}'))
        console.goto(f'{BASE}/?local=1&rapide')
        console.wait_for_function("document.querySelector('#code').textContent.length === 4")
        code = console.inner_text('#code')
        tels = {}
        for i in range(N):
            pid = f'test{i}'
            t = ctx.new_page()
            t.set_viewport_size({'width': 390, 'height': 844})
            t.on('pageerror', lambda e, i=i: erreurs.append(f'téléphone {i}: {e}'))
            t.goto(f'{BASE}/j/{code}?local=1&rapide&auto&nom={NOMS[i]}&pid={pid}')
            tels[pid] = t
        console.wait_for_function(f'window.__ta.S.joueurs.length === {N}', timeout=15000)
        if TOUR:
            os.makedirs(TOUR, exist_ok=True)
            console.screenshot(path=f'{TOUR}/c-0-accueil.png')
            tels['test0'].screenshot(path=f'{TOUR}/t-0-attente.png')
        console.click('#btn-lancer')
        print('Partie', code, f'· {N} joueurs')

        vu = set()
        manches = set()
        stats = {'choix_theme': 0, 'main': 0, 'reponses': 0, 'departage': 0, 'series4': 0}
        debut = time.time()
        while time.time() - debut < int(os.environ.get('LIMITE', 900)):
            s = etat(console)
            if s['manche'] not in manches:
                print(f"  … manche {s['manche']} ({int(time.time() - debut)} s)", flush=True)
            manches.add(s['manche'])
            if s['departage'] and 'dep' not in vu:
                vu.add('dep')
                stats['departage'] += 1
                print('  Jeu décisif entre', [j['nom'] for j in s['joueurs'] if j['pid'] in s['departage']['joueurs']])
            if s['phase'] == 'vainqueur':
                break
            if os.environ.get('DEBUG') and int(time.time() - debut) % 10 == 0:
                print('   ', int(time.time() - debut), s['manche'], s['phase'], s['q'], s['eligibles'], s['buzzOuvert'], s['m3'] and s['m3']['ecoule'], flush=True)
            if s['passable'] and random.random() < 0.5:
                console.keyboard.press('Space')  # on passe une annonce sur deux
            for m, ph in ((2, 'verdict'), (3, 'lecture')):  # captures d'écran de contrôle
                if s['manche'] == m and s['phase'] == ph and ('cap', m) not in vu and (m != 2 or (s['m2'] or {}).get('serie')):
                    vu.add(('cap', m))
                    os.makedirs('tests/captures', exist_ok=True)
                    console.screenshot(path=f'tests/captures/console-manche{m}.png')
                    if m == 3 and s['m3']['main']:
                        tels[s['m3']['main']].screenshot(path='tests/captures/telephone-main.png')
            if TOUR:  # visite guidée : une capture de chaque écran rencontré (console + téléphone concerné)
                ecran = (s['manche'], s['phase'], bool(s['departage']))
                if ecran not in vu:
                    vu.add(ecran)
                    nomc = f"{s['manche']}-{s['phase']}{'-dep' if s['departage'] else ''}"
                    console.screenshot(path=f'{TOUR}/c-{nomc}.png')
                    qui = s['repondant'] or (s['m2'] or {}).get('choisit') or (s['m3'] or {}).get('main') or next(iter(tels))
                    if qui in tels:
                        tels[qui].screenshot(path=f'{TOUR}/t-{nomc}.png')
            cle = (s['q'], len(s['bloques']), s['phase'], s['manche'], s['finReponse'] if s['phase'] == 'reponse' else None)
            if cle in vu:
                time.sleep(0.03)
                continue
            if s['phase'] == 'choix' and s['m2'] and s['m2']['choisit']:
                vu.add(cle)
                t = tels[s['m2']['choisit']]
                ok = t.evaluate('''() => { const b = [...document.querySelectorAll('body[data-ecran="choix"] #choix button:not([disabled])')];
                    if (!b.length) return false; b[Math.floor(Math.random() * b.length)].click(); return true; }''')
                stats['choix_theme'] += ok
            elif s['phase'] == 'main' and s['m3'] and s['m3']['propose']:
                vu.add(cle)
                t = tels[s['m3']['propose']]
                t.wait_for_selector('body[data-ecran="choix"] #choix button', timeout=3000)
                ok = t.evaluate('(v) => { const b = document.querySelector(`body[data-ecran="choix"] #choix button[data-main="${v}"]`); b?.click(); return !!b; }', '1' if random.random() < 0.7 else '0')
                stats['main'] += ok
            elif s['phase'] in ('lecture', 'attente') and s['buzzOuvert'] and s['eligibles']:
                vu.add(cle + (tuple(s['eligibles']),))
                libres = [p for p in s['eligibles'] if p not in s['bloques']]
                if libres and random.random() < 0.8:
                    time.sleep(random.uniform(0.02, 0.2))
                    qui = random.sample(libres, min(len(libres), 2 if random.random() < 0.3 else 1))
                    for pid in qui:
                        tels[pid].dispatch_event('#buzzer', 'pointerdown')
            elif s['phase'] == 'reponse':
                vu.add(cle)
                t = tels[s['repondant']]
                q = console.evaluate('() => window.__ta.question')
                assert q, 'question en cours introuvable'
                juste = random.random() < (0.75 if s['manche'] == 2 else 0.6)
                t.wait_for_selector('body[data-ecran="clavier"]', timeout=5000)
                t.fill('#reponse-texte', ('euh ' + q['reponse']) if juste else 'aucune idée')
                t.press('#reponse-texte', 'Enter')
                stats['reponses'] += 1
            time.sleep(0.03)

        s = etat(console)
        if s['phase'] != 'vainqueur':
            print('BLOQUÉ', {k: s[k] for k in ('manche', 'phase', 'q', 'eligibles', 'buzzOuvert', 'repondant', 'passable', 'm3')})
            print(console.evaluate("() => [...document.querySelectorAll('#journal li')].slice(0, 8).map((l) => l.textContent)"))
        print(f"Phase finale : {s['phase']} · manches jouées {sorted(manches)} · {stats}")
        for j in s['joueurs']:
            print(f"  {j['nom']:8} {'éliminé' if j['elimine'] else 'finaliste'} · {j['score']} pts")
        assert s['phase'] == 'vainqueur', 'la partie ne s’est pas terminée'
        finalistes = [j for j in s['joueurs'] if not j['elimine']]
        assert len(finalistes) == min(2, N), f'{len(finalistes)} finalistes'
        gagnant = next(j for j in s['joueurs'] if j['pid'] == s['vainqueur'])
        print(f"Vainqueur : {gagnant['nom']} ({gagnant['score']} points sur {s['m3']['cible']})")
        attendues = {1, 2, 3} if N >= 4 else {2, 3} if N == 3 else {3}
        assert attendues <= manches, f'manches jouées {manches}'
        for pid, t in tels.items():
            t.wait_for_function("document.body.dataset.ecran === 'message'", timeout=5000)
        os.makedirs('tests/captures', exist_ok=True)
        console.screenshot(path='tests/captures/console-vainqueur.png')
        assert not erreurs, erreurs
        print('OK')
        nav.close()


if __name__ == '__main__':
    main()

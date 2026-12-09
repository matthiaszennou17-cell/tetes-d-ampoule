// Temps réel (repris du blindtest) : Ably en production, BroadcastChannel entre onglets pour tester sur un seul
// ordinateur (?local=1). Un canal par partie : « ta:CODE ».

export const isLocalMode = () => new URLSearchParams(location.search).has('local');

export type Transport = {
  kind: 'local' | 'ably';
  on(name: string, fn: (data: any) => void): void;
  publish(name: string, data: unknown): Promise<void>;
  close(): void;
};

declare global { interface Window { Ably?: any; qrcode?: any } }

export async function createTransport({ code, clientId, onStatus }: { code: string; clientId: string; onStatus?: (s: string, reason?: string) => void }): Promise<Transport> {
  const handlers: Record<string, (d: any) => void> = {};
  const dispatch = (name: string, data: unknown) => { try { handlers[name]?.(data); } catch (e) { console.error(e); } };
  const status = (s: string, reason?: string) => onStatus?.(s, reason);

  if (isLocalMode()) {
    const bc = new BroadcastChannel('ta-' + code);
    bc.onmessage = (e) => dispatch(e.data.name, e.data.data);
    setTimeout(() => status('connected'), 0);
    return {
      kind: 'local',
      on(name, fn) { handlers[name] = fn; },
      publish(name, data) { bc.postMessage({ name, data }); return Promise.resolve(); },
      close() { bc.close(); },
    };
  }

  if (!window.Ably) throw new Error('Bibliothèque temps réel non chargée');
  const rt = new window.Ably.Realtime({ authUrl: '/api/ably-token', authParams: { clientId }, clientId, echoMessages: false, closeOnUnload: true });
  rt.connection.on((st: any) => status(st.current, st.reason?.message));
  const ch = rt.channels.get('ta:' + code);
  ch.subscribe((msg: any) => dispatch(msg.name, msg.data));
  return {
    kind: 'ably',
    on(name, fn) { handlers[name] = fn; },
    publish(name, data) { return ch.publish(name, data).catch((e: Error) => status('error', 'Envoi impossible : ' + e.message)); },
    close() { rt.close(); },
  };
}

export const STATUS_LABEL: Record<string, string> = {
  initialized: 'Connexion…', connecting: 'Connexion…', connected: 'Connecté',
  disconnected: 'Reconnexion…', suspended: 'Hors ligne, nouvelle tentative', closing: 'Fermeture',
  closed: 'Déconnecté', failed: 'Échec de connexion', error: 'Erreur',
};

export function uid(n = 10): string {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (const x of crypto.getRandomValues(new Uint8Array(n))) s += a[x % a.length];
  return s;
}
export function gameCode(): string {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (const x of crypto.getRandomValues(new Uint8Array(4))) s += a[x % a.length];
  return s;
}
export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* */ } },
};
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

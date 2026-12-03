// GAV · gav-push: entrega as notificações (Web Push) que o banco põe na fila.
// Supabase → Edge Functions → Deploy a new function → Via Editor → nome "gav-push" → cole este arquivo → Deploy.
// Depois, nos detalhes da função, desligue "Verify JWT" (o agendador do banco chama sem login).
//
// Pedidos aceitos (POST, corpo JSON):
//   {"op":"key"}  devolve a chave pública para o aparelho se inscrever (cria as chaves na primeira vez);
//   {"op":"run"}  entrega o que está na fila e o resumo do dia (cada um no horário que escolheu, uma vez por dia).
// Nenhum dos dois revela dados nem permite escolher para quem enviar: só o banco decide o que vai para quem.
// Sem bibliotecas externas: só a criptografia padrão (WebCrypto). Mesmo código roda no Deno (Supabase) e no Node (testes).

const enc = new TextEncoder();

export function b64u(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(str) {
  const s = atob(String(str).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(str).length + 3) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

// Chaves VAPID: par ECDSA P-256. A pública vai para o navegador; a privada fica no banco (push_keys).
export async function makeVapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { public_key: b64u(pub), private_jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}

// Cabeçalho de autorização VAPID (RFC 8292): JWT ES256 com o destino do serviço de push.
export async function vapidHeader(endpoint, keys, subject, now = Math.floor(Date.now() / 1000)) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: now + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', keys.private_jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body)));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.public_key}`;
}

// Criptografia da mensagem (RFC 8291, aes128gcm): só o aparelho inscrito consegue ler.
export async function encryptPayload(text, p256dh, authSecret, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const uaPublic = unb64u(p256dh), auth = unb64u(authSecret);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const peer = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, local.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc.encode(text), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

export async function sendPush(sub, message, keys, subject, fetcher = fetch, ttl = 86400) {
  const body = await encryptPayload(JSON.stringify(message), sub.p256dh, sub.auth);
  const res = await fetcher(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint, keys, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: 'high',
    },
    body,
  });
  return res.status;
}

// ---------- Servidor (Supabase) ----------
const env = (k) => (globalThis.Deno ? Deno.env.get(k) : undefined) || '';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function db(path, init = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY');
  const headers = { apikey: key, 'Content-Type': 'application/json', ...(init.headers || {}) };
  if (key.split('.').length === 3) headers.Authorization = `Bearer ${key}`;
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { ...init, headers }).then(async (r) => {
    const text = await r.text();
    if (!r.ok) throw new Error(`${path}: ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  });
}

async function vapidKeys() {
  let rows = await db('push_keys?id=eq.1&select=public_key,private_jwk');
  if (rows?.length) return rows[0];
  const k = await makeVapidKeys();
  await db('push_keys', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify({ id: 1, ...k }) });
  rows = await db('push_keys?id=eq.1&select=public_key,private_jwk');
  return rows[0];
}

async function deliver(messages, keys) {
  if (!messages.length) return 0;
  const ids = [...new Set(messages.map((m) => m.user_id))];
  const subs = await db(`push_subs?select=endpoint,p256dh,auth,user_id,daily&user_id=in.(${ids.join(',')})`);
  const subject = env('VAPID_SUBJECT') || 'https://admgavpipa-tech.github.io/Gest-o-Supervis-o/';
  let sent = 0;
  await Promise.all(messages.flatMap((m) => subs.filter((s) => s.user_id === m.user_id && (!m.daily || s.daily) && (!m.endpoint || s.endpoint === m.endpoint)).map(async (s) => {
    try {
      // O resumo vale por 10 horas: se o aparelho estava desligado no horário, aparece quando ligar.
      const status = await sendPush(s, { title: m.title, body: m.body, go: m.go || '', tag: m.tag || undefined }, keys, subject, fetch, m.daily ? 10 * 3600 : 86400);
      if (status === 404 || status === 410) await db(`push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' });
      else if (status < 300) sent++;
    } catch (e) { console.error('push', e.message); }
  })));
  return sent;
}

if (globalThis.Deno) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    let op = 'run';
    try { op = (await req.json()).op || 'run'; } catch (_) { /* sem corpo: run */ }
    try {
      const keys = await vapidKeys();
      if (op === 'key') return json({ key: keys.public_key });
      const queue = await db('rpc/gav_push_claim', { method: 'POST', body: '{}' });
      const daily = (await db('rpc/gav_push_daily_claim', { method: 'POST', body: '{}' })).map((m) => ({ ...m, daily: true, tag: 'bom-dia' }));
      return json({ sent: await deliver([...queue, ...daily], keys) });
    } catch (e) {
      console.error(e);
      return json({ error: 'Falha ao enviar as notificações.' }, 500);
    }
  });
}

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
// CORS: o navegador só deixa o próprio app chamar a função. Outro endereço do app? Defina GAV_ORIGINS
// (separados por vírgula) nos segredos da função. O agendador do banco não usa navegador e não passa por aqui.
const DEFAULT_ORIGINS = 'https://admgavpipa-tech.github.io';
export function corsFor(origin) {
  const allowed = (env('GAV_ORIGINS') || DEFAULT_ORIGINS).split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean);
  const headers = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}
// Cabeçalhos CORS de cada chamada (nada compartilhado entre chamadas simultâneas).
const json = (data, status = 200, cors = {}) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function db(path, init = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY');
  const headers = { apikey: key, 'Content-Type': 'application/json', ...(init.headers || {}) };
  if (key.split('.').length === 3) headers.Authorization = `Bearer ${key}`;
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { ...init, headers }).then(async (r) => {
    const text = await r.text();
    if (!r.ok) {
      const error = new Error(`${path.split('?')[0]}: ${r.status}`);
      try { Object.assign(error, { code: JSON.parse(text).code }); } catch (_) { /* Resposta sem JSON. */ }
      throw error;
    }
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

const rpc = (name, args = {}) => db(`rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });

// ---------- Quem pode disparar a fila ----------
// Só o agendador do banco (com o segredo de public.push_cron) ou alguém da equipe logado e ativo.
// Sem isso, a chamada é recusada antes de tocar na fila.
function sameText(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function fromScheduler(req) {
  const given = req.headers.get('x-gav-cron') || '';
  if (!given) return false;
  try {
    const rows = await db('push_cron?id=eq.1&select=secret');
    return sameText(given, rows?.[0]?.secret || '');
  } catch (_) { return false; }
}
async function fromMember(req) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (token.split('.').length !== 3) return false;
  const key = env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY');
  try {
    const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
    if (!r.ok) return false;
    const user = await r.json();
    if (!user?.id || !/^[0-9a-f-]{36}$/i.test(user.id)) return false;
    const rows = await db(`profiles?id=eq.${user.id}&active=is.true&archived=is.false&pending=not.is.true&select=id`);
    return rows?.length > 0;
  } catch (_) { return false; }
}
// Pedidos do app (equipe) em sequência viram um só: a fila já é processada a cada minuto pelo agendador.
let lastMemberRun = 0;

// Só entrega nos serviços de notificação dos navegadores: um endereço forjado não faz o servidor chamar outro lugar.
export function pushHostAllowed(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && /^(([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)|android\.googleapis\.com)$/.test(u.hostname);
  } catch (_) { return false; }
}

export function pushDeliveryStatus(status) {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 404 || status === 410) return 'expired';
  return status === 408 || status === 429 || status >= 500 ? 'retry' : 'failed';
}

async function deliver(messages, keys, token = null) {
  if (!messages.length) return 0;
  const ids = [...new Set(messages.map((m) => m.user_id))];
  const subscriptions = await db(`push_subs?select=endpoint,p256dh,auth,user_id,daily&user_id=in.(${ids.join(',')})`);
  const byUser = new Map();
  for (const sub of subscriptions) {
    if (!byUser.has(sub.user_id)) byUser.set(sub.user_id, []);
    byUser.get(sub.user_id).push(sub);
  }
  const subject = env('VAPID_SUBJECT') || 'https://admgavpipa-tech.github.io/Gest-o-Supervis-o/';
  const timedFetch = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(10000), redirect: 'error' });
  async function deliverOne(message) {
    const done = new Set(message.delivered_endpoints || []);
    const devices = (byUser.get(message.user_id) || []).filter((sub) =>
      (!message.daily || sub.daily) && (!message.endpoint || sub.endpoint === message.endpoint) && !done.has(sub.endpoint));
    const delivered = [];
    let retry = false, failed = devices.length === 0 && done.size === 0;
    await Promise.all(devices.map(async (sub) => {
      try {
        if (!pushHostAllowed(sub.endpoint)) { failed = true; return; }
        const tag = message.tag || (message.id ? `gav-${message.id}` : undefined);
        const status = await sendPush(sub, { title: message.title, body: message.body, go: message.go || '', tag }, keys, subject, timedFetch, message.daily ? 36000 : 86400);
        const outcome = pushDeliveryStatus(status);
        if (outcome === 'sent') delivered.push(sub.endpoint);
        if (outcome === 'failed' || outcome === 'expired') failed = true;
        if (outcome === 'retry') retry = true;
        if (outcome === 'expired') await db(`push_subs?endpoint=eq.${encodeURIComponent(sub.endpoint)}&user_id=eq.${sub.user_id}`, { method: 'DELETE' });
      } catch (error) {
        // Sem confirmação do provedor, a reserva expira ou a fila tenta novamente.
        console.error('Falha no envio push', error.name);
        retry = true;
      }
    }));
    if (token) await rpc('gav_push_finish', { p_id: message.id, p_token: token, p_delivered: delivered, p_retry: retry, p_failed: failed });
    return delivered.length;
  }
  let sent = 0;
  for (let offset = 0; offset < messages.length; offset += 8) {
    const results = await Promise.allSettled(messages.slice(offset, offset + 8).map(deliverOne));
    for (const result of results) {
      if (result.status === 'fulfilled') sent += result.value;
      else console.error('Falha ao confirmar envio push', result.reason?.message);
    }
  }
  return sent;
}

async function runQueue(keys) {
  const token = crypto.randomUUID();
  let legacy = false;
  try { await rpc('gav_push_enqueue_daily'); }
  catch (error) {
    legacy = ['PGRST202', '42883'].includes(error.code);
    if (!legacy) console.error('Falha ao preparar resumo', error.message);
  }
  if (legacy) {
    const queue = await rpc('gav_push_claim');
    const sent = await deliver(queue, keys);
    const daily = (await rpc('gav_push_daily_claim')).map((m) => ({ ...m, daily: true, tag: 'bom-dia' }));
    return sent + await deliver(daily, keys);
  }
  return deliver(await rpc('gav_push_take', { p_token: token }), keys, token);
}

if (globalThis.Deno) {
  Deno.serve(async (req) => {
    const cors = corsFor(req.headers.get('origin') || '');
    const reply = (data, status = 200) => json(data, status, cors);
    if (req.method === 'OPTIONS') return new Response(null, { status: cors['Access-Control-Allow-Origin'] ? 204 : 403, headers: cors });
    if (req.method !== 'POST') return reply({ error: 'Método inválido.' }, 405);
    let op = 'run';
    try { op = (await req.json()).op || 'run'; } catch (_) { /* sem corpo: run */ }
    try {
      if (op !== 'key' && op !== 'run') return reply({ error: 'Operação inválida.' }, 400);
      if (op === 'run') {
        const scheduler = await fromScheduler(req);
        if (!scheduler && !(await fromMember(req))) return reply({ error: 'Não autorizado.' }, 401);
        if (!scheduler) {
          if (Date.now() - lastMemberRun < 3000) return reply({ sent: 0, waiting: true });
          lastMemberRun = Date.now();
        }
      }
      const keys = await vapidKeys();
      if (op === 'key') return reply({ key: keys.public_key });
      return reply({ sent: await runQueue(keys) });
    } catch (e) {
      console.error(e);
      return reply({ error: 'Falha ao enviar as notificações.' }, 500);
    }
  });
}

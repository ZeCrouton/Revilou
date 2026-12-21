// Relais Revilou -> Gemini (et Groq en secours). Les clés sont des secrets Cloudflare, jamais dans le site.
//   wrangler secret put GEMINI_KEY
//   wrangler secret put GROQ_KEY
// shortcut: seule l'origine est vérifiée (un script hors navigateur peut la falsifier) ; ajouter un jeton si le quota se fait voler.
const ALLOWED = ['https://zecrouton.github.io', 'http://localhost:8768', 'http://127.0.0.1:8768'];
const MAX_BODY = 2_000_000; // ~2 Mo de texte : bien plus qu'un gros cours

export default {
  async fetch(req, env){
    const origin = req.headers.get('Origin') || '';
    if(!ALLOWED.includes(origin)) return new Response('Origine refusée', {status: 403});
    const cors = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, PUT, POST', 'Access-Control-Allow-Headers': 'Content-Type, x-sync', 'Vary': 'Origin'};
    if(req.method === 'OPTIONS') return new Response(null, {headers: cors});
    if(new URL(req.url).pathname.startsWith('/sync')) return sync(req, env, cors);
    if(req.method !== 'POST') return new Response('POST seulement', {status: 405, headers: cors});
    const q = new URL(req.url).searchParams, model = q.get('model') || '', groq = q.get('provider') === 'groq';
    if(!(groq ? /^[\w.-]+\/?[\w.-]+$/ : /^gemini-[\w.-]+$/).test(model)) return new Response('Modèle invalide', {status: 400, headers: cors});
    const body = await req.text();
    if(body.length > MAX_BODY) return new Response('Cours trop long', {status: 413, headers: cors});
    const r = groq
      ? await fetch('https://api.groq.com/openai/v1/chat/completions', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + env.GROQ_KEY}, body})
      : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY}, body});
    const out = {...cors, 'Content-Type': 'application/json', 'Access-Control-Expose-Headers': 'retry-after'};
    if(r.headers.get('retry-after')) out['retry-after'] = r.headers.get('retry-after');
    return new Response(r.body, {status: r.status, headers: out});
  },
};

// Partage entre appareils : un JSON par code secret (128 bits, généré par le site), dans KV.
// Le code passe en en-tête, jamais dans l'URL (pas de trace dans les journaux).
async function sync(req, env, cors){
  const code = req.headers.get('x-sync') || '';
  if(!/^[a-z2-9]{26}$/.test(code)) return new Response('Code invalide', {status: 400, headers: cors});
  const key = 's:' + code, json = {...cors, 'Content-Type': 'application/json'}, url = new URL(req.url);
  // Sauvegardes automatiques : la première copie de chaque jour est gardée 30 jours (clé b:<code>:<AAAA-MM-JJ>).
  if(url.pathname === '/sync/backups' && req.method === 'GET'){
    const l = await env.SYNC.list({prefix: 'b:' + code + ':'});
    return new Response(JSON.stringify(l.keys.map(k => k.name.slice(-10)).sort().reverse()), {headers: json});
  }
  if(url.pathname === '/sync/backup' && req.method === 'GET'){
    const day = url.searchParams.get('day') || '';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Response('Jour invalide', {status: 400, headers: cors});
    const v = await env.SYNC.get('b:' + code + ':' + day);
    return v ? new Response(v, {headers: json}) : new Response('{}', {status: 404, headers: json});
  }
  if(url.pathname !== '/sync') return new Response('Introuvable', {status: 404, headers: cors});
  if(req.method === 'GET'){
    const v = await env.SYNC.get(key);
    return v ? new Response(v, {headers: json}) : new Response('{}', {status: 404, headers: json});
  }
  if(req.method === 'PUT'){
    const body = await req.text();
    if(body.length > 20_000_000) return new Response('Trop de données', {status: 413, headers: cors}); // KV accepte 25 Mo par valeur
    try{ JSON.parse(body); }catch(e){ return new Response('JSON invalide', {status: 400, headers: cors}); }
    await env.SYNC.put(key, body);
    const bk = 'b:' + code + ':' + new Date().toISOString().slice(0, 10);
    if(!(await env.SYNC.get(bk))) await env.SYNC.put(bk, body, {expirationTtl: 31 * 86400}); // une écriture par jour au plus
    return new Response(null, {status: 204, headers: cors});
  }
  return new Response('GET ou PUT seulement', {status: 405, headers: cors});
}

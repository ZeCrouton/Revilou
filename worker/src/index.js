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
    const cors = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin'};
    if(req.method === 'OPTIONS') return new Response(null, {headers: cors});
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

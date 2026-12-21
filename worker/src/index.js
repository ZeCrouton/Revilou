// Relais Revilou -> Gemini. La clé Gemini est un secret Cloudflare (GEMINI_KEY), jamais dans le site.
//   wrangler secret put GEMINI_KEY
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
    const model = new URL(req.url).searchParams.get('model') || '';
    if(!/^gemini-[\w.-]+$/.test(model)) return new Response('Modèle invalide', {status: 400, headers: cors});
    const body = await req.text();
    if(body.length > MAX_BODY) return new Response('Cours trop long', {status: 413, headers: cors});
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY}, body});
    return new Response(r.body, {status: r.status, headers: {...cors, 'Content-Type': 'application/json'}});
  },
};

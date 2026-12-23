// Partes usadas pelas três telas (painel, pedido e TV)
(function () {
  const CFG = window.KARAOKE || {};
  const configured = !!(CFG.url && CFG.key && !/SEU-PROJETO|COLE-AQUI/.test(CFG.url + CFG.key));
  const sb = configured && window.supabase ? window.supabase.createClient(CFG.url, CFG.key) : null;

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
  const ytOf = p => safeUrl(p.yt) || 'https://www.youtube.com/results?search_query=' + encodeURIComponent(p.title + ' ' + (p.artist || '') + ' karaoke');
  const time = t => t ? new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const songLine = p => p.title + (p.artist ? ' – ' + p.artist : '');
  // Erros do banco viram frases simples
  const errText = e => {
    const m = (e && (e.message || e.error_description)) || String(e || 'Erro desconhecido');
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com a internet. Tente de novo.';
    if (/Invalid login/i.test(m)) return 'E-mail ou senha incorretos.';
    return m;
  };

  // Lê a configuração e os pedidos da noite atual
  async function loadState() {
    const c = await sb.from('config').select('*').eq('id', 1).single();
    if (c.error) throw c.error;
    const cfg = c.data;
    const p = await sb.from('pedidos').select('*').eq('noite', cfg.noite).neq('status', 'removido').order('pos', { ascending: true });
    if (p.error) throw p.error;
    const rows = p.data || [];
    return {
      cfg, rows,
      queue: rows.filter(r => r.status === 'fila'),
      current: rows.find(r => r.status === 'cantando') || null,
      history: rows.filter(r => ['cantou', 'pulou', 'ausente'].includes(r.status))
        .sort((a, b) => new Date(a.done_at || a.created_at) - new Date(b.done_at || b.created_at))
    };
  }

  // Avisa quando algo muda no banco (tempo real), com uma checagem de segurança a cada 20 s
  function live(onChange, name) {
    let timer = null;
    const fire = () => { clearTimeout(timer); timer = setTimeout(onChange, 150); };
    sb.channel('karaoke-' + name)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, fire)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'config' }, fire)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'promos' }, fire)
      .subscribe();
    setInterval(onChange, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) onChange(); });
  }

  // Mostra instrução quando o config.js ainda não foi preenchido
  function needSetup(el) {
    if (sb) return false;
    Array.from(el.children).forEach(c => { c.hidden = true; c.style.display = 'none'; });
    el.insertAdjacentHTML('afterbegin', '<div class="setup card"><h2>Falta configurar</h2><p>Abra o arquivo <b>config.js</b> e cole a URL e a chave <b>anon public</b> do seu projeto no Supabase. O passo a passo está no LEIA-ME.</p></div>');
    return true;
  }

  // Busca músicas no catálogo (no servidor, para não baixar a lista inteira no celular)
  async function searchSongs(q, limit = 8) {
    q = String(q || '').replace(/[%,()*\\]/g, ' ').trim();
    if (!q) return [];
    let req = sb.from('musicas').select('*').limit(limit);
    req = /^\d+$/.test(q) ? req.or(`code.eq.${q},title.ilike.%${q}%`) : req.or(`title.ilike.%${q}%,artist.ilike.%${q}%`);
    const r = await req.order('title');
    return r.error ? [] : r.data;
  }

  function qrSvg(text, cell = 6) {
    try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true }); }
    catch (e) { return ''; }
  }

  function pageUrl(file) {
    const u = new URL(location.href); u.hash = ''; u.search = '';
    u.pathname = u.pathname.replace(/[^/]*$/, file);
    return u.toString();
  }

  // Horário da fila: diz se os pedidos estão abertos agora (mesma regra do banco)
  const hhmm = t => t ? String(t).slice(0, 5) : '';
  function janela(cfg) {
    if (!cfg.fila_aberta) return { ok: false, msg: 'A fila está fechada no momento.' };
    const a = hhmm(cfg.abre_as), f = hhmm(cfg.fecha_as);
    if (a && f && a !== f) {
      const n = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Sao_Paulo', hour12: false }).slice(0, 5);
      const dentro = a < f ? (n >= a && n < f) : (n >= a || n < f);
      if (!dentro) return { ok: false, msg: 'Os pedidos funcionam das ' + a + ' às ' + f + '.' };
    }
    return { ok: true, msg: '' };
  }
  const dur = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ---------- Onda 4 ----------
  const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const media = p => p.votos_n ? p.votos_soma / p.votos_n : 0;
  const nota = p => p.votos_n ? media(p).toFixed(1).replace('.', ',') : '';
  // Ranking: só entra quem teve o mínimo de votos
  const ranking = (rows, min) => rows.filter(p => (p.status === 'cantou' || p.status === 'cantando') && p.votos_n >= (min || 1))
    .sort((a, b) => media(b) - media(a) || b.votos_n - a.votos_n);
  // Identidade do celular para o voto (fica guardada no próprio aparelho)
  function deviceId() {
    try {
      let d = localStorage.getItem('karaoke-aparelho');
      if (!d) { d = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); localStorage.setItem('karaoke-aparelho', d); }
      return d;
    } catch (e) { return 'sem-armazenamento-' + Math.random().toString(36).slice(2, 10); }
  }
  async function loadPromos(all) {
    let q = sb.from('promos').select('*').order('ordem').order('id');
    if (!all) q = q.eq('ativo', true);
    const r = await q; return r.error ? [] : r.data;
  }

  // ---------- Player ----------
  // Tira o código do vídeo de um link do YouTube (watch, youtu.be, shorts, embed)
  function ytId(u) {
    if (!u) return '';
    const m = String(u).match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }
  const ytKey = (CFG.youtubeKey && !/COLE-AQUI/.test(CFG.youtubeKey)) ? CFG.youtubeKey : '';
  // Busca vídeos de karaokê que podem tocar fora do YouTube (até 5 opções)
  async function searchYouTube(q) {
    if (!ytKey) return [];
    const url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=5&q='
      + encodeURIComponent(q) + '&key=' + encodeURIComponent(ytKey);
    const r = await fetch(url);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(/quota/i.test(JSON.stringify(j)) ? 'A cota diária de buscas do YouTube acabou. Cole os links à mão até amanhã.' : 'A busca no YouTube falhou. Confira a chave no config.js.');
    return (j.items || []).map(it => ({ id: it.id.videoId, title: it.snippet.title, channel: it.snippet.channelTitle, thumb: (it.snippet.thumbnails.default || {}).url || '' }));
  }
  // Canal ao vivo entre a TV e o painel (a TV avisa o que está tocando)
  const tvChannel = () => sb.channel('karaoke-tv', { config: { broadcast: { self: false } } });

  window.K = { sb, $, esc, norm, safeUrl, ytOf, time, today, songLine, errText, loadState, live, needSetup, searchSongs, qrSvg, pageUrl, hhmm, janela, dur, brl, media, nota, ranking, deviceId, loadPromos, ytId, ytKey, searchYouTube, tvChannel };
})();

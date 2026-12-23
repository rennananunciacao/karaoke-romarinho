// In-memory fake of the Supabase client, shared across tabs via localStorage
(function(){
  const KEY='mockdb';
  const load=()=>JSON.parse(localStorage.getItem(KEY)||'null')||{config:[{id:1,bar:'Karaokê do Romarinho',tv:'Peça',mode:'rodizio',max_por_cantor:2,volta:2,sem_repetir:true,fila_aberta:true,noite:'2026-12-20',tempo_max_min:1,mostrar_tempo_tv:true,abre_as:null,fecha_as:null,votacao_ativa:true,ranking_min:1,fura_ativo:true,fura_preco:5,fura_posicao:1,auto_avancar:true,intervalo_seg:2,fila_sobre_video:true}],player:[{id:1,seq:0,cmd:'',arg:null,at:new Date().toISOString()}],promos:[{id:1,titulo:'Chopp em dobro',detalhe:'Até 22h',ativo:true,ordem:0}],filtro:[{id:1,palavras:['porra','cu']}],musicas:[],pedidos:[],seq:1};
  const save=d=>localStorage.setItem(KEY,JSON.stringify(d));
  const subs=[];
  function Q(table){ this.t=table; this.f=[]; this.op='select'; }
  Q.prototype.select=function(){return this}; Q.prototype.limit=function(){return this}; Q.prototype.range=function(a,b){this.rg=[a,b];return this};
  Q.prototype.order=function(k,o){this.ord=[k,(o&&o.ascending===false)?-1:1];return this};
  Q.prototype.eq=function(k,v){this.f.push(r=>r[k]==v);return this}; Q.prototype.neq=function(k,v){this.f.push(r=>r[k]!=v);return this};
  Q.prototype.gte=function(k,v){this.f.push(r=>r[k]>=v);return this};Q.prototype.lte=function(k,v){this.f.push(r=>r[k]<=v);return this};
  Q.prototype.in=function(k,v){this.f.push(r=>v.includes(r[k]));return this};
  Q.prototype.or=function(s){const parts=s.split(',');this.f.push(r=>parts.some(p=>{const [k,op,...v]=p.split('.');const val=v.join('.');return op==='eq'?r[k]==val:String(r[k]).toLowerCase().includes(val.replace(/%/g,'').toLowerCase())}));return this};
  Q.prototype.single=function(){this.one=true;return this};
  Q.prototype.update=function(d){this.op='update';this.d=d;return this}; Q.prototype.delete=function(){this.op='delete';return this};
  Q.prototype.insert=function(d){this.op='insert';this.d=[].concat(d);return this};
  Q.prototype.upsert=function(d){this.op='upsert';this.d=[].concat(d);return this};
  Q.prototype.then=function(res,rej){ try{ res(this.exec()); }catch(e){ rej(e);} };
  Q.prototype.exec=function(){
    const db=load(); let rows=db[this.t]; const m=r=>this.f.every(f=>f(r));
    if(this.op==='update'){ const hit=rows.filter(m); hit.forEach(r=>{ if(this.d.status==='cantando'&&r.status!=='cantando') r.started_at=new Date(Date.now()-75000).toISOString(); Object.assign(r,this.d)}); save(db); notify(); return {data:hit.map(r=>({id:r.id})),error:null}; }
    if(this.op==='delete'){ db[this.t]=rows.filter(r=>!m(r)); save(db); notify(); return {data:null,error:null}; }
    if(this.op==='insert'){ this.d.forEach(n=>rows.push(Object.assign({id:db.seq++},n))); save(db); notify(); return {data:null,error:null}; }
    if(this.op==='upsert'){ this.d.forEach(n=>{const i=rows.findIndex(r=>r.code===n.code); i>-1?Object.assign(rows[i],n):rows.push(n)}); save(db); return {data:null,error:null}; }
    let out=rows.filter(m); if(this.ord){const [k,d]=this.ord;out.sort((a,b)=>a[k]>b[k]?d:a[k]<b[k]?-d:0)}
    if(this.rg) out=out.slice(this.rg[0],this.rg[1]+1);
    return {data:this.one?out[0]:out,error:null};
  };
  function notify(){ setTimeout(()=>subs.forEach(f=>f()),10); localStorage.setItem('mockping',Date.now()); }
  window.addEventListener('storage',e=>{ if(e.key==='mockping') subs.forEach(f=>f()); if(e.key==='mockbc'&&e.newValue){ const m=JSON.parse(e.newValue); (window.__bsubs||[]).forEach(([ev,f])=>{ if(ev===m.event) f({payload:m.payload}); }); } });
  function rpc(name,a){
    if(name==='votar'){ const db=load(); const p=db.pedidos.find(x=>x.id===a.p_pedido); if(!p||p.status!=='cantando') return Promise.resolve({error:{message:'A votação para essa apresentação já fechou.'}});
      db.votos=db.votos||{}; const k=a.p_pedido+':'+a.p_device; if(db.votos[k]){p.votos_soma+=a.p_nota-db.votos[k]} else {p.votos_n++;p.votos_soma+=a.p_nota} db.votos[k]=a.p_nota; save(db); notify(); return Promise.resolve({data:[{media:p.votos_soma/p.votos_n,votos:p.votos_n}],error:null}); }
    const db=load(), c=db.config[0];
    const err=m=>Promise.resolve({data:null,error:{message:m}});
    if(!c.fila_aberta) return err('A fila está fechada no momento.');
    const q=db.pedidos.filter(p=>p.noite===c.noite&&p.status==='fila').sort((x,y)=>x.pos-y.pos);
    const n=db.pedidos.filter(p=>p.noite===c.noite&&['fila','cantando'].includes(p.status)&&p.singer.toLowerCase()===a.p_singer.toLowerCase()).length;
    if(n>=c.max_por_cantor) return err(a.p_singer+' já tem '+n+' música(s) na fila. O limite é '+c.max_por_cantor+'.');
    const key=p=>c.mode==='mesa'&&p.mesa?'m'+p.mesa:p.singer.toLowerCase();
    const me={singer:a.p_singer,mesa:a.p_mesa}; const r=q.filter(p=>key(p)===key(me)).length;
    const cnt={}; const rounds=q.map(p=>{const k=key(p);cnt[k]=(cnt[k]||0);return cnt[k]++});
    let after=null; q.forEach((p,i)=>{if(rounds[i]<=r) after=p.pos});
    let pos; if(c.mode==='chegada') pos=(q.length?q[q.length-1].pos:0)+1; else if(after==null) pos=(q.length?q[0].pos:1)-1; else { const nx=q.find(p=>p.pos>after); pos=nx?(after+nx.pos)/2:after+1; }
    const id=db.seq++; db.pedidos.push({id,created_at:new Date().toISOString(),noite:c.noite,singer:a.p_singer,mesa:a.p_mesa,title:a.p_title,artist:a.p_artist,code:a.p_code,yt:a.p_yt,status:'fila',pos,absent:0,done_at:null,votos_n:0,votos_soma:0,comanda:a.p_comanda||'',fura_status:(a.p_fura&&c.fura_ativo)?'pendente':'',fura_valor:0});
    save(db); notify();
    return Promise.resolve({data:[{pedido_id:id,posicao:q.filter(p=>p.pos<=pos).length+1}],error:null});
  }
  let session=JSON.parse(localStorage.getItem('mocksess')||'null');
  window.supabase={createClient:()=>({
    from:t=>new Q(t), rpc,
    channel:()=>{const ch={on:(a,b,f)=>{ if(a==='broadcast'){ (window.__bsubs=window.__bsubs||[]).push([b.event,f]); } else subs.push(f); return ch},subscribe:()=>ch,send:(m)=>{localStorage.setItem('mockbc',JSON.stringify(Object.assign({r:Math.random()},m))); return Promise.resolve('ok')}};return ch},
    auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>{},
      signInWithPassword:async({email,password})=>password==='certa'?(session={u:email},localStorage.setItem('mocksess',JSON.stringify(session)),{data:{},error:null}):{error:{message:'Invalid login credentials'}},
      signOut:async()=>{session=null}}
  })};
})();

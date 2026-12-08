const OWNERS=['fiorella@petrus.local','milena@petrus.local'];
const PUBLIC=document.body.dataset.mode==='catalogue';
const COLL='wine_list', DOC='main', LOCAL_KEY='petrusWineListLocal2', PUBCOLL='wine_list_public', CACHE_KEY='petrusCatalogueV1';
const RCOLL=PUBLIC?PUBCOLL:COLL;
const PX=552.84*96/72, PW=552.84, PH=751.32, CL=61, CT=62, CW=414;
const FILE_BASE='TEST - Wine List - PET';
let DATA=null, hidden=new Set(), IMGS={}, cloud=true, view='list', lastHidden=null, q='', LAYOUT=[], SHEETS=[], userEmail='';
let EDIT=false, GUEST=false, undoStack=[], LASTREV=0, pendingFocus=null;
const LV={cat:-1,title:0,h1:1,h2:2,h3:3};
const lvl=x=>(x.t==='title'&&x.sub)?0.5:LV[x.t];
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const rich=s=>esc(s).replace(/(\d)(er|ème|ère)\b/g,'$1<sup>$2</sup>');
const EYE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

/* ───────── Access + storage ───────── */
if(PUBLIC){
  $('gate').style.display='none';$('app').style.display='block';
  bootPublic();
}else auth.onAuthStateChanged(user=>{
  if(!user){location.href='index.html';return}
  if(!OWNERS.includes(user.email)){$('gate').innerHTML='<div>Apologies, you don’t have access.<br><a href="index.html">← Back to home</a></div>';return}
  userEmail=user.email;
  if(typeof logAccess==='function')logAccess(user,'page_view','wine-list.html');
  $('gate').style.display='none';$('app').style.display='block';
  boot();
});
function localLoad(){try{return JSON.parse(localStorage.getItem(LOCAL_KEY)||'null')}catch(e){return null}}
function localSave(){try{localStorage.setItem(LOCAL_KEY,JSON.stringify({data:DATA,hidden:[...hidden]}))}catch(e){}}
function goLocal(){cloud=false;$('localNote').style.display='block'}
function applyDoc(d){
  if(d&&d.data&&d.version===2){DATA=JSON.parse(d.data);hidden=new Set(d.hidden||[]);LASTREV=d.rev||0;return true}
  return false;
}
async function loadImages(){
  const ids=['logo','img18','img20','img40'];
  for(const id of ids){
    try{const s=await db.collection(RCOLL).doc('img_'+id).get();if(s.exists)IMGS[id]={w:s.data().w,h:s.data().h,b64:s.data().b64}}catch(e){}
  }
}
async function waitFonts(){
  const want=['9pt Carlito','700 9pt Carlito','italic 9pt Carlito','28pt Tangerine','26pt Questrial'];
  try{await Promise.race([Promise.all(want.map(f=>document.fonts.load(f))).then(()=>document.fonts.ready),new Promise(r=>setTimeout(r,6000))])}catch(e){}
}
async function boot(){
  await waitFonts();
  try{
    const s=await db.collection(COLL).doc(DOC).get();
    if(s.exists)applyDoc(s.data());
    if(DATA)await loadImages();
    await loadPubMeta();
    db.collection(COLL).doc(DOC).onSnapshot(sn=>{
      if(!sn.exists||sn.metadata.hasPendingWrites||!DATA)return;
      const r=sn.data();if(r.version!==2)return;
      const h=r.hidden||[];
      const newData=r.rev&&r.rev!==LASTREV;
      if(newData||h.length!==hidden.size||h.some(x=>!hidden.has(x))){
        const a=document.activeElement;if(a&&a.classList&&a.classList.contains('ed'))return;
        applyDoc(r);render()}
    },()=>{});
  }catch(e){
    goLocal();const l=localLoad();if(l&&l.data&&l.data.version===2){DATA=l.data;hidden=new Set(l.hidden||[])}
  }
  if(GUEST_ONLY){GUEST=true;gp=1;document.title='Petrus — Wine List'}
  start();
  if(!PUBLIC)dailyBackup();
}
async function dailyBackup(){
  if(!cloud||!DATA)return;
  const d=new Date(),id='backup_'+d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
  try{
    const s=await db.collection(COLL).doc(id).get();
    if(!s.exists)await db.collection(COLL).doc(id).set({data:JSON.stringify(DATA),hidden:[...hidden],version:2,at:firebase.firestore.FieldValue.serverTimestamp(),by:userEmail});
  }catch(e){}
}
function start(){
  if(!DATA){$('importView').style.display='block';$('split').style.display='none';SHEETS=[];nav();return}
  $('importView').style.display='none';$('split').style.display='';view='list';render();
}
function persist(full){
  if(PUBLIC)return;
  localSave();updPub();
  if(!cloud)return;
  const o={hidden:[...hidden],version:2,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:userEmail};
  if(full){o.data=JSON.stringify(DATA);LASTREV=Date.now();o.rev=LASTREV}
  db.collection(COLL).doc(DOC).set(o,{merge:true}).catch(()=>goLocal());
}
$('bImport').onclick=()=>$('fImport').click();
$('fImport').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  const msg=$('impMsg');
  try{
    msg.textContent='Reading…';
    const d=JSON.parse(await f.text());
    if(!d||!d.data||!Array.isArray(d.data.sheets))throw new Error('bad');
    DATA=d.data;hidden=new Set(d.hidden||[]);undoStack=[];
    IMGS={};for(const k in d.images){IMGS[k]=d.images[k]}
    localSave();
    if(cloud){
      try{
        msg.textContent='Saving…';
        for(const k in d.images)await db.collection(COLL).doc('img_'+k).set(d.images[k]);
        LASTREV=Date.now();await db.collection(COLL).doc(DOC).set({data:JSON.stringify(DATA),version:2,rev:LASTREV,hidden:[...hidden],updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:userEmail});
      }catch(x){goLocal()}
    }
    view='list';start();
  }catch(x){msg.textContent='That file is not a wine list export.'}
};

/* ───────── Layout ───────── */
const FLOWHEAD=new Set(['cat','title','h1','h2','h3']);
function visibleList(sh){
  const it=sh.items;
  const vis=it.map(x=>x.t==='wine'?!hidden.has(x.id):true);
  it.forEach((h,i)=>{
    if(!(h.t in LV))return;
    let saw=false;
    for(let j=i+1;j<it.length;j++){
      if(it[j].t in LV&&lvl(it[j])<=lvl(h))break;
      if(vis[j]&&!(it[j].t in LV)){saw=true;break}
    }
    vis[i]=saw;
  });
  const out=[];let carry=0;
  it.forEach((x,i)=>{
    if(!vis[i]){if(x.t==='wine'||x.t==='para')carry=Math.max(carry,x.mt||0);else carry=0;return}
    const flowRow=(x.t==='wine'||x.t==='para'||x.t==='quote');
    out.push({op:x,mt:Math.max(x.mt||0,flowRow?carry:0)});
    carry=0;
  });
  return out;
}
const TB_EYE='<button class="tbb" data-act="eye" title="Out of stock">'+EYE+'</button>';
const TB_MORE='<button class="tbb" data-act="menu" title="Edit">⋯</button>';
const tbHtml=()=>'';

function titleLh(x){return (x.sz||28)>=26?40:34}
function elFor(x,mt){
  const d=document.createElement('div');d._op=x;d.style.marginTop=(mt||0)+'pt';
  if(x.t==='cat'){d.className='cat hd';d.textContent=x.text}
  else if(x.t==='title'){d.className='ptitle hd';d.style.cssText+=';font-size:'+x.sz+'pt;line-height:'+titleLh(x)+'pt';d.textContent=x.text}
  else if(x.t==='h1'){d.className='h1 hd';d.style.cssText+=';font-size:'+(x.sz||12)+'pt;line-height:17pt';d.textContent=x.text}
  else if(x.t==='h2'||x.t==='h3'){d.className=x.t+' hd';d.textContent=x.text}
  if(EDIT&&!GUEST&&(x.t in LV))d.insertAdjacentHTML('beforeend',tbHtml(x));
  if(x.t==='para'){d.className='para';d.innerHTML=x.lines.map(l=>'<div>'+rich(l)+'</div>').join('')}
  if(x.t==='quote'){d.className='quote';d.innerHTML='<b>'+esc(x.title)+'</b>'+x.lines.map(l=>'<div>'+esc(l)+'</div>').join('')}
  else if(x.t==='wine'){
    d.className='r';
    d.innerHTML='<span class="n">'+rich(x.name)+(x.star?'<em>'+esc(x.star)+'</em>':'')+'</span>'
      +(x.note?'<span class="nt">'+esc(x.note)+'</span>':'')
      +'<span class="v">'+esc(x.vintage)+'</span><span class="p">'+esc(x.price)+'</span>'
      +tbHtml(x);
  }
  return d;
}
function fzEl(x,top){
  const d=document.createElement('div');d.className='fzl';d._op=x;
  d.style.cssText='top:'+top+'pt;height:'+x.h+'pt;line-height:'+x.h+'pt';
  x.segs.forEach(g=>{
    const s=document.createElement('span');s.className='f-'+g.f;s.textContent=g.t;
    s.style.fontSize=g.s+'pt';
    if(g.al==='r')s.style.right=(PW-g.x)+'pt';
    else if(g.al==='c'){s.style.left=g.x+'pt';s.style.transform='translateX(-50%)'}
    else s.style.left=g.x+'pt';
    d.appendChild(s);
  });
  return d;
}
function imgEl(x){
  const im=document.createElement('img');im._op=x;
  im.style.cssText='position:absolute;left:'+x.x+'pt;top:'+x.y+'pt;width:'+x.w+'pt;height:'+x.h+'pt';
  const g=IMGS[x.id];if(g)im.src='data:image/png;base64,'+g.b64;
  return im;
}
function newPaper(host,sheet){
  const p=document.createElement('section');p.className='paper';p.dataset.sheet=sheet.id;
  p.innerHTML='<div class="c"></div><div class="lay"></div><div class="pn"></div>';host.appendChild(p);p._n=0;return p;
}
const over=p=>{const c=p.querySelector('.c');return c.scrollHeight>c.clientHeight+1};

function build(){
  document.body.classList.add('measure');
  const host=$('papers');host.style.zoom=1;host.style.display='flex';host.innerHTML='';
  const papers=[],marks=[];SHEETS=[];let indexPaper=null;
  DATA.sheets.forEach(sh=>{
    const mine=[];
    const add=()=>{const p=newPaper(host,sh);mine.push(p);papers.push(p);return p};
    if(sh.index){indexPaper=add();SHEETS.push({sh,papers:mine});return}
    if(sh.frozen){
      const p=add();
      sh.items.forEach(x=>{
        if(x.ix)marks.push({ix:x.ix,p});
        if(x.t==='img'){p.querySelector('.lay').appendChild(imgEl(x))}
        else p.querySelector('.lay').appendChild(fzEl(x,x.y));
      });
      SHEETS.push({sh,papers:mine});return;
    }
    const list=visibleList(sh);
    if(!list.length)return;
    let p=null;
    list.forEach((en,idx)=>{
      const x=en.op;
      if(x.t==='img'){
        const ip=add();ip.querySelector('.lay').appendChild(imgEl(x));p=null;return;
      }
      if(!p||(x.pb&&p._n>0)){p=add()}
      const first=p._n===0;
      const keep=first&&(x.pb||list[0].op===x);
      const e=elFor(x,first?(keep?Math.min(en.mt,12):0):en.mt);
      const c=p.querySelector('.c');c.appendChild(e);p._n++;
      if(x.ix)marks.push({ix:x.ix,el:e});
      if(over(p)&&!first){
        c.removeChild(e);p._n--;
        const carry=[];
        while(c.lastElementChild&&c.lastElementChild.classList.contains('hd')){carry.unshift(c.removeChild(c.lastElementChild));p._n--}
        p=add();const c2=p.querySelector('.c');
        carry.forEach((n,i)=>{if(i===0)n.style.marginTop='0pt';c2.appendChild(n);p._n++});
        if(!carry.length)e.style.marginTop='0pt';
        c2.appendChild(e);p._n++;
      }
    });
    if(!mine.length)add();
    SHEETS.push({sh,papers:mine});
  });
  papers.forEach((pp,i)=>{pp._page=i+1;pp.dataset.p=i+1;pp.querySelector('.pn').textContent=i?String(i+1):''});
  // Index
  const rows=[];
  marks.forEach(m=>{const pp=m.p||m.el.closest('.paper');rows.push({l:m.ix.l,v:m.ix.v,np:m.ix.np,page:pp._page})});
  const lay=indexPaper.querySelector('.lay');
  const T={t:'fz',y:70,h:40,segs:[{x:61,t:'Index',f:'tang',s:28}]};lay.appendChild(fzEl(T,T.y));
  let y=104;const step=12.9;
  rows.forEach(r=>{
    const segs=[{x:r.v?132.4:96.4,t:r.l,f:'reg',s:9}];
    if(!r.np)segs.push({x:460,t:String(r.page),f:'reg',s:9,al:'r'});
    const o={t:'fz',y:y,h:11,segs};const ie=fzEl(o,y);if(!r.np)ie.dataset.page=r.page;lay.appendChild(ie);y+=step;
  });
  ((DATA.sheets.find(x=>x.index)||{}).vat||[]).slice(0,2).map((t,i)=>[t,649+i*14]).forEach(a=>{
    const o={t:'fz',y:a[1],h:11,segs:[{x:PW/2,t:a[0],f:'reg',s:9,al:'c'}]};lay.appendChild(fzEl(o,a[1]));
  });
  // geometry snapshot (zoom is 1 here)
  LAYOUT=papers.map(pp=>{
    const els=[];
    [...pp.querySelector('.c').children].forEach(e=>els.push({op:e._op,top:e.offsetTop*0.75+CT,h:e.offsetHeight*0.75}));
    [...pp.querySelector('.lay').children].forEach(e=>{
      const o=e._op;
      if(o.t==='img')els.push({op:o,top:o.y,h:o.h,abs:1});
      else els.push({op:o,top:parseFloat(e.style.top),h:o.h,abs:1});
    });
    els.sort((a,b)=>a.top-b.top);
    return {num:pp._page,sheet:pp.dataset.sheet,els};
  });
  document.body.classList.remove('measure');host.style.display='';
  SHEETS.forEach(s=>{s.from=s.papers[0]._page;s.to=s.papers[s.papers.length-1]._page});
}
function nav(){
  let h='';
  SHEETS.forEach((s,i)=>{h+='<a data-go="'+s.sh.id+'"><span class="n">'+(i+1)+'</span><span class="t">'+esc(s.sh.title)+'</span><span class="m">'+(s.to>s.from?s.from+'–'+s.to:s.from)+'</span></a>'});
  h+='<hr><a data-go="oos"><span class="n">–</span><span class="t">Out of stock</span><span class="badge">'+oosCount()+'</span></a>';
  $('nav').innerHTML=h;
  $('jump').innerHTML='<option value="">Jump to…</option>'+SHEETS.map(s=>'<option value="'+s.sh.id+'">'+esc(s.sh.title)+' ('+s.from+(s.to>s.from?'–'+s.to:'')+')</option>').join('');
  $('oosN').textContent=oosCount();
}
function oosCount(){return DATA?DATA.parked.length+hiddenWines().length:0}
function hiddenWines(){const r=[];DATA.sheets.forEach(sh=>sh.items.forEach(x=>{if(x.t==='wine'&&hidden.has(x.id))r.push({x,sh})}));return r}
function pathOf(sh,id){
  let c='',a='',b='';
  for(const x of sh.items){
    if(x.t==='title'){c=x.text;a='';b=''}
    else if(x.t==='h1'){a=x.text;b=''}
    else if(x.t==='h2'||x.t==='h3'){b=x.text}
    else if(x.id===id)return [sh.title,c,a,b].filter(Boolean).filter((v,i,arr)=>arr.indexOf(v)===i).join(' › ');
  }
  return sh.title;
}
/* ───────── Front pages: generators (letter, Matching Wines, cover) ───────── */
const mkfz=(y,h,segs)=>({t:'fz',y:Math.round(y*10)/10,h,segs,foot:0});
function wrapPt(text,maxPt){
  const c=wrapPt.c||(wrapPt.c=document.createElement('canvas').getContext('2d'));
  c.font='12px Carlito, Calibri, sans-serif';
  const max=maxPt*4/3,out=[];
  String(text).split('\n').forEach(par=>{
    const words=par.split(/\s+/).filter(Boolean);let cur='';
    words.forEach(w=>{const t=cur?cur+' '+w:w;if(cur&&c.measureText(t).width>max){out.push(cur);cur=w}else cur=t});
    if(cur||!words.length)out.push(cur);
  });
  return out.filter((l,i,a)=>l!==''||a.length===1);
}
function deriveLetter(items){
  const L=items.filter(i=>i.t==='fz').sort((a,b)=>a.y-b.y);
  const f={l1:L[0].segs[0].t,l2:(L[1]||L[0]).segs[0].t,text:'',sign:''};
  const paras=[],sign=[];let last=-99;
  L.slice(2).forEach(i=>{
    const g=i.segs[0];
    if(g.s>=10)sign.push(g.t);
    else{if(!paras.length||i.y-last>18)paras.push([g.t]);else paras[paras.length-1].push(g.t);last=i.y}
  });
  f.text=paras.map(p=>p.join(' ')).join('\n\n');f.sign=sign.join('\n');
  return f;
}
function genLetter(f){
  const items=[mkfz(76,22,[{x:96.4,t:f.l1||'',f:'reg',s:18}]),mkfz(90.6,40,[{x:96.4,t:f.l2||'',f:'tang',s:28}])];
  let y=164.4;
  String(f.text||'').split(/\n\s*\n/).map(p=>p.replace(/\s*\n\s*/g,' ').trim()).filter(Boolean).forEach(p=>{
    wrapPt(p,414).forEach(l=>{items.push(mkfz(y,11,[{x:61,t:l,f:'reg',s:9}]));y+=15});
    y+=15;
  });
  y+=27;
  String(f.sign||'').split('\n').map(s=>s.trim()).filter(Boolean).forEach((l,i)=>items.push(mkfz(y+i*15,12,[{x:PW/2,t:l,f:'reg',s:10,al:'c'}])));
  items.lastY=y;
  return items;
}
function deriveMatching(items){
  const L=items.filter(i=>i.t==='fz'&&!i.foot).sort((a,b)=>a.y-b.y);
  const f={title:L[0].segs[0].t,intro:'',sections:[]};
  let cur=null,prevY=0;const intro=[];
  L.slice(1).forEach(i=>{
    const s0=i.segs[0];
    if(s0.f==='abold'){const pr=i.segs.slice(1).find(g=>g.f==='abold');cur={head:s0.t,price:pr?pr.t:'',gap:Math.round((i.y-prevY)*10)/10,lines:[]};f.sections.push(cur);prevY=i.y;return}
    prevY=i.y;
    if(!cur){intro.push(s0.t);return}
    const ln={text:s0.t,note:'',right:''};
    i.segs.slice(1).forEach(g=>{
      if(g.f==='abold')ln.right=g.t;
      else if(/^(\d{4}|NV|MV)$/.test(g.t))ln.right=g.t;
      else if(g.x<390)ln.text+=' '+g.t;
      else ln.note=g.t;
    });
    cur.lines.push(ln);
  });
  f.intro=intro.join(' ');
  return f;
}
function genMatching(f){
  const items=[mkfz(72.4,40,[{x:61,t:f.title||'Matching Wines',f:'tang',s:28}])];
  items[0].ix={l:f.title||'Matching Wines',v:0};
  let y=121.7;
  wrapPt(f.intro||'',414).forEach(l=>{items.push(mkfz(y,11,[{x:61,t:l,f:'reg',s:9}]));y+=15});
  let top=y-15;
  (f.sections||[]).forEach(sc=>{
    let yy;
    if(sc.head){
      yy=top+(sc.gap||40);
      const segs=[{x:61,t:sc.head,f:'abold',s:12}];
      if(sc.price)segs.push({x:412.8,t:sc.price,f:'abold',s:12});
      items.push(mkfz(yy,15,segs));top=yy;yy=top+23.6;
    }else yy=top+30;
    (sc.lines||[]).forEach(ln=>{
      const segs=[{x:61,t:ln.text||'',f:'reg',s:9}];
      const isP=/^£/.test(ln.right||'');
      if(ln.note)segs.push({x:401,t:ln.note,f:'reg',s:9});
      if(ln.right)segs.push(isP?{x:412.8,t:ln.right,f:'abold',s:12}:{x:453,t:ln.right,f:'reg',s:9});
      items.push(mkfz(yy,isP?15:11,segs));top=yy;yy+=15;
    });
  });
  items.lastY=top;
  return items;
}
function ensureForms(){
  if(!DATA)return;
  DATA.sheets.forEach(sh=>{
    if(sh.id==='letter'&&!sh.form)sh.form=deriveLetter(sh.items);
    if(sh.id==='matching'&&!sh.form)sh.form=deriveMatching(sh.items);
    if(sh.id==='cover'&&!sh.form){const ft=sh.items.find(i=>i.t==='fz'&&i.foot);sh.form={address:ft?ft.segs[0].t:''}}
    if(sh.index&&!sh.vat)sh.vat=['VAT at 20% is included on all wines.','Bottle sizes are 75cl, halves 37.5cl and magnums 150cl'];
  });
}

/* ───────── Layout switch (wide screen = list + page side by side) ───────── */
function setWide(){
  const w=innerWidth>=1300&&!GUEST;
  document.body.classList.toggle('wide',w);
  if(w&&view==='page')view='list';
}
function setView(v){
  view=v;
  document.body.classList.remove('v-list','v-page','v-oos');document.body.classList.add('v-'+v);
  document.querySelectorAll('#tabs [data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===v));
  $('listBody').style.display=v==='oos'?'none':'';$('lsearch').style.display=v==='oos'?'none':'';
  $('oosView').style.display=v==='oos'?'block':'none';
  if(v==='oos')oos();
  fit();
}
$('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b){setView(b.dataset.tab);if(b.dataset.tab!=='page')$('listPane').scrollTop=0}});
$('lq').addEventListener('input',e=>{lq=e.target.value;renderList()});
$('jump').addEventListener('change',e=>{const v=e.target.value;e.target.value='';if(v)goSheet(v)});
function goSheet(id){
  if(view==='oos')setView('list');
  const ls=$('ls-'+id);
  if(ls&&view!=='page')ls.scrollIntoView({block:'start',behavior:'smooth'});
  const pp=document.querySelector('.paper[data-sheet="'+id+'"]');
  if(pp&&(document.body.classList.contains('wide')||view==='page'))pp.scrollIntoView({block:'start',behavior:'smooth'});
  if(!ls&&pp&&view!=='page'&&!document.body.classList.contains('wide'))setView('page'),pp.scrollIntoView({block:'start'});
}

/* ───────── The list (edit by tapping, hide with the switch) ───────── */
let lq='',collapsed=new Set(),pageTimer=null;
const lvlC=x=>Math.max(0,Math.ceil(lvl(x)));
function wineRowHtml(x,si,ii,pathTxt){
  const meta=[x.vintage,x.note].filter(Boolean).join(' · ');
  return '<div class="lw" data-si="'+si+'" data-ii="'+ii+'"><div class="lt"><div class="lnm">'+rich(x.name)+(x.star?' <i>'+esc(x.star)+'</i>':'')+'</div><div class="lmt">'+esc(meta)+(pathTxt?'<span class="lpath">'+(meta?' · ':'')+esc(pathTxt)+'</span>':'')+'</div></div><div class="lpr">'+esc(x.price||'')+'</div><label class="swl"><input type="checkbox" class="swi" checked><i></i></label></div>';
}
function renderList(){
  if(!DATA)return;
  const q2=lq.trim().toLowerCase();let h='';
  if(!q2){
    h+='<div class="cap2">Front pages</div>';
    [['cover','Cover','address'],['letter','Welcome letter','text and signatures'],['index','Index','automatic · VAT lines'],['matching','Matching Wines','lines and prices']].forEach(a=>{
      if(DATA.sheets.some(s=>s.id===a[0]))h+='<div class="fp" data-fp="'+a[0]+'"><span>'+a[1]+'</span><small>'+a[2]+'</small></div>';
    });
  }
  DATA.sheets.forEach((sh,si)=>{
    if(sh.frozen||sh.index)return;
    let body='',head=-1,hadWine=false,count=0;
    const addRow=()=>'<div class="ladd" data-si="'+si+'" data-hi="'+head+'">＋ Add wine</div>';
    sh.items.forEach((x,ii)=>{
      if(x.t==='wine'){
        if(hidden.has(x.id))return;
        count++;
        if(q2){const pth=pathOf(sh,x.id);if(!(x.name+' '+pth+' '+(x.vintage||'')+' '+(x.price||'')).toLowerCase().includes(q2))return;body+=wineRowHtml(x,si,ii,pth);return}
        body+=wineRowHtml(x,si,ii);hadWine=true;
      }else if(x.t in LV&&!q2){
        if(hadWine&&head>=0)body+=addRow();
        hadWine=false;head=ii;
        body+='<div class="lh l'+lvlC(x)+'" data-si="'+si+'" data-ii="'+ii+'"><span>'+esc(x.text)+'</span><span class="dots">⋯</span></div>';
      }
    });
    if(!q2&&hadWine&&head>=0)body+=addRow();
    if(q2&&!body)return;
    const col=!q2&&collapsed.has(sh.id);
    const sx=SHEETS.find(z=>z.sh.id===sh.id),pg=sx?(sx.to>sx.from?'pp. '+sx.from+'–'+sx.to:'p. '+sx.from):'';
    h+='<section id="ls-'+sh.id+'"><div class="lsh" data-sh="'+sh.id+'"><span>'+esc(sh.title)+' · '+pg+'</span><small>'+count+' wines '+(col?'▸':'▾')+'</small></div>'+(col?'':body)+'</section>';
  });
  $('listBody').innerHTML=h||'<div class="o-empty">No wine matches.</div>';
}
function keepScroll(fn){const a=window.scrollY,b=$('listPane').scrollTop;fn();window.scrollTo(0,a);$('listPane').scrollTop=b}
$('listBody').addEventListener('click',e=>{
  const fp=e.target.closest('[data-fp]');if(fp){openFront(fp.dataset.fp);return}
  const sh=e.target.closest('[data-sh]');if(sh){const id=sh.dataset.sh;collapsed.has(id)?collapsed.delete(id):collapsed.add(id);keepScroll(renderList);return}
  if(e.target.closest('.swl'))return;
  const ad=e.target.closest('.ladd');if(ad){addWineTo(+ad.dataset.si,+ad.dataset.hi);return}
  const hd=e.target.closest('.lh');if(hd){openHeadForm(DATA.sheets[+hd.dataset.si].items[+hd.dataset.ii]);return}
  const lw=e.target.closest('.lw');if(lw&&e.target.closest('.lt')){openWineForm(DATA.sheets[+lw.dataset.si].items[+lw.dataset.ii]);return}
});
$('listBody').addEventListener('change',e=>{const c=e.target.closest('.swi');if(c)toggleOff(c.closest('.lw'))});
function schedulePage(){clearTimeout(pageTimer);pageTimer=setTimeout(()=>{pageTimer=null;build();nav();fit();if(GUEST)showGuestPage(gp,true)},350)}
function flushPage(){if(pageTimer){clearTimeout(pageTimer);pageTimer=null;build();nav();fit()}}
function toggleOff(row){
  const op=DATA.sheets[+row.dataset.si].items[+row.dataset.ii];
  row.classList.add('leaving');
  snap();hidden.add(op.id);persist();
  setTimeout(()=>{row.remove();$('oosN').textContent=oosCount()},280);
  toast(op.name.slice(0,40)+' → Out of stock',true);schedulePage();
}

/* ───────── Out of stock tab ───────── */
function oos(){
  const v=$('oosView');
  const rows=hiddenWines().map(r=>({x:r.x,path:pathOf(r.sh,r.x.id)}));
  DATA.parked.forEach(w=>rows.push({x:w,path:'Was in: '+(w.tag||'—')+' · needs a place'}));
  const f=rows.filter(r=>!q||(r.x.name+' '+r.path).toLowerCase().includes(q));
  v.innerHTML='<div class="lsearch" style="padding:12px 0 4px"><input id="oq" placeholder="Search out of stock" value="'+esc(q)+'"></div>'
    +(f.length?f.map(r=>'<div class="lw" data-id="'+r.x.id+'"><div class="lt"><div class="lnm">'+rich(r.x.name)+'<button class="oosx" title="Delete for good" aria-label="Delete for good">×</button></div><div class="lmt">'+esc([r.x.vintage,r.x.note].filter(Boolean).join(' · '))+'<span class="lpath"> · '+esc(r.path)+'</span></div></div><div class="lpr">'+esc(r.x.price||'')+'</div><label class="swl"><input type="checkbox" class="swo"><i></i></label></div>').join('')
      :'<div class="o-empty">'+(rows.length?'No match.':'Nothing is out of stock.')+'</div>');
  const i=$('oq');
  i.oninput=()=>{q=i.value.toLowerCase();const s=i.selectionStart;oos();const n=$('oq');n.focus();n.setSelectionRange(s,s)};
}
$('oosView').addEventListener('click',async e=>{
  const x=e.target.closest('.oosx');if(!x)return;
  e.stopPropagation();
  const row=x.closest('.lw'),id=row.dataset.id;
  let w=DATA.parked.find(p=>p.id===id),L=null;
  if(!w)DATA.sheets.forEach((sh,si)=>{const ii=sh.items.findIndex(i=>i.t==='wine'&&i.id===id);if(ii>=0){L={sh,ii};w=sh.items[ii]}});
  if(!w)return;
  if(!await askConfirm('Delete this wine?',w.name+' '+(w.vintage||'')+' leaves the list for good. This cannot be brought back with the switch.','Delete'))return;
  snap();
  if(L){const nx=L.sh.items[L.ii+1];if(nx&&(nx.t==='wine'||nx.t==='para'))nx.mt=Math.max(nx.mt||0,w.mt||0);L.sh.items.splice(L.ii,1)}
  else DATA.parked=DATA.parked.filter(p=>p.id!==id);
  hidden.delete(id);persist(true);
  row.classList.add('leaving');setTimeout(()=>{row.remove();$('oosN').textContent=oosCount()},280);
  toast('Deleted',true);schedulePage();
});
$('oosView').addEventListener('change',e=>{
  const c=e.target.closest('.swo');if(!c)return;
  const row=c.closest('.lw'),id=row.dataset.id,pk=DATA.parked.find(p=>p.id===id);
  if(pk){c.checked=false;openPlace(pk);return}
  row.classList.add('leaving');snap();hidden.delete(id);persist();
  setTimeout(()=>{row.remove();$('oosN').textContent=oosCount()},280);
  toast('Back in stock — in its place',true);schedulePage();
});

function guestZoom(){return Math.min(2.4,(innerWidth-12)/PX,(innerHeight-112)/(PH*96/72))}
function fit(){
  const host=$('papers');
  if(GUEST){
    host.style.zoom=1;
    const z=guestZoom();
    document.querySelectorAll('.paper').forEach(p=>{p.style.zoom=(p.classList.contains('cur')||p.classList.contains('turn')||p.classList.contains('under'))?z:1});
    return;
  }
  document.querySelectorAll('.paper').forEach(p=>{p.style.zoom=''});
  const wide=document.body.classList.contains('wide');
  const w=$('pagePane').clientWidth||innerWidth;
  host.style.zoom=Math.min(1,(w-(wide?40:16))/PX);
}
function render(){
  if(!DATA)return;
  ensureForms();
  const ys=window.scrollY,lp=$('listPane').scrollTop;
  document.body.classList.toggle('guest',GUEST);
  build();nav();setWide();
  renderList();
  setView(view);
  if(GUEST)showGuestPage(gp,true);
  window.scrollTo(0,ys);$('listPane').scrollTop=lp;
  updPub();
}
window.addEventListener('resize',()=>{if(DATA){setWide();fit()}});
let tt;
function toast(msg,undo){
  $('toastTx').textContent=msg;$('toast').classList.add('on');
  $('toastUndo').style.display=undo?'':'none';
  clearTimeout(tt);tt=setTimeout(()=>$('toast').classList.remove('on'),5000);
}
/* ── put a parked wine back: choose its section ── */
let plWine=null,plPick=null;
/* The sections, in one tidy order: Format › Country › Region › Appellation (worked out from the headings; the printed list is not touched) */
const COUNTRIES=new Set(['france','italy','germany','austria','spain','hungary','slovenia','slovakia','portugal','australia','new zealand','south africa','argentina','chile','japan','u.s.a','usa','canada','greece','england']);
const isCountry=t=>COUNTRIES.has(String(t).trim().toLowerCase().replace(/\.$/,''));
function nice(t){
  t=String(t).trim().replace(/\s+/g,' ');
  if(t!==t.toUpperCase()||!/[A-ZÀ-Ý]/.test(t))return t;
  if(/^U\.?S\.?A\.?$/.test(t))return 'U.S.A.';
  return t.toLowerCase().replace(/(^|[\s\-'’(])(\S)/g,(m,a,c)=>a+c.toUpperCase()).replace(/(.)\s(De|Du|Des|La|Le|Les|Di|Del|Della|Et|Of|And|Y|D')(?=\s)/g,(m,c,w)=>c+' '+w.toLowerCase()).replace(/\b(Nv|Mv|Ml|Cl)\b/g,m=>m.toUpperCase());
}
function sheetFmt(sh){
  const id=sh.id;
  if(/^(btg|petrusbtg)/.test(id))return'By the glass';
  if(id==='champagne')return'Champagne';if(id==='sparkling')return'Sparkling';
  if(id==='halves')return'Half bottles';if(id==='magnums')return'Magnums';
  if(/^w-/.test(id))return'White';if(id==='rose')return'Rosé';if(/^r-/.test(id))return'Red';
  if(id==='sweet')return'Sweet';if(id==='fortified')return'Fortified';
  return String(sh.title).split(' · ')[0];
}
/* Only the names shown in the pickers: the printed list keeps its own headings */
const TIDY={'Bourgogne':['Burgundy','Bourgogne'],'Burgundy Grand Cru':['Burgundy','Grand Cru'],'Cote de Nuits':['Burgundy','Côte de Nuits'],'Cote de Nuits Grand Cru':['Burgundy','Côte de Nuits Grand Cru'],'Côte de Beaune':['Burgundy','Côte de Beaune'],'Côte de Chalonnaise':['Burgundy','Côte Chalonnaise'],'Fruili-Venezia Giulia':['Friuli-Venezia Giulia'],'Languedoc-Rousillon':['Languedoc-Roussillon']};
function tidyParts(p){
  const i=(p[0]==='Sweet'||/^(White|Red)$/.test(p[0])||/^(Half bottles|Magnums) · (White|Red)$/.test(p[0]))?2:-1;
  if(i<0||p.length<=i)return p;
  if(p[0]==='Sweet'&&p[1]==='France'&&p[2]==='Bordeaux'&&p[3]==='Loire')return[p[0],p[1],'Loire'].concat(p.slice(4));
  const t=TIDY[p[i]];
  return(t&&(p[i-1]==='France'||t.length===1))?p.slice(0,i).concat(t,p.slice(i+1)):p;
}
function places(){
  const r=[];
  DATA.sheets.forEach((sh,si)=>{
    if(sh.frozen||sh.index)return;
    const base=sheetFmt(sh),colour=sh.id==='halves'||sh.id==='magnums',glass=/^(btg|btg2|champagne|sparkling)$/.test(sh.id);
    const tp=String(sh.title).split(' · ');
    let fmt=base,country=(sh.id==='champagne')?'France':((/^(w|r)-/.test(sh.id)&&tp.length>=2&&isCountry(tp[1]))?nice(tp[1]):''),chain=[],h1=null,h2=null;
    sh.items.forEach((x,ii)=>{
      if(!(x.t in LV)||x.t==='cat')return;
      const raw=x.text,tx=nice(raw);let emit=true;
      if(colour&&x.t==='title'){
        const c=(raw.match(/champagne|white|red|ros/i)||[''])[0].toLowerCase();
        fmt=base+(c?' · '+({champagne:'Champagne',white:'White',red:'Red',ros:'Rosé'}[c]):'');country='';chain=[];h1=h2=null;
      }else if(isCountry(raw)&&(x.t==='title'||colour||x.t==='h1'||x.t==='h3')){
        country=tx;chain=[];h1=h2=null;
      }else if(x.t==='title'){
        if(glass||x.text.toLowerCase()===fmt.toLowerCase()||/^(wines by the glass|sweet|fortified)$/i.test(raw)){chain=[];h1=h2=null}
        else{h2=null;chain=h1?[h1,tx]:[tx]}
        if(sh.id==='petrusbtg')chain=['Petrus'];
      }else if(colour){chain=[tx]}
      else if(x.t==='h1'){h1=tx;h2=null;chain=[tx]}
      else if(x.t==='h2'){h2=tx;chain=h1?[h1,tx]:[tx]}
      else{chain=[h1,h2,tx].filter(Boolean)}
      const parts=tidyParts([fmt].concat(country?[country]:[],chain)).filter((v,i,ar)=>i===0||String(v).toLowerCase()!==String(ar[i-1]).toLowerCase());
      if(parts.length===1){let direct=false;for(let j=ii+1;j<sh.items.length&&!(sh.items[j].t in LV);j++)if(sh.items[j].t==='wine'){direct=true;break}if(!direct)emit=false}
      if(emit)r.push({si,ii,sheet:sh.title,fmt,parts,depth:parts.length-1,lab:parts.join(' › '),nm:parts[parts.length-1],name:raw,lv:parts.length-1});
    });
  });
  return r;
}
function openPlace(w){
  plWine=w;plPick=null;$('plSub').textContent=w.name+' '+w.vintage+(w.tag?' · was in: '+w.tag:'');
  $('plQ').value='';drawPlaces();$('plGo').disabled=true;$('plSel').textContent='Pick a section.';$('plOv').classList.add('on');
}
function drawPlaces(){
  const qq=$('plQ').value.toLowerCase();let last='',h='';
  places().forEach((p,i)=>{
    if(qq&&!p.lab.toLowerCase().includes(qq))return;
    if(p.fmt!==last){h+='<div class="pl-sh">'+esc(p.fmt)+'</div>';last=p.fmt}
    h+='<div class="pl-row'+(plPick&&plPick.si===p.si&&plPick.ii===p.ii?' sel':'')+'" data-si="'+p.si+'" data-ii="'+p.ii+'" style="padding-left:'+(8+p.depth*14)+'px">'+esc(p.nm)+'</div>';
  });
  $('plList').innerHTML=h||'<div class="o-empty">No section matches.</div>';
}
$('plQ').oninput=drawPlaces;
$('plList').onclick=e=>{
  const r=e.target.closest('.pl-row');if(!r)return;
  plPick={si:+r.dataset.si,ii:+r.dataset.ii};drawPlaces();
  const p=places().find(p=>p.si===plPick.si&&p.ii===plPick.ii);$('plSel').textContent=p.lab;$('plGo').disabled=false;
};
$('plClose').onclick=()=>$('plOv').classList.remove('on');
$('plGo').onclick=()=>{
  if(!plPick||!plWine)return;
  const items=DATA.sheets[plPick.si].items,lv=lvl(items[plPick.ii]);
  let j=plPick.ii+1;while(j<items.length&&!(items[j].t in LV&&lvl(items[j])<=lv))j++;
  let k=j;while(k>plPick.ii+1&&items[k-1].t!=='wine')k--;
  snap();
  const w={t:'wine',id:plWine.id,name:plWine.name,vintage:plWine.vintage,price:plWine.price,mt:0};
  if(plWine.note)w.note=plWine.note;
  items.splice(k,0,w);
  DATA.parked=DATA.parked.filter(p=>p.id!==plWine.id);
  $('plOv').classList.remove('on');plWine=null;
  persist(true);render();toast('Back in stock — placed',false);
};
$('toastUndo').onclick=()=>{undo();$('toast').classList.remove('on')};
window.addEventListener('resize',fit);
$('bPrint').onclick=()=>{flushPage();window.petrusAllowPrint=true;window.print();setTimeout(()=>{window.petrusAllowPrint=false},1000)};
window.addEventListener('afterprint',()=>{window.petrusAllowPrint=false});

/* ───────── Fonts for PDF ───────── */
const FONT_URL='fonts/';
const FONTS={reg:'Carlito-Regular.ttf',bold:'Carlito-Bold.ttf',ital:'Carlito-Italic.ttf',tang:'Tangerine-Regular.ttf',quest:'Questrial-Regular.ttf'};
const fontBytes={};
async function loadFontBytes(){
  for(const k in FONTS){
    if(fontBytes[k])continue;
    const r=await fetch(FONT_URL+FONTS[k]);if(!r.ok)throw new Error('font '+k);
    fontBytes[k]=await r.arrayBuffer();
  }
}
function nameWords(x){
  const words=[];
  String(x.name).split(' ').forEach(w=>{
    const segs=[];let last=0,m;const re=/(\d)(er|ème|ère)(?=\b|$)/g;
    while((m=re.exec(w))){if(m.index>last)segs.push({t:w.slice(last,m.index),f:'reg',s:9});segs.push({t:m[1],f:'reg',s:9});segs.push({t:m[2],f:'reg',s:6,up:3});last=m.index+m[0].length}
    if(last<w.length)segs.push({t:w.slice(last),f:'reg',s:9});
    words.push(segs);
  });
  if(x.star)String(x.star).split(' ').forEach((w,i)=>words.push([{t:w,f:'ital',s:9,lead:i?0:3}]));
  return words;
}
function wrapName(x,wid){
  const words=nameWords(x),sp=wid('reg',9,' '),lines=[];let cur=[],w=0;
  words.forEach(seg=>{
    const ww=seg.reduce((a,s)=>a+wid(s.f,s.s,s.t),0)+(seg[0].lead||0);
    const add=cur.length?sp:0;
    if(cur.length&&w+add+ww>338+0.01){lines.push(cur);cur=[];w=0}
    cur.push(seg);w+=(cur.length>1?sp:0)+ww;
  });
  lines.push(cur);return lines;
}
const FZF={reg:'reg',bold:'bold',ital:'ital',tang:'tang',abold:'bold',quest:'quest'};
const segSp=g=>g.f==='abold'?(g.s>=11?.06:.04)*g.s:0;

/* ───────── PDF ───────── */
async function buildPdf(){
  flushPage();
  await loadFontBytes();
  const {PDFDocument,rgb}=PDFLib;
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
  const F={};for(const k in FONTS)F[k]=await pdf.embedFont(fontBytes[k],{subset:false,features:{liga:false,clig:false,dlig:false}});
  const wid=(f,s,t)=>F[f].widthOfTextAtSize(t,s);
  const met=(f,s)=>{const o=F[f].embedder.font,u=o.unitsPerEm;return{a:o.ascent/u*s,d:-o.descent/u*s}};
  const black=rgb(0,0,0);
  const imgCache={};
  for(const pg of LAYOUT){
    const page=pdf.addPage([PW,PH]);
    const base=(topPaper,lh,f,s)=>{const m=met(f,s);return PH-(topPaper+(lh-(m.a+m.d))/2+m.a)};
    const txt=(t,x,topPaper,lh,f,s,o={})=>{
      const y=base(topPaper,lh,f,s);
      if(o.sp){let cx=x;for(const ch of t){page.drawText(ch,{x:cx,y,size:s,font:F[f],color:black});cx+=wid(f,s,ch)+o.sp}}
      else page.drawText(t,{x,y,size:s,font:F[f],color:black});
    };
    for(const it of pg.els){
      const o=it.op,top=it.top;
      if(o.t==='cat')txt(o.text.toUpperCase(),CL,top,36,'quest',26);
      else if(o.t==='title')txt(o.text,CL,top,titleLh(o),'tang',o.sz);
      else if(o.t==='h1')txt(o.text,CL,top,17,'bold',o.sz||12,{sp:.06*(o.sz||12)});
      else if(o.t==='h2')txt(o.text,CL,top,15,'bold',9,{sp:.36});
      else if(o.t==='h3')txt(o.text,CL,top,15,'bold',9);
      else if(o.t==='para')o.lines.forEach((l,i)=>pdfRich(txt,wid,l,CL,top+15*i));
      else if(o.t==='quote'){txt(o.title,CL,top,15,'bold',9);o.lines.forEach((l,i)=>txt(l,CL,top+15*(i+1),15,'reg',9))}
      else if(o.t==='wine'){
        const lines=wrapName(o,wid);
        lines.forEach((ln,i)=>{
          let cx=CL;
          ln.forEach((seg,wi)=>{
            if(wi)cx+=wid('reg',9,' ');
            seg.forEach(s=>{
              if(s.lead)cx+=s.lead;
              if(s.up){const m=met(s.f,s.s);const y=PH-(top+i*15+(15-(m.a+m.d))/2+m.a-s.up);page.drawText(s.t,{x:cx,y,size:s.s,font:F[s.f],color:black})}
              else txt(s.t,cx,top+i*15,15,s.f,s.s);
              cx+=wid(s.f,s.s,s.t);
            });
          });
        });
        if(o.note)txt(o.note,CL+CW-84-wid('ital',9,o.note),top,15,'ital',9);
        if(o.vintage)txt(o.vintage,CL+340,top,15,'reg',9);
        if(o.price)txt(o.price,CL+CW-wid('reg',9,o.price),top,15,'reg',9);
      }
      else if(o.t==='fz'){
        o.segs.forEach(g=>{
          const f=FZF[g.f],w=wid(f,g.s,g.t)+segSp(g)*g.t.length;
          const x=g.al==='r'?g.x-w:(g.al==='c'?g.x-w/2:g.x);
          txt(g.t,x,top,o.h,f,g.s,{sp:segSp(g)});
        });
      }
      else if(o.t==='img'){
        const im=IMGS[o.id];if(!im)continue;
        if(!imgCache[o.id]){const b=Uint8Array.from(atob(im.b64),c=>c.charCodeAt(0));imgCache[o.id]=await pdf.embedPng(b)}
        page.drawImage(imgCache[o.id],{x:o.x,y:PH-o.y-o.h,width:o.w,height:o.h});
      }
    }
    if(pg.num>1){const n=String(pg.num),m=met('reg',9);
      page.drawText(n,{x:PW/2-wid('reg',9,n)/2,y:PH-720.3+m.d-0.2,size:9,font:F.reg,color:black})}
  }
  pdf.setTitle('Wine List - PET');pdf.setAuthor('Fiorella Atencio');
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
/* paragraph line with the small ordinal suffix (1er, 5ème) */
function pdfRich(txt,wid,line,x,top){txt(line.replace(/(\d)(er|ème|ère)\b/g,'$1$2'),x,top,15,'reg',9)}

/* ───────── Word (.docx) ───────── */
const X=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const tw=pt=>Math.round(pt*20);
const FN={reg:{n:'Calibri'},bold:{n:'Calibri',b:1},ital:{n:'Calibri',i:1},tang:{n:'Tangerine'},abold:{n:'Abadi',b:1},quest:{n:'Abadi'}};
async function buildDocx(){
  flushPage();
  await loadFontBytes();
  const {PDFDocument}=PDFLib;
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
  const F={};for(const k of['reg','bold','ital'])F[k]=await pdf.embedFont(fontBytes[k],{subset:false});
  const wid=(f,s,t)=>F[f].widthOfTextAtSize(t,s);
  const run=(t,o={})=>{
    const fn=o.font||'Calibri',sz=Math.round((o.size||9)*2);
    return '<w:r><w:rPr><w:rFonts w:ascii="'+fn+'" w:hAnsi="'+fn+'" w:cs="'+fn+'"/>'+(o.b?'<w:b/>':'')+(o.i?'<w:i/>':'')
      +(o.sp?'<w:spacing w:val="'+o.sp+'"/>':'')+(o.up?'<w:position w:val="'+o.up+'"/>':'')
      +'<w:sz w:val="'+sz+'"/><w:szCs w:val="'+sz+'"/></w:rPr><w:t xml:space="preserve">'+X(t)+'</w:t></w:r>';
  };
  const tab='<w:r><w:tab/></w:r>', br='<w:r><w:br/></w:r>';
  let cur=CT;
  const para=(inner,o)=>{
    const before=Math.max(0,o.top-cur);cur+=before+o.line;
    return '<w:p><w:pPr>'+(o.pb?'<w:pageBreakBefore/>':'')+(o.tabs||'')+'<w:spacing w:before="'+tw(before)+'" w:after="0" w:line="'+tw(o.line)+'" w:lineRule="exact"/>'
      +(o.ind!=null?'<w:ind w:left="'+tw(o.ind)+'"/>':'')+(o.jc?'<w:jc w:val="center"/>':'')+'</w:pPr>'+inner+'</w:p>';
  };
  const rich2=(l,o)=>l.split(/(\d(?:er|ème|ère)\b)/).map(p=>{const m=p.match(/^(\d)(er|ème|ère)$/);return m?run(m[1],o)+run(m[2],{...o,size:6,up:6}):(p?run(p,o):'')}).join('');
  const media=[];let rid=10,dpr=1,body='',firstFoot='';
  const anchor=(o)=>{
    const g=IMGS[o.id];if(!g)return '';
    const name='image'+(media.length+1)+'.png',id='rId'+(rid++);
    media.push({name,id,b64:g.b64});
    const cx=Math.round(o.w*12700),cy=Math.round(o.h*12700),px=Math.round(o.x*12700),py=Math.round(o.y*12700);
    return '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="'+(dpr++)+'" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>'
      +'<wp:positionH relativeFrom="page"><wp:posOffset>'+px+'</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>'+py+'</wp:posOffset></wp:positionV>'
      +'<wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="'+dpr+'" name="Picture '+dpr+'"/><wp:cNvGraphicFramePr/>'
      +'<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="'+name+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
  };
  LAYOUT.forEach((pg,pi)=>{
    cur=CT;let pb=pi>0;
    pg.els.forEach(it=>{
      const o=it.op,top=it.top,A={top,pb};
      const out=(inner,extra)=>{body+=para(inner,{...A,...extra});A.pb=false;pb=false};
      if(o.t==='cat')out(run(o.text.toUpperCase(),{font:'Abadi',size:26}),{line:36});
      else if(o.t==='title')out(run(o.text,{font:'Tangerine',size:o.sz}),{line:titleLh(o)});
      else if(o.t==='h1')out(run(o.text,{font:'Abadi',size:o.sz||12,b:1,sp:Math.round(.06*(o.sz||12)*20)}),{line:17});
      else if(o.t==='h2')out(run(o.text,{font:'Abadi',size:9,b:1,sp:7}),{line:15});
      else if(o.t==='h3')out(run(o.text,{size:9,b:1}),{line:15});
      else if(o.t==='para')o.lines.forEach((l,i)=>out(rich2(l,{}),{line:15,top:top+15*i}));
      else if(o.t==='quote'){out(run(o.title,{b:1}),{line:15});o.lines.forEach((l,i)=>out(run(l),{line:15,top:top+15*(i+1)}))}
      else if(o.t==='wine'){
        const lines=wrapName(o,wid);
        const lineXml=ln=>ln.map((seg,wi)=>(wi?run(' '):'')+seg.map(s=>(s.lead?run(' '):'')+run(s.t,{size:s.s,i:s.f==='ital',up:s.up?s.up*2:0})).join('')).join('');
        let inner=lineXml(lines[0]);
        const tabs=o.note?'<w:tabs><w:tab w:val="right" w:pos="'+tw(CW-84)+'"/><w:tab w:val="left" w:pos="'+tw(340)+'"/><w:tab w:val="right" w:pos="'+tw(CW)+'"/></w:tabs>':'<w:tabs><w:tab w:val="left" w:pos="'+tw(340)+'"/><w:tab w:val="right" w:pos="'+tw(CW)+'"/></w:tabs>';
        if(o.note)inner+=tab+run(o.note,{i:1});
        inner+=tab+run(o.vintage||'')+tab+run(o.price||'');
        for(let i=1;i<lines.length;i++)inner+=br+lineXml(lines[i]);
        out(inner,{line:15*lines.length,tabs});
      }
      else if(o.t==='fz'){
        if(o.foot){firstFoot=o.segs.map(g=>run(g.t,{size:g.s})).join('');return}
        const segs=o.segs;let inner='',tabs='<w:tabs>';
        segs.forEach((g,i)=>{
          const f=FN[g.f],ro={font:f.n,size:g.s,b:f.b,i:f.i,sp:g.f==='abold'?Math.round(segSp(g)*20):0};
          if(i>0){inner+=tab;tabs+='<w:tab w:val="'+(g.al==='r'?'right':'left')+'" w:pos="'+tw(g.x-CL)+'"/>'}
          inner+=run(g.t,ro);
        });
        tabs+='</w:tabs>';
        const s0=segs[0];
        if(s0.al==='c'){out(run(s0.t,{size:s0.s}),{line:o.h,tabs:'',ind:0,jc:1})}
        else out(inner,{line:Math.max(o.h,11),tabs,ind:Math.max(0,s0.x-CL)});
      }
      else if(o.t==='img'){
        const a=anchor(o);
        out(a,{line:1});
      }
    });
    if(!pg.els.length)body+='<w:p><w:pPr>'+(pb?'<w:pageBreakBefore/>':'')+'</w:pPr></w:p>';
  });
  const W=11057,H=15026;
  const sect='<w:sectPr><w:footerReference w:type="default" r:id="rId1"/><w:footerReference w:type="first" r:id="rId3"/><w:pgSz w:w="'+W+'" w:h="'+H+'"/><w:pgMar w:top="'+tw(CT)+'" w:right="'+tw(PW-CL-CW)+'" w:bottom="'+tw(PH-CT-620)+'" w:left="'+tw(CL)+'" w:header="0" w:footer="'+tw(31)+'" w:gutter="0"/><w:titlePg/></w:sectPr>';
  const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document '+NS+'><w:body>'+body+sect+'</w:body></w:document>';
  const R='<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="18"/></w:rPr>';
  const footer='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr '+NS+'><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r>'+R+'<w:fldChar w:fldCharType="begin"/></w:r><w:r>'+R+'<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r>'+R+'<w:fldChar w:fldCharType="separate"/></w:r><w:r>'+R+'<w:t>2</w:t></w:r><w:r>'+R+'<w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>';
  const footer1='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr '+NS+'><w:p><w:pPr><w:jc w:val="center"/></w:pPr>'+firstFoot+'</w:p></w:ftr>';
  const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
  const rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
  const drels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    +media.map(m=>'<Relationship Id="'+m.id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/'+m.name+'"/>').join('')+'</Relationships>';
  const core='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Wine List - PET</dc:title><dc:creator>Fiorella Atencio</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">'+new Date().toISOString().replace(/\.\d+Z$/,'Z')+'</dcterms:created></cp:coreProperties>';
  const z=new JSZip();
  z.file('[Content_Types].xml',ct);z.file('_rels/.rels',rels);z.file('word/document.xml',doc);z.file('word/styles.xml',styles);
  z.file('word/footer1.xml',footer);z.file('word/footer2.xml',footer1);z.file('word/_rels/document.xml.rels',drels);z.file('docProps/core.xml',core);
  media.forEach(m=>z.file('word/media/'+m.name,m.b64,{base64:true}));
  return await z.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}

/* ───────── Export dialog + folders ───────── */
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('petrus-wine-list',1);r.onupgradeneeded=()=>r.result.createObjectStore('h');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function idbGet(k){try{const d=await idb();return await new Promise(r=>{const q=d.transaction('h').objectStore('h').get(k);q.onsuccess=()=>r(q.result);q.onerror=()=>r(null)})}catch(e){return null}}
async function idbSet(k,v){try{const d=await idb();await new Promise(r=>{const t=d.transaction('h','readwrite');t.objectStore('h').put(v,k);t.oncomplete=r;t.onerror=r})}catch(e){}}
const HANDLES={sp:null,ic:null};
const canPick=typeof window.showDirectoryPicker==='function';
function showFolders(){
  const t=k=>HANDLES[k]?'Folder: <b>'+esc(HANDLES[k].name)+'</b>':(canPick?'No folder chosen yet.':'This browser cannot save to a folder: the files will be downloaded.');
  $('foldSp').innerHTML=t('sp');$('foldIc').innerHTML=t('ic');
}
async function openExport(){
  $('exName').textContent=FILE_BASE;$('exRes').innerHTML='';
  HANDLES.sp=await idbGet('sp');HANDLES.ic=await idbGet('ic');
  showFolders();$('exOv').classList.add('on');
}
function closeExport(){$('exOv').classList.remove('on')}
$('bExport').onclick=openExport;$('exClose').onclick=closeExport;
$('exOv').addEventListener('mousedown',e=>{if(e.target===$('exOv'))closeExport()});
$('plOv').addEventListener('mousedown',e=>{if(e.target===$('plOv'))$('plOv').classList.remove('on')});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){
  if($('plOv').classList.contains('on')){e.preventDefault();$('plOv').classList.remove('on')}
  else if($('exOv').classList.contains('on')){e.preventDefault();closeExport()}}});
document.querySelectorAll('[data-pick]').forEach(b=>b.onclick=async()=>{
  if(!canPick)return;
  const k=b.dataset.pick;
  try{const h=await showDirectoryPicker({id:'wl-'+k,mode:'readwrite'});HANDLES[k]=h;await idbSet(k,h);showFolders();$('exRes').innerHTML='<span class="ok">Folder saved: '+esc(h.name)+'</span>'}
  catch(e){if(e&&e.name!=='AbortError')$('exRes').innerHTML='<span class="bad">The browser did not accept that folder: '+esc(e.message||e)+'. Try its sub-folder, or tell Fiorella.</span>'}
});
async function ensurePerm(h){
  if(!h)return false;
  try{
    if((await h.queryPermission({mode:'readwrite'}))==='granted')return true;
    return (await h.requestPermission({mode:'readwrite'}))==='granted';
  }catch(e){return false}
}
async function writeTo(h,name,blob){
  const fh=await h.getFileHandle(name,{create:true});
  const w=await fh.createWritable();await w.write(blob);await w.close();
}
function download(name,blob){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);
}
$('exGo').onclick=async()=>{
  const wantWord=$('cWord').checked,wantSp=$('cPdfSp').checked,wantIc=$('cPdfIc').checked;
  const res=$('exRes');
  if(!wantWord&&!wantSp&&!wantIc){res.innerHTML='<span class="bad">Tick at least one file.</span>';return}
  if(canPick){const miss=[];if((wantWord||wantSp)&&!HANDLES.sp)miss.push('SharePoint');if(wantIc&&!HANDLES.ic)miss.push('iCloud');
    if(miss.length){res.innerHTML='<span class="bad">Choose the '+miss.join(' and ')+' folder first (button Choose folder). Nothing was saved.</span>';return}}
  $('exGo').disabled=true;res.textContent='Preparing…';
  const okSp=(wantWord||wantSp)&&HANDLES.sp?await ensurePerm(HANDLES.sp):false;
  const okIc=wantIc&&HANDLES.ic?await ensurePerm(HANDLES.ic):false;
  const lines=[];
  try{
    flushPage();
    const pdf=(wantSp||wantIc)?await buildPdf():null;
    const doc=wantWord?await buildDocx():null;
    const out=async(label,h,ok,name,blob)=>{
      try{
        if(h&&ok){await writeTo(h,name,blob);lines.push('<span class="ok">✓ '+label+': '+esc(name)+'</span>')}
        else if(h&&!ok){lines.push('<span class="bad">✗ '+label+': '+esc(name)+' — folder permission was not granted. Press Export again and choose Allow.</span>')}
        else{download(name,blob);lines.push('✓ '+label+': '+esc(name)+' downloaded (this browser cannot save to a folder)')}
      }catch(e){lines.push('<span class="bad">✗ '+label+': '+esc(name)+' — '+esc(e.message||e)+'</span>')}
    };
    if(wantWord)await out('Word → SharePoint',HANDLES.sp,okSp,FILE_BASE+'.docx',doc);
    if(wantSp)await out('PDF → SharePoint',HANDLES.sp,okSp,FILE_BASE+'.pdf',pdf);
    if(wantIc)await out('PDF → iCloud',HANDLES.ic,okIc,FILE_BASE+'.pdf',pdf);
  }catch(e){lines.push('<span class="bad">Export failed: '+esc(e.message||e)+'</span>')}
  res.innerHTML=lines.join('<br>');$('exGo').disabled=false;
};


/* confirm dialog (used by delete and publish) */
function askConfirm(title,text,okLabel){
  return new Promise(res=>{
    $('cfT').textContent=title;$('cfP').textContent=text;$('cfYes').textContent=okLabel||'OK';
    $('cfOv').classList.add('on');
    const end=v=>{$('cfOv').classList.remove('on');$('cfYes').onclick=$('cfNo').onclick=null;res(v)};
    $('cfYes').onclick=()=>end(true);$('cfNo').onclick=()=>end(false);
  });
}
/* ───────── Public catalogue: read the published copy, no login ───────── */
function cacheSave(r){try{localStorage.setItem(CACHE_KEY,JSON.stringify({data:r.data,rev:r.rev||0,imgs:IMGS}))}catch(e){}}
function cacheLoad(){try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'null')}catch(e){return null}}
async function bootPublic(){
  document.title='Petrus — Wine List';
  await waitFonts();
  let got=false;
  try{
    const s=await db.collection(RCOLL).doc(DOC).get();
    if(s.exists&&s.data().data){DATA=JSON.parse(s.data().data);hidden=new Set();LASTREV=s.data().rev||0;await loadImages();cacheSave(s.data());got=true}
  }catch(e){}
  if(!got){const c=cacheLoad();if(c&&c.data){DATA=JSON.parse(c.data);IMGS=c.imgs||{};LASTREV=c.rev||0;got=true}}
  if(!got){$('gate').style.display='flex';$('gate').innerHTML='<div>The catalogue is not available right now.<br>Please try again in a moment.</div>';$('app').style.display='none';return}
  GUEST=true;gp=1;
  start();
  try{
    db.collection(RCOLL).doc(DOC).onSnapshot(sn=>{
      if(!sn.exists||sn.metadata.hasPendingWrites)return;
      const r=sn.data();
      if(r.data&&r.rev&&r.rev!==LASTREV){DATA=JSON.parse(r.data);LASTREV=r.rev;loadImages().then(()=>{cacheSave(r);render()})}
    },()=>{});
  }catch(e){}
}

/* ───────── Publish: the editor sends a clean copy for guests ───────── */
let pubHash=null,pubAt=null,pubTimer=null,pubErr=false;
function publicJson(){
  const sheets=DATA.sheets.map(sh=>{const o=Object.assign({},sh);delete o.form;o.items=sh.items.filter(x=>!(x.t==='wine'&&hidden.has(x.id)));return o});
  return JSON.stringify({version:2,sheets,parked:[]});
}
function hashStr(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(36)+s.length}
async function loadPubMeta(){
  try{
    const m=await db.collection(PUBCOLL).doc(DOC).get();
    if(m.exists){pubHash=m.data().hash||null;pubAt=m.data().at&&m.data().at.toDate?m.data().at.toDate():null}
    pubErr=false;
  }catch(e){pubErr=true}
}
function fmtWhen(d){return d?d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):''}
function updPub(){
  if(PUBLIC||!DATA)return;
  clearTimeout(pubTimer);
  pubTimer=setTimeout(()=>{
    const n=$('pubNote'),b=$('bPublish');if(!n)return;
    if(pubErr){n.className='pubnote warn';n.textContent='Publishing is not available yet: the new Firebase rules still have to be pasted.';b.className='btn ghost';return}
    const same=pubHash&&hashStr(publicJson())===pubHash;
    if(same){n.className='pubnote';n.textContent='Published'+(pubAt?' · '+fmtWhen(pubAt):'')+' — the catalogue is up to date.';b.className='btn ghost'}
    else{n.className='pubnote warn';n.textContent=pubHash?'Changes not published yet. Guests still see the last published list.':'Not published yet. Nobody can see the catalogue until you publish.';b.className='btn'}
  },350);
}
async function publishCatalogue(){
  if(!cloud){toast('Saving is on this device only, so it cannot be published',false);return}
  if(!await askConfirm('Publish to the catalogue?','Guests will see the list exactly as it is now. Wines marked out of stock stay hidden.','Publish'))return;
  const b=$('bPublish'),t=b.textContent;b.disabled=true;b.textContent='Publishing…';
  try{
    const json=publicJson(),h=hashStr(json),pc=db.collection(PUBCOLL);
    const im=await pc.doc('img_logo').get();
    if(!im.exists){for(const k in IMGS)await pc.doc('img_'+k).set(IMGS[k])}
    await pc.doc(DOC).set({data:json,hash:h,rev:Date.now(),at:firebase.firestore.FieldValue.serverTimestamp(),by:userEmail});
    pubHash=h;pubAt=new Date();pubErr=false;
    toast('Published — the catalogue is up to date',false);
  }catch(e){pubErr=/permission/i.test(e.message||'');toast('Could not publish: '+(e.message||e),false)}
  finally{b.disabled=false;b.textContent=t;updPub()}
}
if(!PUBLIC){
  $('bPublish').onclick=publishCatalogue;
  $('bCopy').onclick=async e=>{e.preventDefault();const u=new URL('catalogue.html',location.href).href;try{await navigator.clipboard.writeText(u);toast('Link copied',false)}catch(x){prompt('Copy this link',u)}};
}

/* ───────── Editing: undo, forms and operations ───────── */
function snap(){undoStack.push(JSON.stringify({d:DATA,h:[...hidden]}));if(undoStack.length>40)undoStack.shift();updUndo()}
function updUndo(){$('bUndo').disabled=!undoStack.length}
function undo(){
  const t=undoStack.pop();if(!t)return;
  const o=JSON.parse(t);DATA=o.d;hidden=new Set(o.h);updUndo();persist(true);render();
}
function mutate(fn){snap();fn();persist(true);render()}
function locate(op){
  for(let si=0;si<DATA.sheets.length;si++){const ii=DATA.sheets[si].items.indexOf(op);if(ii>=0)return{si,ii,sh:DATA.sheets[si],items:DATA.sheets[si].items}}
  return null;
}
function blockEnd(items,ii){const lv=lvl(items[ii]);let j=ii+1;while(j<items.length&&!(items[j].t in LV&&lvl(items[j])<=lv))j++;return j}
const newId=()=>'n'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
function fmtPrice(v){
  v=String(v).trim().replace(/[£\s]/g,'');if(!v)return '';
  if(/^[\d,]*\.?\d+$/.test(v))return Number(v.replace(/,/g,'')).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
  return v;
}
function fmtVint(v){v=String(v).trim();if(/^nv$/i.test(v))return 'NV';if(/^mv$/i.test(v))return 'MV';if(/^\d+y$/i.test(v))return v.toLowerCase();return v}
const DEFMT={cat:30,title:46,h1:34,h2:29,h3:24};

/* generic form dialog */
function openForm(o){
  $('fmT').textContent=o.title;$('fmP').textContent=o.sub||'';
  $('fmB').innerHTML=o.body;$('fmF').innerHTML=o.foot;
  $('fmB').onclick=o.onClick||null;$('fmF').onclick=o.onClick||null;
  $('fmOv').classList.add('on');
  setTimeout(()=>{const f=$('fmB').querySelector('input:not([type=checkbox]),textarea');if(f&&!o.noFocus)f.focus()},60);
}
function closeForm(){$('fmOv').classList.remove('on')}
$('fmX').onclick=closeForm;
$('fmOv').addEventListener('mousedown',e=>{if(e.target===$('fmOv'))closeForm()});
$('fmB').addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();const s=$('fmF').querySelector('[data-fb="save"]');if(s)s.click()}
});
const fb=(a,label,cls,dis)=>'<button class="btn '+(cls||'ghost')+'" data-fb="'+a+'"'+(dis?' disabled':'')+'>'+label+'</button>';

/* ── wines ── */
function openWineForm(op,ins){
  const isNew=!!ins,L=isNew?null:locate(op);
  const prev=L&&L.items[L.ii-1],next=L&&L.items[L.ii+1];
  const body='<div class="f"><label>Name</label><input class="fi" id="wfN" value="'+esc(op.name||'')+'" autocomplete="off"></div>'
    +'<div class="f2"><div class="f"><label>Vintage</label><input class="fi" id="wfV" value="'+esc(op.vintage||'')+'" autocomplete="off"></div><div class="f"><label>Price</label><input class="fi" id="wfP" inputmode="decimal" value="'+esc(op.price||'')+'" autocomplete="off"></div></div>'
    +'<div class="f2"><div class="f"><label>Note · Magnum, 50cl…</label><input class="fi" id="wfT" value="'+esc(op.note||'')+'" autocomplete="off"></div><div class="f"><label>After the name, in italics</label><input class="fi" id="wfS" value="'+esc(op.star||'')+'" autocomplete="off"></div></div>';
  const foot=(isNew?'<div class="fl"></div>':'<div class="fl">'+fb('del','Delete','ghost dng')+fb('dup','Duplicate')+fb('up','↑','ghost',!(prev&&prev.t==='wine'))+fb('down','↓','ghost',!(next&&next.t==='wine'))+'</div>')
    +'<div class="fr">'+fb('cancel','Cancel')+fb('save','Save','')+'</div>';
  openForm({title:isNew?'New wine':'Edit wine',body,foot,onClick:e=>{
    const b=e.target.closest('[data-fb]');if(!b||b.disabled)return;const a=b.dataset.fb;
    if(a==='cancel'){closeForm();return}
    if(a==='save'){
      const nm=$('wfN').value.trim();if(!nm){$('wfN').focus();return}
      snap();
      op.name=nm;op.vintage=fmtVint($('wfV').value);op.price=fmtPrice($('wfP').value);
      const nt=$('wfT').value.trim();if(nt)op.note=nt;else delete op.note;
      const st=$('wfS').value.trim();if(st)op.star=st;else delete op.star;
      if(isNew)ins.items.splice(ins.k,0,op);
      persist(true);closeForm();render();return;
    }
    closeForm();
    if(a==='dup')dupRow(op);else if(a==='up')moveRow(op,-1);else if(a==='down')moveRow(op,1);else if(a==='del')delRow(op);
  }});
}
function moveRow(op,dir){
  const L=locate(op),o=L&&L.items[L.ii+dir];if(!o||o.t!=='wine')return;
  mutate(()=>{const a=L.items[L.ii];L.items[L.ii]=o;L.items[L.ii+dir]=a;const m=a.mt;a.mt=o.mt;o.mt=m});
}
function dupRow(op){const L=locate(op);if(!L)return;mutate(()=>{const c=JSON.parse(JSON.stringify(op));c.id=newId();c.mt=0;L.items.splice(L.ii+1,0,c)});toast('Duplicated — edit the new line',false)}
async function delRow(op){
  if(!await askConfirm('Delete this wine?',op.name+' '+(op.vintage||'')+' leaves the list for good. To keep it for later, use the switch (Out of stock).','Delete'))return;
  const L=locate(op);if(!L)return;
  mutate(()=>{const nx=L.items[L.ii+1];if(nx&&(nx.t==='wine'||nx.t==='para'))nx.mt=Math.max(nx.mt||0,op.mt||0);L.items.splice(L.ii,1);hidden.delete(op.id)});
}
const blankWine=()=>({t:'wine',id:newId(),name:'',vintage:'',price:'',mt:0});
function addWineTo(si,hi){
  const items=DATA.sheets[si].items;let k=blockEnd(items,hi);
  while(k>hi+1&&items[k-1].t!=='wine')k--;
  openWineForm(blankWine(),{items,k});
}
function addWineHere(op){const L=locate(op);if(L)addWineTo(L.si,L.ii)}


/* ── a new wine in any section (one "Where" picker, newest vintage first) ── */
let lastNewPlace=null;
const yearOf=v=>{const m=String(v||'').match(/(1[5-9]|20)\d\d/);return m?+m[0]:null};
const priceNum=v=>{const n=parseFloat(String(v||'').replace(/[£,\s]/g,''));return isNaN(n)?1e9:n};
const isNV=v=>/^(nv|mv)$/i.test(String(v||'').trim());
/* where a wine goes inside a section: NV/MV first (cheapest first), then newest to oldest, same year below the existing one */
function wineSlot(si,ii,w){
  const items=DATA.sheets[si].items,e=blockEnd(items,ii);
  let end=ii+1;while(end<e&&!(items[end].t in LV))end++;       // the wines directly under this heading
  const idx=[];for(let i=ii+1;i<end;i++)if(items[i].t==='wine')idx.push(i);
  if(!idx.length)return{items,k:end,below:null};
  const nm=String(w.name||'').trim().toLowerCase();
  let grp=nm?idx.filter(i=>String(items[i].name||'').trim().toLowerCase()===nm):[];
  const pool=grp.length?grp:idx;
  const y=yearOf(w.vintage),nv=isNV(w.vintage);
  let k=null;
  for(const i of pool){
    const x=items[i],xy=yearOf(x.vintage),xnv=isNV(x.vintage);
    let before;                                       // should the new wine sit before x?
    if(nv)before=!xnv||priceNum(x.price)>priceNum(w.price);
    else if(y!=null)before=!xnv&&(xy==null||xy<y);
    else before=false;
    if(before){k=i;break}
  }
  if(k==null){k=pool[pool.length-1]+1}
  return{items,k,below:k>ii+1&&items[k-1].t==='wine'?items[k-1]:null,at:items[k]&&items[k].t==='wine'?items[k]:null};
}
function placeInsert(slot,w){
  const{items,k,at}=slot;
  if(at&&(at.mt||0)>0){w.mt=at.mt;at.mt=0}else w.mt=0;
  items.splice(k,0,w);
}
function openNewWine(){
  const pl=places();let pick=null,mode='wine',prev=null;
  if(lastNewPlace)pick=pl.find(p=>p.si===lastNewPlace.si&&p.ii===lastNewPlace.ii&&p.lab===lastNewPlace.lab)||null;prev=pick;
  const body='<div class="f"><label>Where</label><input class="fi" id="nwQ" autocomplete="off" placeholder="Type a country, region or appellation…"><div id="nwL" class="nw-list"></div></div>'
    +'<div id="nwSecBox"></div>'
    +'<div id="nwWine">'
    +'<div class="f"><label>Name</label><input class="fi" id="nwN" autocomplete="off"></div>'
    +'<div class="f2"><div class="f"><label>Vintage</label><input class="fi" id="nwV" autocomplete="off" placeholder="2019, NV…"></div><div class="f"><label>Price</label><input class="fi" id="nwP" inputmode="decimal" autocomplete="off"></div></div>'
    +'<div class="nw-below" id="nwB"></div>'
    +'<div id="nwNoteBox"><a href="#" class="nw-lnk" id="nwNoteA">＋ Note</a></div></div>';
  const foot=()=>'<div class="fl"></div><div class="fr">'+fb('cancel','Cancel')+(mode==='wine'?fb('next','Add and next')+fb('save','Add wine',''):fb('mksec','Create section',''))+'</div>';
  const near=(lab)=>{const s=String(lab).toLowerCase();return pl.filter(p=>p.lab.toLowerCase().includes(s))};
  const draw=()=>{
    const q=$('nwQ').value.trim().toLowerCase();
    if(pick&&$('nwQ').value===pick.lab){$('nwL').innerHTML='';$('nwL').style.display='none';return}
    let r=pl.filter(p=>!q||p.lab.toLowerCase().includes(q));
    const tot=r.length;r=r.slice(0,40);
    let last='',h='';
    r.forEach(p=>{
      if(p.fmt!==last){h+='<div class="pl-sh">'+esc(p.fmt)+'</div>';last=p.fmt}
      h+='<div class="pl-row" data-i="'+pl.indexOf(p)+'" style="padding-left:'+(8+p.depth*14)+'px"><span>'+esc(p.nm)+'</span>'+(p.depth>1?'<small>'+esc(p.parts.slice(1,-1).join(' › '))+'</small>':'')+'</div>';
    });
    if(tot>r.length)h+='<div class="o-empty">Keep typing to narrow it down…</div>';
    if(q)h+='<div class="pl-row nw-new" data-new="1"><span>＋ Not in the list? Create “'+esc($('nwQ').value.trim())+'” as a new section</span></div>';
    $('nwL').innerHTML=h||'<div class="o-empty">Start typing.</div>';$('nwL').style.display='';
  };
  const below=()=>{
    const el=$('nwB');if(!el)return;
    if(!pick){el.textContent='Choose where the wine goes.';return}
    const w={name:$('nwN').value,vintage:fmtVint($('nwV').value),price:$('nwP').value};
    const s=wineSlot(pick.si,pick.ii,w);
    el.innerHTML=s.below?'Goes below <b>'+esc((s.below.name||'')+(s.below.vintage?' '+s.below.vintage:''))+'</b>':(s.at?'Goes first, above <b>'+esc((s.at.name||'')+(s.at.vintage?' '+s.at.vintage:''))+'</b>':'First wine in this section.');
  };
  const showMode=()=>{
    $('nwWine').style.display=mode==='wine'?'':'none';$('nwSecBox').style.display=mode==='sec'?'':'none';
    $('fmF').innerHTML=foot();
  };
  const sec=()=>{
    mode='sec';const nmv=$('nwQ').value.trim();
    let popt='',cf='';
    pl.forEach((p,i)=>{
      if(p.fmt!==cf){if(cf)popt+='</optgroup>';popt+='<optgroup label="'+esc(p.fmt)+'">';cf=p.fmt}
      popt+='<option value="'+i+'"'+(prev&&p===prev?' selected':'')+'>'+esc('\u00a0\u00a0'.repeat(Math.max(0,p.depth-1))+(p.depth?p.parts.slice(1).join(' › '):p.nm))+'</option>';
    });
    if(cf)popt+='</optgroup>';
    $('nwSecBox').innerHTML='<div class="f"><label>New section name</label><input class="fi" id="nsN" value="'+esc(nmv)+'" autocomplete="off"></div>'
      +'<div class="f"><label>Next to this section</label><select class="fi" id="nsPar">'+popt+'</select></div>'
      +'<div class="f"><label>Placed</label><select class="fi" id="nsW"><option value="in">Inside it (a sub-section)</option><option value="after">After it, same level (e.g. a new country)</option></select></div>'
      +'<label class="chk"><input type="checkbox" id="nsP"> Start on a new page</label>';
    $('nwL').style.display='none';showMode();setTimeout(()=>$('nsN').focus(),30);
  };  openForm({title:'New wine',sub:'Search the section, then fill in the wine.',body,noFocus:true,foot:foot(),onClick:e=>{
    const note=e.target.closest('#nwNoteA');
    if(note){e.preventDefault();$('nwNoteBox').innerHTML='<div class="f2"><div class="f"><label>Note · Magnum, 50cl…</label><input class="fi" id="nwT" autocomplete="off"></div><div class="f"><label>After the name, in italics</label><input class="fi" id="nwI" autocomplete="off"></div></div>';$('nwT').focus();return}
    const row=e.target.closest('#nwL .pl-row');
    if(row){
      if(row.dataset.new){sec();return}
      pick=prev=pl[+row.dataset.i];$('nwQ').value=pick.lab;draw();below();setTimeout(()=>$('nwN').focus(),30);return;
    }
    const b=e.target.closest('[data-fb]');if(!b||b.disabled)return;
    const a=b.dataset.fb;
    if(a==='cancel'){closeForm();return}
    if(a==='mksec'){
      const nm=$('nsN').value.trim();if(!nm){$('nsN').focus();return}
      pick=pl[+$('nsPar').value];
      const items=DATA.sheets[pick.si].items,op=items[pick.ii],rel=$('nsW').value,pb=$('nsP').checked;
      const kids={cat:'title',title:'h1',h1:'h2',h2:'h3',h3:'h3'};
      let t,at;
      if(rel==='in'){t=op.t==='title'&&op.sub?'h1':kids[op.t];at=blockEnd(items,pick.ii)}
      else{t=op.t==='cat'?'title':op.t;at=blockEnd(items,pick.ii)}
      const h={t,text:nm,mt:DEFMT[t]||24};
      if(t==='title')h.sz=op.sz||28;if(t==='h1')h.sz=op.sz||12;
      if(pb)h.pb=1;
      if(t==='title'||(t==='h1'&&/^(w|r)-/.test(DATA.sheets[pick.si].id)))h.ix={l:nm,v:t==='title'?1:0};
      snap();items.splice(at,0,h);persist(true);render();
      lastNewPlace=null;
      const pl2=places();pick=pl2.find(p=>p.si===pick.si&&p.name===nm)||null;
      mode='wine';$('nwQ').value=pick?pick.lab:'';showMode();draw();below();setTimeout(()=>$('nwN').focus(),30);
      toast('Section “'+nm+'” created',true);return;
    }
    if(a==='save'||a==='next'){
      const nm=$('nwN').value.trim();
      if(!pick){$('nwQ').focus();return}
      if(!nm){$('nwN').focus();return}
      const w={t:'wine',id:newId(),name:nm,vintage:fmtVint($('nwV').value),price:fmtPrice($('nwP').value),mt:0};
      const nt=$('nwT')&&$('nwT').value.trim();if(nt)w.note=nt;const st=$('nwI')&&$('nwI').value.trim();if(st)w.star=st;
      snap();placeInsert(wineSlot(pick.si,pick.ii,w),w);persist(true);render();
      lastNewPlace={si:pick.si,ii:pick.ii,lab:pick.lab};
      toast('Added to “'+pick.nm+'”',true);
      if(a==='save'){closeForm();return}
      $('nwN').value='';$('nwV').value='';$('nwP').value='';$('nwNoteBox').innerHTML='<a href="#" class="nw-lnk" id="nwNoteA">＋ Note</a>';
      below();$('nwN').focus();
    }
  }});
  $('nwQ').addEventListener('input',()=>{if(pick&&$('nwQ').value!==pick.lab)pick=null;draw();below()});
  $('nwQ').addEventListener('focus',()=>{if(pick){$('nwQ').select()}draw()});
  ['nwN','nwV','nwP'].forEach(id=>$(id).addEventListener('input',below));
  $('nwL').addEventListener('mousedown',e=>e.preventDefault());
  if(pick)$('nwQ').value=pick.lab;
  draw();below();
  setTimeout(()=>{(pick?$('nwN'):$('nwQ')).focus()},80);
}
$('bNewWine').onclick=openNewWine;

/* ── titles and regions ── */
function openHeadForm(op){
  const L=locate(op);if(!L)return;
  const it=L.items,lv=lvl(op),e=blockEnd(it,L.ii);
  let p=L.ii-1;while(p>=0&&!(it[p].t in LV&&lvl(it[p])<=lv))p--;
  const canUp=p>=0&&lvl(it[p])===lv&&it[p].t!=='cat';
  const canDown=e<it.length&&it[e].t in LV&&lvl(it[e])===lv;
  const fs=flowSheets(),pos=fs.findIndex(x=>x.i===L.si);
  const canIx=op.t==='title'||op.t==='cat';
  const nW=it.slice(L.ii,e).filter(x=>x.t==='wine').length;
  const body='<div class="f"><label>Title</label><input class="fi" id="hfT" value="'+esc(op.text)+'" autocomplete="off"></div>'
    +'<label class="chk"><input type="checkbox" id="hfP"'+(op.pb?' checked':'')+'> Start on a new page</label>'
    +(canIx?'<label class="chk"><input type="checkbox" id="hfI"'+(op.ix?' checked':'')+'> Show in the index</label>':'')
    +'<div class="grp2"><div class="gl">Move</div>'+fb('up','↑ Up','ghost',!canUp)+fb('down','↓ Down','ghost',!canDown)+fb('prev','← Previous sheet','ghost',pos<=0)+fb('next','Next sheet →','ghost',pos<0||pos>=fs.length-1)+'</div>'
    +'<div class="grp2"><div class="gl">Add</div>'+fb('addwine','＋ Wine here')+fb('addsec','＋ Section after this one')+'</div>';
  const foot='<div class="fl">'+fb('del','Delete section…','ghost dng')+'</div><div class="fr">'+fb('cancel','Cancel')+fb('save','Save','')+'</div>';
  const apply=()=>{
    snap();
    const t=$('hfT').value.trim();if(t&&t!==op.text){op.text=t;if(op.ix)op.ix.l=t}
    if($('hfP').checked)op.pb=1;else delete op.pb;
    if($('hfI')){
      if($('hfI').checked&&!op.ix)op.ix={l:op.text,v:op.t==='cat'?0:(/^(w|r)-/.test(L.sh.id)?1:0)};
      else if(!$('hfI').checked)delete op.ix;
    }
  };
  openForm({title:op.t==='cat'?'Category':'Section',sub:nW?nW+' wine'+(nW===1?'':'s')+' inside':'',body,foot,onClick:ev=>{
    const b=ev.target.closest('[data-fb]');if(!b||b.disabled)return;const a=b.dataset.fb;
    if(a==='cancel'){closeForm();return}
    if(a==='save'){apply();persist(true);closeForm();render();return}
    apply();closeForm();
    if(a==='up')moveBlock(op,-1);else if(a==='down')moveBlock(op,1);else if(a==='prev')moveToSheet(op,-1);else if(a==='next')moveToSheet(op,1);
    else if(a==='addwine')addWineHere(op);else if(a==='addsec')addSection(op);else if(a==='del')delBlock(op);
    if(a==='addwine'||a==='del'){} 
  }});
}
function moveBlock(op,dir){
  const L=locate(op);if(!L)return;
  const it=L.items,lv=lvl(op),e=blockEnd(it,L.ii);
  if(dir<0){
    let p=L.ii-1;while(p>=0&&!(it[p].t in LV&&lvl(it[p])<=lv))p--;
    if(p<0||lvl(it[p])!==lv||it[p].t==='cat')return;
    mutate(()=>{const blk=it.splice(L.ii,e-L.ii);it.splice(p,0,...blk)});
  }else{
    if(e>=it.length||!(it[e].t in LV)||lvl(it[e])!==lv)return;
    const e2=blockEnd(it,e);
    mutate(()=>{const nx=it.splice(e,e2-e);it.splice(L.ii,0,...nx)});
  }
}
function flowSheets(){return DATA.sheets.map((s,i)=>({s,i})).filter(x=>!x.s.frozen&&!x.s.index)}
function moveToSheet(op,dir){
  const L=locate(op);if(!L)return;
  const fs=flowSheets(),pos=fs.findIndex(x=>x.i===L.si),tgt=fs[pos+dir];if(!tgt)return;
  const e=blockEnd(L.items,L.ii);
  mutate(()=>{
    const blk=L.items.splice(L.ii,e-L.ii);
    delete blk[0].pb;
    const ti=tgt.s.items;
    if(dir>0){
      let at=0;if(ti[0]&&ti[0].t==='cat')at=1;
      blk[0].mt=at?(DEFMT[blk[0].t]||24):0;
      ti.splice(at,0,...blk);
      const f=ti[at+blk.length];if(f&&f.t in LV&&(f.mt||0)<20)f.mt=DEFMT[f.t]||24;
    }else{
      blk[0].mt=DEFMT[blk[0].t]||24;
      ti.push(...blk);
    }
    const nf=L.items[L.ii];if(nf&&nf.t in LV&&L.ii===0)nf.mt=Math.min(nf.mt||0,8);
  });
  toast('Moved to “'+tgt.s.title+'”',true);
}
function addSection(op){
  const L=locate(op);if(!L)return;
  const t=op.t==='cat'?'title':op.t;
  const h={t,text:'New section',mt:DEFMT[t]||24};
  if(t==='title')h.sz=op.sz||28;if(t==='h1')h.sz=op.sz||12;
  mutate(()=>{const k=blockEnd(L.items,L.ii);L.items.splice(k,0,h)});
  setTimeout(()=>openHeadForm(h),30);
}
async function delBlock(op){
  const L=locate(op);if(!L)return;
  const e=blockEnd(L.items,L.ii),n=L.items.slice(L.ii,e).filter(x=>x.t==='wine').length;
  if(!await askConfirm('Delete this section?','“'+op.text+'” and its '+n+' wine'+(n===1?'':'s')+' leave the list for good.','Delete'))return;
  mutate(()=>{L.items.slice(L.ii,e).forEach(x=>{if(x.t==='wine')hidden.delete(x.id)});L.items.splice(L.ii,e-L.ii);const f=L.items[L.ii];if(f&&f.t in LV&&L.ii===0)f.mt=Math.min(f.mt||0,8)});
}

/* ── front pages ── */
const fld=(l,id,v,o)=>'<div class="f"><label>'+l+'</label>'+((o&&o.rows)?'<textarea class="fi" id="'+id+'" rows="'+o.rows+'">'+esc(v||'')+'</textarea>':'<input class="fi" id="'+id+'" value="'+esc(v||'')+'" autocomplete="off">')+'</div>';
function openFront(id){
  const sh=DATA.sheets.find(s=>s.id===id);if(!sh)return;
  ensureForms();
  const save=fn=>{snap();fn();persist(true);closeForm();render()};
  const foot='<div class="fl"></div><div class="fr">'+fb('cancel','Cancel')+fb('save','Save','')+'</div>';
  if(id==='letter'){
    const f=sh.form;
    openForm({title:'Welcome letter',sub:'A blank line starts a new paragraph.',foot,
      body:'<div class="f2">'+fld('Heading · line 1','lfA',f.l1)+fld('Heading · line 2','lfB',f.l2)+'</div>'+fld('Text','lfT',f.text,{rows:14})+fld('Signatures · one per line','lfS',f.sign,{rows:3}),
      onClick:e=>{const b=e.target.closest('[data-fb]');if(!b)return;
        if(b.dataset.fb==='cancel'){closeForm();return}
        const nf={l1:$('lfA').value.trim(),l2:$('lfB').value.trim(),text:$('lfT').value,sign:$('lfS').value};
        const items=genLetter(nf);
        if(items.lastY+15*String(nf.sign).split('\n').filter(s=>s.trim()).length>690){$('fmP').textContent='The text is too long for the page. Shorten it a little.';return}
        save(()=>{sh.form=nf;sh.items=items})}});
  }else if(id==='cover'){
    openForm({title:'Cover',sub:'The logo is fixed.',foot,body:fld('Address at the bottom','cvA',sh.form.address),
      onClick:e=>{const b=e.target.closest('[data-fb]');if(!b)return;if(b.dataset.fb==='cancel'){closeForm();return}
        save(()=>{const a=$('cvA').value.trim();sh.form.address=a;const ft=sh.items.find(i=>i.t==='fz'&&i.foot);if(ft)ft.segs[0].t=a})}});
  }else if(id==='index'){
    openForm({title:'Index',sub:'The list of sections and pages builds itself. Only the two notes at the bottom are text.',foot,
      body:fld('Note 1','ixA',sh.vat[0])+fld('Note 2','ixB',sh.vat[1]),
      onClick:e=>{const b=e.target.closest('[data-fb]');if(!b)return;if(b.dataset.fb==='cancel'){closeForm();return}
        save(()=>{sh.vat=[$('ixA').value.trim(),$('ixB').value.trim()].filter(Boolean)})}});
  }else if(id==='matching'){
    MF=JSON.parse(JSON.stringify(sh.form));
    openForm({title:'Matching Wines',sub:'Prices starting with £ show in bold on the right. Anything else on the right is a vintage.',foot,body:mfHtml(),noFocus:true,
      onClick:e=>{const b=e.target.closest('[data-fb],[data-fa]');if(!b)return;
        if(b.dataset.fb==='cancel'){closeForm();return}
        if(b.dataset.fb==='save'){readMF();save(()=>{sh.form=MF;sh.items=genMatching(MF)});return}
        mfAct(b)}});
  }
}
let MF=null;
function mfHtml(){
  let h=fld('Page title','mfT',MF.title)+fld('Intro text','mfI',MF.intro,{rows:3});
  MF.sections.forEach((sc,si)=>{
    h+='<div class="msec" data-s="'+si+'" data-gap="'+(sc.gap||'')+'"><div class="msh"><input class="fi" data-k="head" placeholder="Heading (optional)" value="'+esc(sc.head)+'"><input class="fi pr" data-k="price" placeholder="£" value="'+esc(sc.price)+'"><button class="mb" data-fa="upsec">↑</button><button class="mb" data-fa="dnsec">↓</button><button class="mb" data-fa="delsec">✕</button></div>';
    sc.lines.forEach((ln,li)=>{
      h+='<div class="mln" data-l="'+li+'"><input class="fi" data-k="text" placeholder="Text" value="'+esc(ln.text)+'"><input class="fi nt" data-k="note" placeholder="note" value="'+esc(ln.note)+'"><input class="fi pr" data-k="right" placeholder="£ or year" value="'+esc(ln.right)+'"><button class="mb" data-fa="upln">↑</button><button class="mb" data-fa="dnln">↓</button><button class="mb" data-fa="delln">✕</button></div>';
    });
    h+='<button class="btn ghost sm" data-fa="addln">＋ Add line</button></div>';
  });
  return h+'<button class="btn ghost sm" data-fa="addsec">＋ Add section</button>';
}
function readMF(){
  MF.title=$('mfT').value.trim();MF.intro=$('mfI').value;
  MF.sections=[...document.querySelectorAll('#fmB .msec')].map(sc=>({
    head:sc.querySelector('.msh [data-k=head]').value.trim(),price:sc.querySelector('.msh [data-k=price]').value.trim(),gap:+sc.dataset.gap||0,
    lines:[...sc.querySelectorAll('.mln')].map(l=>({text:l.querySelector('[data-k=text]').value.trim(),note:l.querySelector('[data-k=note]').value.trim(),right:l.querySelector('[data-k=right]').value.trim()}))
  }));
}
function mfAct(b){
  readMF();
  const a=b.dataset.fa,sc=b.closest('.msec'),si=sc?+sc.dataset.s:-1,ln=b.closest('.mln'),li=ln?+ln.dataset.l:-1;
  const mv=(arr,i,d)=>{const j=i+d;if(j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]]};
  if(a==='addsec')MF.sections.push({head:'',price:'',lines:[{text:'',note:'',right:''}]});
  else if(a==='delsec')MF.sections.splice(si,1);
  else if(a==='upsec')mv(MF.sections,si,-1);else if(a==='dnsec')mv(MF.sections,si,1);
  else if(a==='addln')MF.sections[si].lines.push({text:'',note:'',right:''});
  else if(a==='delln')MF.sections[si].lines.splice(li,1);
  else if(a==='upln')mv(MF.sections[si].lines,li,-1);else if(a==='dnln')mv(MF.sections[si].lines,li,1);
  const top=$('fmB').scrollTop;$('fmB').innerHTML=mfHtml();$('fmB').scrollTop=top;
}

/* ───────── Guest catalogue: one page at a time, made for an iPad ───────── */
let gp=1;
let flipping=false,pendingGp=null;
function endFlip(host,to,ps){
  host.classList.remove('flip','fwd','back');
  ps.forEach(p=>{p.classList.remove('turn','under');p.classList.toggle('cur',p===to)});
  flipping=false;fit();
  const q=pendingGp;pendingGp=null;if(q&&q!==gp)setTimeout(()=>showGuestPage(q),0);
}
function showGuestPage(n,noAnim){
  const ps=[...document.querySelectorAll('.paper')];if(!ps.length)return;
  n=Math.max(1,Math.min(ps.length,n));
  const old=gp,from=ps[old-1],to=ps[n-1],host=$('papers');
  if(flipping){pendingGp=n;return}
  gp=n;$('gcount').textContent=n+' / '+ps.length;
  const still=noAnim||!GUEST||old===n||!from||!from.classList.contains('cur')||!!document.body.classList.contains('measure');
  if(still){ps.forEach((p,i)=>p.classList.toggle('cur',i===n-1));fit();return}
  flipping=true;
  const fwd=n>old,z=guestZoom();
  from.style.zoom=z;to.style.zoom=z;
  const turn=fwd?from:to,under=fwd?to:from;
  turn.classList.add('turn');under.classList.add('under');
  host.classList.add('flip',fwd?'fwd':'back');
  let done=false;
  const fin=()=>{if(done||window.__holdFlip)return;done=true;endFlip(host,to,ps)};
  turn.addEventListener('animationend',function h(e){if(e.target!==turn)return;turn.removeEventListener('animationend',h);fin()});
  setTimeout(fin,1100);
}
function indexPage(){const s=SHEETS.find(x=>x.sh.index);return s?s.from:3}
function enterGuest(){GUEST=true;gp=1;flipping=false;closeForm();render();window.scrollTo(0,0)}
const GUEST_ONLY=PUBLIC||new URLSearchParams(location.search).get('guest')==='1';
function exitGuest(){
  if(PUBLIC)return;
  if(GUEST_ONLY){if(window.opener){window.close();return}location.href='wine-list.html';return}
  GUEST=false;render();
}
$('bGuest').onclick=()=>{
  const w=window.open('wine-list.html?guest=1','petrusCatalogue');
  if(!w)location.href='wine-list.html?guest=1';
};
$('gClose').onclick=exitGuest;
$('gIx').onclick=()=>showGuestPage(indexPage());$('gPrev').onclick=()=>showGuestPage(gp-1);$('gNext').onclick=()=>showGuestPage(gp+1);
let tx0=0,ty0=0;
document.addEventListener('touchstart',e=>{if(GUEST){tx0=e.touches[0].clientX;ty0=e.touches[0].clientY}},{passive:true});
document.addEventListener('touchend',e=>{
  if(!GUEST)return;
  if(window.visualViewport&&visualViewport.scale>1.05)return;
  const dx=e.changedTouches[0].clientX-tx0,dy=e.changedTouches[0].clientY-ty0;
  if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)showGuestPage(gp+(dx<0?1:-1));
},{passive:true});
document.addEventListener('keydown',e=>{
  if(GUEST){
    if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' '){e.preventDefault();showGuestPage(gp+1)}
    else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();showGuestPage(gp-1)}
    else if(e.key==='Escape'&&!$('exOv').classList.contains('on'))exitGuest();
    return;
  }
  if(e.key==='Escape'){
    if($('cfOv').classList.contains('on')){$('cfNo').click();return}
    if($('fmOv').classList.contains('on'))closeForm();
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!/INPUT|TEXTAREA/.test((document.activeElement||{}).tagName||'')){e.preventDefault();undo()}
});
document.addEventListener('click',e=>{
  if(GUEST){const ix=e.target.closest('.fzl[data-page]');if(ix){showGuestPage(+ix.dataset.page);return}}
  const go=e.target.closest('[data-go]');
  if(go){const g=go.dataset.go;if(g==='oos'){setView('oos');window.scrollTo(0,0)}else goSheet(g)}
});
$('bUndo').onclick=undo;

/* PDF to send by e-mail: the list as it is now (without the out-of-stock wines) */
async function makePdfFile(){
  flushPage();
  const blob=await buildPdf();
  const d=new Date(),ds=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  return new File([blob],'Petrus Wine List - '+ds+'.pdf',{type:'application/pdf'});
}
$('bPdf').onclick=async()=>{
  const b=$('bPdf'),t=b.textContent;b.disabled=true;b.textContent='Preparing…';
  try{
    const f=await makePdfFile();
    const touch=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    if(touch&&navigator.canShare&&navigator.canShare({files:[f]})){
      try{await navigator.share({files:[f]});toast('PDF ready to send',false);return}catch(e){if(e&&e.name==='AbortError')return}
    }
    download(f.name,f);toast('PDF downloaded: '+f.name,false);
  }catch(e){toast('Could not make the PDF: '+(e.message||e),false)}
  finally{b.disabled=false;b.textContent=t}
};

window.__wl={places,makePdfFile,buildPdf,buildDocx,get LAYOUT(){return LAYOUT},get DATA(){return DATA},get hidden(){return hidden},ops:{moveRow,dupRow,moveBlock,moveToSheet,addSection,locate,undo,fmtPrice,fmtVint,genLetter,deriveLetter,genMatching,deriveMatching,wrapPt,ensureForms,openFront,openWineForm,openHeadForm,toggleOff,renderList,setView,showGuestPage,addWineTo,mfAct,readMF},enterGuest,exitGuest,openNewWine,get flipping(){return flipping},get gp(){return gp}};

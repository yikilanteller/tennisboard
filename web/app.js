'use strict';
const $ = id => document.getElementById(id);
const words = {
 zoom:'Boyut|Size', fit:'Ekrana sığdır|Fit screen',
 setup:'Düzenle|Edit', pair:'Telefon|Pair phone', projection:'Seyirci ↗|Audience ↗',
 sets:'Set|Sets', games:'Oyun|Games', points:'Puan|Points', undo:'↶ Geri al|↶ Undo',
 correct:'Düzelt|Adjust', new:'Yeni maç|New match', clock:'Sayaç|Clock', stop:'Durdur|Stop',
 flash:'Duyuru|Announce', set:'Set puanı|Set point', match:'Maç puanı|Match point',
 decider:'Karar puanı|Deciding point', end:'Kazanan|Winner', event:'Turnuva|Tournament',
 court:'Kort|Court', serve:'Servis|Service', save:'Kaydet|Save', player:'Oyuncu|Player',
 club:'Kulüp|Club', sponsor:'Sponsor|Sponsor', remove:'Logoyu kaldır|Remove logo',
 live:'Canlı|Live', offline:'Bağlantı yok|Offline', ad:'Avantaj|Advantage',
 reset:'Yeni maç mevcut skoru ve geri alma geçmişini silecek. Devam edilsin mi?|Clear the score and undo history for a new match?',
 conflict:'Skor değişti. Kontrol edip tekrar deneyin.|Score changed. Check and retry.',
 error:'İşlem doğrulanamadı. Skoru kontrol edin.|Could not confirm. Check score.',
 denied:'Hakem bağlantısı geçersiz. Yeni QR kodunu okutun.|Invalid link. Scan the new QR code.',
 hint:'Aynı ağdaki hakem telefonuyla okutun. Bu kodu seyircilerle paylaşmayın.|Scan with a referee phone on the same network. Keep private.',
 empty:'Ağ bağlantısı bulunamadı.|No network found.', image:'PNG veya JPEG seçin.|Choose PNG or JPEG.',
 normal:'3 set|Best of 3', done:'Tamamlanan setler|Completed sets'
};
let en = localStorage.lang === 'en';
const t = k => words[k]?.split('|')[Number(en)] || '';
const key = location.hash.slice(1);
const headers = {'x-referee':key};
let board, busy=false, online=false, pending=false, mode, revision, images=['',''], draft, brand=-1, messageTime;
const sides=[0,1];
for(const i of sides){
 $('rows').insertAdjacentHTML('beforeend','<div class="grid row"><div class="person"></div><b></b><b></b><b class="points"></b><button class="control"></button></div>');
 $('players').insertAdjacentHTML('beforeend','<label for="p'+i+'"></label><input required maxlength="40" id="p'+i+'">');
 $('logos').insertAdjacentHTML('beforeend','<label data-t="'+(i?'sponsor':'club')+'"></label><input type="file" accept="image/png,image/jpeg" id="file'+i+'"><label><input type="checkbox" id="remove'+i+'"> <span data-t="remove"></span></label>');
 $('rows').children[i].lastElementChild.onclick=()=>send({action:'point',player:i});
}
function language(){
 document.documentElement.lang=en?'en':'tr';
 $('lang').textContent=en?'TR':'EN';
 document.querySelectorAll('[data-t]').forEach(el=>el.textContent=t(el.dataset.t));
 sides.forEach(i=>$('p'+i).previousElementSibling.textContent=t('player')+' '+(i+1));
 if(board){const prev=online;render(board);connection(prev)}
}
function message(k){
 const el=$('message');
 ($('dialog').open ? $('dialog') : document.body).append(el);
 el.textContent=t(k);el.hidden=false;clearTimeout(messageTime);
 messageTime=setTimeout(()=>el.hidden=true,4500);
}
function connection(ok){
 online=ok;document.body.classList.toggle('off',!ok);
 $('status').textContent=t(ok?'live':'offline');
}
function change(el,value){
 if(el.textContent===value)return;
 el.textContent=value;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');
}
function render(b){
 board=b;connection(true);
 const s=b.score, winner=s.sets.indexOf(2);
 $('title').textContent=b.title;$('court').textContent=b.court;
 $('format').textContent=(s.no_ad?'No-Ad':t('ad'))+' · '+(b.target?'TB '+b.target:s.deciding_tb?'MTB 10':t('normal'));
 sides.forEach(i=>{
  const [name,sets,games,points,add]=$('rows').children[i].children;
  name.textContent=b.names[i];name.classList.toggle('serving',s.server===i && winner<0);
  sets.textContent=s.sets[i];games.textContent=s.games[i];change(points,b.labels[i]);
  add.textContent='+ '+t('points');add.disabled=winner>=0;
  add.setAttribute('aria-label',b.names[i]+' + '+t('points'));
 });
 $('undo').disabled=!b.undo;
 $('past').textContent=s.finished.length?t('done')+'   '+s.finished.map(pair=>pair.join('–')).join('    '):'';
 change($('alert'),winner>=0?t('end')+' · '+b.names[winner]:t(b.alert));
 $('timer').textContent=b.remaining?Math.floor(b.remaining/60)+':'+String(b.remaining%60).padStart(2,'0'):'';
}
async function get(path){
 const res=await fetch('/'+path,{cache:'no-store',headers:path==='panel'?headers:{},signal:AbortSignal.timeout(4000)});
 if(!res.ok)throw Error(res.status);
 return res.json();
}
async function update(b,expected=writes){
 if(b.branding!==brand || board && b.revision<board.revision){
  const latest=await get('logos');if(expected!==writes)return;images=latest;brand=b.branding;
  ['club','sponsor'].forEach((id,i)=>{
   $(id).hidden=!images[i];if(images[i])$(id).src=images[i];else $(id).removeAttribute('src');
  });
 }
 render(b);
}
let writes=0;
async function poll(){
 if(!busy && !pending){
  pending=true;const epoch=writes;
  try{
   const b=await get('state');
   if(!busy && epoch===writes)await update(b);
  }catch{connection(false)}
  finally{pending=false}
 }
 setTimeout(poll,online?350:1200);
}
async function send(cmd,version=board?.revision){
 if(busy || !online || !key || !board)return;
 busy=true;writes++;
 try{
  const res=await fetch('/command',{method:'POST',headers:{...headers,'Content-Type':'application/json'},
   body:JSON.stringify({...cmd,revision:version}),signal:AbortSignal.timeout(6000)});
  if(!res.ok){
   $('dialog').close();
   message(res.status===409?'conflict':res.status===403?'denied':'error');
   await update(await get('state'));return;
  }
  await update(await res.json());$('dialog').close();
 }catch{connection(false);message('error')}
 finally{busy=false}
}
function openPanel(k){
 if(!board || busy || !online)return false;
 mode=k;revision=board.revision;
 $('heading').textContent=t(k);
 $('form').hidden=!['new','setup'].includes(k);
 $('links').hidden=k!=='pair';$('fix').hidden=k!=='correct';
 $('dialog').showModal();return true;
}
$('pair').onclick=async()=>{
 if(!openPanel('pair'))return;
 $('links').textContent=t('hint');
 try{
  const list=await get('panel');
  if(!list.length)$('links').textContent=t('empty');
  for(const item of list){
   const svg=new DOMParser().parseFromString(item.qr,'image/svg+xml').documentElement;
   $('links').append(document.importNode(svg,true),document.createTextNode(item.url));
  }
 }catch{message('denied')}
};
$('correct').onclick=()=>{
 if(!openPanel('correct'))return;
 $('fix').replaceChildren();
 for(const i of sides){
  const box=document.createElement('div');
  box.textContent=board.names[i]+' ';
  for(const action of ['serve','game']){
   const btn=document.createElement('button');
   btn.textContent=action==='serve'?t('serve'):'+1 '+t('games');
   btn.disabled=board.score.sets.includes(2)||(action==='game'?board.target>0:board.score.server===i);
   btn.onclick=()=>send({action,player:i},revision);
   box.append(btn);
  }
  $('fix').append(box);
 }
};
for(const k of ['setup','new'])$(k).onclick=()=>{
 if(!openPanel(k))return;
 $('form').reset();draft=images.slice();$('rules').hidden=k!=='new';
 $('event').value=board.title;$('venue').value=board.court;
 $('noAd').checked=board.score.no_ad;$('super').checked=board.score.deciding_tb;
 sides.forEach(i=>$('p'+i).value=board.names[i]);
};
async function logo(i){
 if($('remove'+i).checked)return '';
 const f=$('file'+i).files[0];if(!f)return draft[i];
 if(!['image/jpeg','image/png'].includes(f.type))throw Error();
 const bitmap=await createImageBitmap(f);
 const c=document.createElement('canvas'),scale=Math.min(1,256/Math.max(bitmap.width,bitmap.height));
 c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
 c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
 return c.toDataURL();
}
$('form').onsubmit=async e=>{
 e.preventDefault();
 if(mode==='new'&&!confirm(t('reset')))return;
 const version=revision,action=mode==='new'?'new':'edit';
 try{
  const event={title:$('event').value.trim(),court:$('venue').value.trim(),
   names:sides.map(i=>$('p'+i).value.trim()),logos:await Promise.all(sides.map(logo))};
  if($('dialog').open && revision===version)await send({action,event,first:$('first').selectedIndex,no_ad:$('noAd').checked,deciding_tb:$('super').checked},version);
 }catch{message('image')}
};
$('close').onclick=()=>$('dialog').close();
$('lang').onclick=()=>{en=!en;localStorage.lang=en?'en':'tr';language()};
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
$('undo').onclick=()=>send({action:'undo'});
document.querySelectorAll('[data-s]').forEach(el=>el.onclick=()=>send({action:'timer',seconds:Number(el.dataset.s)}));
document.querySelectorAll('[data-label]').forEach(el=>el.onclick=()=>send({action:'flash',label:el.dataset.label}));
language();
async function connectPanel(){
 try{await get('panel');document.body.classList.add('ref')}
 catch(err){if(err.message==='403')message('denied');else setTimeout(connectPanel,1500)}
}
function setupAudience(){
 const stage=$('stage'), boardEl=$('scoreboard'), slider=$('zoom');
 document.body.classList.add('audience');
 $('zoomBar').hidden=false;
 let display;
 function measure(){
  // Use the original layout size. Transformed bounds would compound each adjustment.
  const fit=Math.min(stage.clientWidth*0.94/boardEl.offsetWidth,
                     stage.clientHeight*0.94/boardEl.offsetHeight);
  if(!Number.isFinite(fit) || fit<=0)return;
  boardEl.style.setProperty('--scale',String(fit*slider.valueAsNumber/100));
  $('zoomValue').textContent=slider.value+'%';
  slider.setAttribute('aria-valuetext',slider.value+'%');
 }
 function restore(onlyChanged=false){
  const id=['tennisboard.zoom',screen.width,screen.height,screen.availLeft??0,screen.availTop??0].join(':');
  if(onlyChanged===true && id===display)return;
  if(id!==display){
   display=id;
   let saved;
   try{saved=Number(localStorage.getItem(id))}catch{}
   slider.value=saved>=50 && saved<=150?saved:100;
  }
  measure();
 }
 slider.oninput=()=>{
  measure();
  try{localStorage.setItem(display,slider.value)}catch{}
 };
 $('fit').onclick=()=>{slider.value=100;slider.oninput()};
 const observer=new ResizeObserver(restore);
 observer.observe(stage);
 observer.observe(boardEl);
 window.addEventListener('resize',restore);
 document.addEventListener('fullscreenchange',restore);
 // Moving an unchanged window between displays may not emit a resize event.
 setInterval(()=>restore(true),1000);
 restore();
}
if(key)connectPanel();else setupAudience();
poll();

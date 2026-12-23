// Онлайн для версии на GitHub Pages: комната в ссылке, данные идут через публичные MQTT-серверы.
// Всё зашифровано ключом из ссылки, поэтому прочитать свайпы может только тот, у кого она есть.
{
const SERVERS=['wss://broker.hivemq.com:8884/mqtt','wss://public:public@public.cloud.shiftr.io','wss://test.mosquitto.org:8081/mqtt'];
const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
const rnd=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>'abcdefghijkmnpqrstuvwxyz23456789'[b&31]).join('');
const fromLink=/^#room-([a-z0-9]{8,40})$/.exec(location.hash)?.[1];
// Список комнат хранится только в этом браузере. Свайпы у каждой комнаты свои.
const DATA='coop-match-1',rooms=()=>{try{const l=JSON.parse(store.get('coop-rooms'));return Array.isArray(l)?l:[]}catch{return[]}},keep=l=>store.set('coop-rooms',JSON.stringify(l));
const make=()=>{const l=rooms(),id=rnd(8);let k=1;while(l.some(r=>r.name==='Комната '+k))k++;l.push({id,name:'Комната '+k,mine:true});keep(l);return id};
const past=store.get('coop-room');
if(!store.get('coop-rooms')&&past){keep([{id:past,name:'Комната 1'}]);const d=store.get(DATA);if(d&&!store.get(DATA+':'+past))store.set(DATA+':'+past,d)}
const room=fromLink||past||make();
if(!rooms().some(r=>r.id===room))keep([...rooms(),{id:room,name:fromLink?'Комната друга':'Комната 1',mine:!fromLink}]);
window.ROOM=room;
const here=rooms().find(r=>r.id===room);own=r=>r?.mine??r?.name!=='Комната друга';window.ROOM_MINE=own(here);
store.set('coop-room',room);
if(!fromLink)history.replaceState(null,'','#room-'+room);
addEventListener('hashchange',()=>{if(/^#room-/.test(location.hash)&&location.hash!=='#room-'+room)location.reload()});
let pid=store.get('coop-pid');if(!pid)store.set('coop-pid',pid=rnd(16));

const players=new Map(),times=new Map(),subs=[];
let gone=false,quit=()=>{gone=true};
const snap=id=>({id,exists:players.has(id),data:()=>players.get(id)});
const tell=()=>subs.forEach(f=>f({docs:[...players.keys()].map(snap)}));
const sha=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));

// Канал комнаты: адрес и шифрование выводятся из её кода.
const chan=async room=>{
  const topic='coop-match/v1/'+[...await sha('topic:'+room)].slice(0,12).map(b=>b.toString(16).padStart(2,'0')).join('')+'/';
  const key=await crypto.subtle.importKey('raw',await sha('key:'+room),'AES-GCM',false,['encrypt','decrypt']);
  const pack=async o=>{const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(o)))),r=new Uint8Array(12+c.length);r.set(iv);r.set(c,12);return r};
  const open=async b=>JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},key,b.slice(12))));
  return{topic,pack,open}};
let links=[];
const start=(async()=>{
  const{topic,pack,open}=await chan(room);
  let last=null;
  links=SERVERS.map(u=>{const c=mqtt.connect(u,{clientId:'coop-'+rnd(12),reconnectPeriod:4000,connectTimeout:8000});
    c.on('connect',()=>{c.subscribe(topic+'+',{qos:1});if(last)c.publish(topic+pid,last,{qos:1,retain:true})});
    c.on('error',()=>{});
    c.on('message',async(t,b)=>{try{const id=t.slice(topic.length);const d=await open(new Uint8Array(b));
      if(!/^[a-z0-9]{16}$/.test(id)||!d||typeof d.v!=='object')return;
      if((+d.at||0)<=(times.get(id)||0))return;times.set(id,+d.at);if(d.closed)return leave('Комнату удалили');if(d.left)players.delete(id);else players.set(id,d);tell()}catch{}});
    return c});
  quit=async closed=>{gone=true;last=await pack({v:{},left:1,at:Date.now(),...(closed?{closed:1}:{})});links.forEach(c=>c.connected&&c.publish(topic+pid,last,{qos:1,retain:true}))};
  await new Promise(ok=>{links.forEach(c=>c.once('connect',()=>setTimeout(ok,900)));setTimeout(ok,8000)});
  return{doc:()=>({get:async()=>snap(pid),set:async d=>{if(gone)return;players.set(pid,d);times.set(pid,d.at);last=await pack(d);if(gone)return;links.forEach(c=>c.connected&&c.publish(topic+pid,last,{qos:1,retain:true}));tell()}}),
    collection:()=>({onSnapshot:f=>{subs.push(f);tell()}})};
})().catch(()=>null);
window.claude={use:async n=>n==='user'?{id:async()=>pid}:n==='db'?start:null};

const el=i=>document.getElementById(i),show=room.length===8?room.slice(0,4)+'-'+room.slice(4):room;
const go=id=>setTimeout(()=>{location.hash='#room-'+id},450);
const list=el('rooms');
for(const r of rooms()){const li=document.createElement('li');
  if(r.id===room){const i=document.createElement('input');i.value=r.name;i.maxLength=30;i.autocomplete='off';i.setAttribute('aria-label','Название этой комнаты');
    i.onchange=()=>{i.value=i.value.trim()||r.name;keep(rooms().map(x=>x.id===room?{...x,name:i.value}:x))};i.onkeydown=e=>{if(e.key==='Enter')i.blur()};li.append(i)}
  else{const b=document.createElement('button');b.textContent=r.name;b.onclick=()=>go(r.id);li.append(b)}
  const x=document.createElement('button'),mine=own(r);let sure=0;x.className='del';x.textContent='×';x.setAttribute('aria-label','Удалить: '+r.name);x.title=mine?'Удалить комнату':'Убрать из списка';
  x.onclick=()=>{if(!sure){x.classList.add('ask');x.textContent=mine?'Удалить у всех?':'Убрать?';sure=setTimeout(()=>{sure=0;x.textContent='×';x.classList.remove('ask')},2500);return}
    clearTimeout(sure);x.disabled=true;if(r.id===room)return leave('',mine);drop(r.id);li.remove();bye(r.id,mine)};
  li.append(x);list.append(li)}
el('newroom').onclick=()=>go(make());
function drop(id){keep(rooms().filter(r=>r.id!==id));try{localStorage.removeItem(DATA+':'+id)}catch{}}
async function bye(id,closed){const c=await chan(id),m=await c.pack({v:{},left:1,at:Date.now(),...(closed?{closed:1}:{})});links.forEach(l=>l.publish(c.topic+pid,m,{qos:1,retain:true}))}
function leave(note,closed){if(window.ROOM_LEFT)return;window.ROOM_LEFT=true;if(note)try{sessionStorage.setItem('coop-note',note)}catch{}quit(closed);drop(room);const l=rooms();go(l.length?l[l.length-1].id:make())}
window.ROOM_KICKED=at=>{store.set('coop-kick:'+room,at);leave('Тебя удалили из комнаты')};
try{const n=sessionStorage.getItem('coop-note');if(n){sessionStorage.removeItem('coop-note');el('codeErr').textContent=n}}catch{}
el('mycode').textContent=show;el('mycode').classList.toggle('long',room.length>8);
const path=el('copy').querySelector('path'),was=path.getAttribute('d'),draw=d=>path.setAttribute('d',d);
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(show);draw('M5 13l4 4L19 7')}catch{getSelection().selectAllChildren(el('mycode'))}setTimeout(()=>draw(was),2200)};
el('join').onsubmit=e=>{e.preventDefault();const t=el('code').value.trim().toLowerCase(),c=(/#room-([a-z0-9]+)/.exec(t)?.[1]||t).replace(/[\s-]/g,'');
  if(!/^([a-z0-9]{8}|[a-z0-9]{12,40})$/.test(c))return el('codeErr').textContent='Проверь код';
  if(c===room)return el('codeErr').textContent='Это твой код';
  const mine=store.get(DATA+':'+room);if(mine&&!store.get(DATA+':'+c)&&![...players.keys()].some(i=>i!==pid))try{const{joined,kick,pick,...d}=JSON.parse(mine);store.set(DATA+':'+c,JSON.stringify(d))}catch{}
  go(c)};
el('code').oninput=()=>el('codeErr').textContent='';

const b=document.getElementById('invite');b.hidden=false;
b.onclick=async()=>{const link=location.href.split('#')[0]+'#room-'+room;if(navigator.share&&matchMedia('(pointer:coarse)').matches){try{await navigator.share({title:'Кооп-метч',text:'Свайпай игры со мной',url:link})}catch{}return}try{await navigator.clipboard.writeText(link);b.textContent='Ссылка скопирована'}catch{prompt('Ссылка для друга',link)}setTimeout(()=>b.textContent='Позвать друга',2200)};
}

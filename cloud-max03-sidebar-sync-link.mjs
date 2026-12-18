import {createReader,READ_SCOPE,folderId} from './cloud-max03-reader.mjs?maxrev=03';
import {createCloudParent} from './cloud-max03-parent.mjs?maxrev=03';

const make=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const button=text=>{const b=make('button',text);b.type='button';return b;};
const section=make('section');
section.id='z-cloud-group';section.className='bs-cloud-group';
section.setAttribute('aria-label','Google Диск · только чтение');
const title=make('div','☁ Google Диск · папка «Холст»');title.className='bs-sh';
const settings=make('details');const summary=make('summary','Подключение Google Диска');
settings.append(summary);
function field(label,type){
  const wrap=make('label',label+' '), el=make('input');el.type=type;el.autocomplete='off';
  wrap.append(el);settings.append(wrap);
  return el;
}
const email=field('E-mail Google','email'), cid=field('Web Client ID','text');
const folder=field('Ссылка на папку «Холст»','text');
const link=button('Подключить только чтение'), list=button('Обновить список'), unlink=button('Отключить');
settings.append(link,list,unlink);
const status=make('p','Google не подключён.');status.setAttribute('role','status');
const groupRows=make('div'), extraFiles=make('div');
const viewNote=make('p','Пока доступен список. Открытие досок ещё не включено.');
section.append(title,settings,status,viewNote,groupRows,extraFiles);
if(location.origin==='https://xod-z.github.io'){
  const sync=make('a','Редактировать доски через Google Диск');
  sync.href='https://xod-z.github.io/max03-sync/';
  sync.target='_blank';sync.rel='noopener noreferrer';
  section.append(sync);
}
let query='',authEpoch=0,authPending=false,timer=0,focusOnMount=false,boundFolder;
const say=t=>{status.textContent=t;};
const urls=new Map();
let downloadKey=null;
function dropUrls(){
  for(const [url,t] of urls){ clearTimeout(t); URL.revokeObjectURL(url); }
  urls.clear();
}
function downloadDoc(key,n){
 const out=controller.download(key,n);if(!out)return;
 const a=make('a'),url=URL.createObjectURL(new Blob([out.bytes],{type:'application/octet-stream'}));
 a.hidden=true;a.href=url;a.download=out.name;
 urls.set(url,setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},30000));
 try{document.body.append(a);a.click();}finally{a.remove();}
}
const currentViewer=()=>window.xodCloudReadOnlyViewer;
const viewerReady=()=>{const v=currentViewer();return !!v&&typeof v.projectBoard==='function'&&typeof v.openCloudReadOnly==='function'&&typeof v.closeCloudReadOnly==='function';};
const controller=createCloudParent({
 makeReader:createReader,
 projectBoard: b=>{if(!viewerReady())throw Error('VIEWER_UNAVAILABLE');return currentViewer().projectBoard(b);},
 openCloudReadOnly: (p,c)=>currentViewer().openCloudReadOnly(p,c),
 closeCloudReadOnly: ()=>currentViewer()?.closeCloudReadOnly?.(),
 changed: render,
 progressChanged: paintProgress
});
function paint(s=controller.state()){
  const el=document.getElementById('btnCloud');if(!el)return;
  el.dataset.d=s.phase==='connected'?'ok':(authPending||s.phase!=='off')?'syncing':'off';
  el.title=s.phase==='off'&&!authPending?'Подключить Google Диск только для чтения':'Google Диск · только чтение';
}
function paintProgress(p){
  if(p?.phase==='attachments')say('Вложения: '+p.done+' из '+p.total+' загружено.');
  if(p?.phase==='verify')say('Сверяю версии доски и вложений…');
}
function render(s=controller.state()){
  paint(s);
  link.disabled=authPending||s.phase!=='off';
  unlink.disabled=!authPending&&s.phase==='off';
  list.disabled=s.phase!=='connected';
  folder.disabled=authPending||s.phase!=='off';
  const view=viewerReady();viewNote.hidden=view;
  if(downloadKey!==s.active){dropUrls();downloadKey=s.active;}
  paintProgress(s.progress);
  extraFiles.replaceChildren();
  for(const f of s.downloads){
    const b=button('Скачать '+f.name); b.disabled=s.phase!=='connected';
    b.addEventListener('click',()=>downloadDoc(s.active,f.n));extraFiles.append(b);
  }
  groupRows.replaceChildren();
  for(const row of s.rows){
    const label=row.group?row.group+' / '+row.label:row.label;
    if(query&&!label.toLocaleLowerCase('ru').includes(query))continue;
    const b=button(label);b.className='bs-cloud-row';b.disabled=s.phase!=='connected'||!view;
    if(row.key===s.active)b.setAttribute('aria-current','true');
    b.addEventListener('click',()=>void open(row.key));
    groupRows.append(b);
  }
}
const errors={
 WRONG_ACCOUNT:'Выбран другой аккаунт.',
 EXACT_READONLY_SCOPE:'Google не выдал ровно право чтения.',
 FOLDER_LINK:'Укажи ссылку на папку «Холст».',
 NOT_HOLST_FOLDER:'Это не папка «Холст».',
 DRIVE_HTTP_403:'Google не разрешил чтение.',
 DRIVE_HTTP_404:'Файл не найден для выбранного аккаунта.',
 LIST_CHANGED:'Доска изменилась. Обнови список.',
 VIEWER_UNAVAILABLE:'Просмотр досок пока не подключён в этой сборке.',
 UNSUPPORTED_ASSET_MIME:'Есть тип вложения, который пока не поддержан.'
};
function report(e){
  const c=String(e?.message??'');
  say((errors[c]??('Чтение остановлено: '+(/^[A-Z0-9_]{1,64}$/.test(c)?c:'READ_FAILED')+'.'))+' Оригинал не изменён.');
}
async function refresh(){
  const own=authEpoch;
  if(controller.state().phase!=='connected'||!boundFolder)return;
  say('Читаю список досок…');
  try{
    const result=await controller.list(boundFolder);
    if(!result||own!==authEpoch)return;
    say('Досок на Google Диске: '+result.count+(result.duplicates?' · пропущены дубли: '+result.duplicates:'')+'. Только чтение.');
    if(result.count)settings.open=false;
  }catch(e){if(own===authEpoch)report(e);}
}
async function open(key){
  if(!viewerReady()){report(Error('VIEWER_UNAVAILABLE'));return;}
  const own=authEpoch;
  say('Открываю доску с Google Диска…');
  try{
    if(await controller.open(key)&&own===authEpoch)say('Открыта доска с Google Диска · только чтение.');
  }catch(e){if(own===authEpoch)report(e);}
}
function disconnect(){
  ++authEpoch;authPending=false;boundFolder=undefined;clearTimeout(timer);
  controller.disconnect();settings.open=true;say('Google отключён. Оригиналы не изменены.');
}
function connect(){
  if(authPending||controller.state().phase!=='off')return;
  if(location.origin!=='https://xod-z.github.io'){
    say('Вход доступен только на адресе XOD-Z.');return;
  }
  const em=email.value.trim().toLowerCase(), client=cid.value.trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)||!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(client)){
    say('Введи e-mail и Web Client ID.');return;
  }
  const oauth=globalThis.google?.accounts?.oauth2;
  if(!oauth){say('Google ещё не загрузился.');return;}
  let pinned;try{pinned=folderId(folder.value)}catch(e){report(e);return;}
  const own=++authEpoch;authPending=true;render();say('Жду подтверждение Google…');
  const fail=()=>{
    if(own!==authEpoch||!authPending)return;
    disconnect();say('Вход в Google не завершён.');
  };
  timer=setTimeout(fail,150000);
  try{
    oauth.initTokenClient({client_id:client,scope:READ_SCOPE,include_granted_scopes:false,prompt:'select_account',login_hint:em,
      callback:async grant=>{
        if(own!==authEpoch||!authPending)return;
        authPending=false;clearTimeout(timer);
        try{
          if(!await controller.connect(grant,em)||own!==authEpoch)return;
          boundFolder=pinned;
          say('Подключено только чтение.');
          await refresh();
        }catch(e){if(own===authEpoch)report(e);}
        finally{render();}
      },
      error_callback:fail
    }).requestAccessToken();
  }catch{fail();}
}
link.addEventListener('click',connect);
list.addEventListener('click',()=>void refresh());
unlink.addEventListener('click',disconnect);
function mount(box,q){
  if(!box)return;
  const n=String(q??'').trim().toLocaleLowerCase('ru');
  const repaint=query!==n;query=n;
  if(section.parentElement!==box)box.prepend(section);
  if(repaint)render();
  if(focusOnMount&&!box.closest('[hidden]')){focusOnMount=false;summary.focus();}
}
Object.defineProperty(window,'xodCloudSidebar',{value:Object.freeze({
 mount,paint,dismiss:()=>controller.dismiss(),
 open(box,q){settings.open=true;focusOnMount=true;mount(box,q);}
})});
const initial=document.getElementById('bsList');if(initial)mount(initial,document.getElementById('bsQ')?.value);
render();

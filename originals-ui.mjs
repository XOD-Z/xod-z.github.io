import {createReader,READ_SCOPE} from './drive-originals.mjs';
const el=id=>document.getElementById(id);
const say=t=>{el('z-old-status').textContent=t};
const s=id=>el(id).value.trim();
const controls=['z-old-root','z-old-folder','z-old-select','z-old-open'];
let session,waiting=false,epoch=0;
const setReady=(ok)=>{controls.forEach(id=>{el(id).disabled=!ok})};
const report=e=>{
 const code=String(e?.message??'');
 const msg={
   WRONG_ACCOUNT:'Выбран другой аккаунт. Ничего не прочитано.',
   EXACT_READONLY_SCOPE:'Google не выдал ровно право чтения. Диск не открыт.',
   FOLDER_LINK:'Вставь ссылку на папку «Холст» или её ID.',
   NOT_HOLST_FOLDER:'Это не папка «Холст» в выбранном аккаунте.',
   DRIVE_HTTP_403:'Google не разрешил чтение. Проверь права аккаунта и настройки тестового проекта.',
   DRIVE_HTTP_404:'Google не нашёл файл для этого аккаунта.',
   NO_VERIFIED_REVISION:'У файла нет проверяемой версии или контрольной суммы.',
   UNSUPPORTED_BOARD_PROPERTIES:'У доски есть поля, которые эта сборка ещё не умеет безопасно сохранять в копии.',
   MISSING_ASSET_BINDING:'Отсутствует точная ссылка на одно из вложений. Неполная копия не открыта.',
   MISSING_ASSET_FOLDER:'Не найдена разрешённая папка вложений.',
   UNSUPPORTED_ASSET_MIME:'Есть тип вложения, который пока не поддержан.',
   LIST_CHANGED:'Файл изменился после обновления списка. Обнови список и выбери доску снова.',
   REVISION_CHANGED:'Файл изменился во время чтения. Копия не открыта.',
   ASSET_CHANGED:'Вложение изменилось во время чтения. Копия не открыта.',
   BOARD_CHANGED:'Доска изменилась пока загружались вложения. Копия не открыта.',
   BYTES_CHANGED:'Не совпала контрольная сумма файла. Копия не открыта.',
   SESSION_END:'Подключи Google заново.',
   IMPORT_NOT_CONFIRMED:'Редактор не подтвердил открытие локальной копии.'
 };
 say(msg[code]??('Чтение остановлено: '+(/^[A-Z0-9_]{1,64}$/.test(code)?code:'READ_FAILED')+'. Оригинал не изменён.'));
};
function reset(){session?.close();session=undefined;setReady(false);el('z-old-select').replaceChildren();el('z-old-link').disabled=false;el('z-old-close').disabled=true;}
el('z-old-link').addEventListener('click',()=>{
 if(waiting||session)return;
 if(location.origin!=='https://xod-z.github.io'&&location.hostname!=='localhost')return say('Подключение разрешено только на адресе XOD-Z.');
 const email=s('z-old-email').toLowerCase(),cid=s('z-old-cid');
 if(!email||!/^[^\s@]+@[^\s@]+$/.test(email)||!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(cid))return say('Укажи e-mail и Web Client ID.');
 if(!globalThis.google?.accounts?.oauth2)return say('Google ещё не загрузился.');
 waiting=true;el('z-old-link').disabled=true;say('Жду подтверждение Google…');
 const attempt=++epoch, timeout=setTimeout(()=>{if(epoch===attempt&&waiting){epoch++;waiting=false;reset();say('Google не завершил вход за отведённое время.');}},150000);
 try{
  google.accounts.oauth2.initTokenClient({client_id:cid,scope:READ_SCOPE,include_granted_scopes:false,prompt:'select_account',login_hint:email,
    callback:async grant=>{if(epoch!==attempt)return;let tmp;try{tmp=createReader(grant);if(await tmp.account()!==email)throw Error('WRONG_ACCOUNT');if(epoch!==attempt){tmp.close();return;}session=tmp;setReady(true);el('z-old-select').disabled=true;el('z-old-open').disabled=true;el('z-old-close').disabled=false;say('Подключено только чтение. Укажи папку «Холст».');}catch(e){tmp?.close();if(epoch===attempt){reset();report(e);}}finally{clearTimeout(timeout);if(epoch===attempt)waiting=false;}},
    error_callback:()=>{clearTimeout(timeout);if(epoch===attempt){waiting=false;reset();say('Вход не завершён.');}}
  }).requestAccessToken();
 }catch(e){clearTimeout(timeout);if(epoch===attempt){waiting=false;reset();report(e);}}
});
el('z-old-close').addEventListener('click',()=>{reset();say('Google отключён. Оригиналы не изменены.')});
el('z-old-folder').addEventListener('click',async()=>{
 if(!session||waiting)return;
 waiting=true;el('z-old-select').replaceChildren();el('z-old-open').disabled=true;say('Читаю список досок…');
 try{
   const x=await session.root(s('z-old-root'));
   for(const b of x.boards){const o=new Option(b.group?b.group+' / '+b.label:b.label,b.id);el('z-old-select').append(o);}
   el('z-old-select').disabled=!x.boards.length;el('z-old-open').disabled=!x.boards.length;
   say('Найдено досок: '+x.boards.length+(x.duplicates?'. Пропущены дубли ID: '+x.duplicates:'')+(x.groups==='read'?'. Названия групп прочитаны.':'. Группы не подтверждены.')+' Оригиналы только читаются.');
 }catch(e){report(e)}finally{waiting=false;}
});
el('z-old-open').addEventListener('click',async()=>{
 if(!session||waiting||!s('z-old-select'))return;
 waiting=true;el('z-old-open').disabled=true;say('Читаю доску и её вложения…');
 try{
 const used=session;const res=await used.open(s('z-old-select'));
 if(used!==session)throw Error('SESSION_END');
 if(typeof window.xodTestBoardR1?.importCopy!=='function')throw Error('IMPORT_NOT_CONFIRMED');
 await window.xodTestBoardR1.importCopy(new TextEncoder().encode(JSON.stringify(res.data)));
 say('Открыта локальная копия: '+res.count+' объектов, '+res.attachments+' вложений.'+(res.shielded?' Активное содержимое не запускается.':'')+' Оригинал не изменён.');
 }catch(e){report(e)}finally{waiting=false;el('z-old-open').disabled=false;}
});
setReady(false);

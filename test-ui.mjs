import {makeTestCopies,scope} from './test-copies.mjs';
const e=id=>document.getElementById(id), status=s=>{e('z-test-status').textContent=s;};
let session, busy=false;
function code(err){const s=String(err?.message??'');return /^[A-Z0-9_]{1,70}$/.test(s)?s:'TEST_FAILED';}
const bind=()=>{
 if(busy||session)return; if(location.protocol!=='https:'&&location.hostname!=='localhost')return status('Нужен отдельный HTTPS-адрес.');
 const cid=e('z-test-cid').value.trim(), email=e('z-test-email').value.trim();
 if(!/^[\w-]+\.apps\.googleusercontent\.com$/.test(cid))return status('Вставь Client ID тестового Web-клиента.');
 if(!email)return status('Вставь адрес тестового аккаунта.');
 if(!window.google?.accounts?.oauth2)return status('Google ещё не загрузился.');
 let op;try{op=makeTestCopies(email)}catch(err){return status(code(err))}
 busy=true;e('z-test-connect').disabled=true;
 const finish=(ok,detail)=>{busy=false;e('z-test-connect').disabled=ok;e('z-test-save').disabled=!ok;e('z-test-read').disabled=!ok;status(detail)};
 try{
  google.accounts.oauth2.initTokenClient({client_id:cid,scope,include_granted_scopes:false,prompt:'select_account',login_hint:email,
   callback:async res=>{try{await op.bind(res);session=op;finish(true,'Тестовый аккаунт подтверждён. Записи пока не было.');}catch(err){finish(false,code(err));}},
   error_callback:()=>finish(false,'Вход отменён.')
  }).requestAccessToken();
 }catch(err){finish(false,code(err))}
};
e('z-test-connect').addEventListener('click',bind);
async function run(mode){
 if(!session||busy)return;
 busy=true; e('z-test-save').disabled=true;e('z-test-read').disabled=true;
 if(mode==='save')e('z-test-save').dataset.spent='1';
 try{
  if(mode==='save'){const data=await window.xodTestBoardR1.exportCopy(); const id=await session.save(data);e('z-test-file').value=id; status('Новая тестовая копия создана. Скопируй ID файла для повторного открытия.');}
  else {const result=await session.read(e('z-test-file').value.trim());await window.xodTestBoardR1.importCopy(result);status('Копия прочитана с Диска и передана на открытие в редактор.');}
 }catch(err){status(code(err)+(mode==='save'?' · Не повторяй запись, пока не проверена первая попытка.':''))}
 finally{busy=false;e('z-test-save').disabled=!!e('z-test-save').dataset.spent;e('z-test-read').disabled=false;}
}
e('z-test-save').addEventListener('click',()=>run('save')); e('z-test-read').addEventListener('click',()=>run('read'));

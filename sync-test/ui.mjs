import {fixtureWriter,scope} from './p1-fixture-writer.mjs';
const eligible='6a2e81e0cefc308546cc20296353b6fa45a13ce5016901b076a67fa670050132';
const exactPin=async p=>{const z=new TextEncoder().encode(JSON.stringify([p.email,p.fileId,p.name,p.seedSha,p.clientId]));return [...new Uint8Array(await crypto.subtle.digest('SHA-256',z))].map(x=>x.toString(16).padStart(2,'0')).join('')===eligible;};
const el=id=>document.getElementById(id), show=x=>{el('out').textContent=JSON.stringify(x,null,2)};
let pin,writer;
const fail=e=>show({error:/^[A-Z0-9_]+$/.test(e?.message||'')?e.message:'OPERATION_STOPPED'});
el('pin').onchange=async()=>{
  el('auth').disabled=true;
  try {
    if (!window.isSecureContext) throw Error('SECURE_CONTEXT_REQUIRED');
    const f=el('pin').files[0];
    if(!f||f.size>4096)throw Error('PIN_FILE_REQUIRED');
    const candidate=JSON.parse(await f.text());
    if(!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(candidate.clientId??''))throw Error('WEB_CLIENT_ID');
    if(!await exactPin(candidate))throw Error('WRONG_TEST_CARD');
    writer=fixtureWriter(candidate);pin=Object.freeze(candidate);
    el('auth').disabled=false;
    show({status:'PIN_READY'});
  }catch(e){fail(e)}
};
el('auth').onclick=()=>{
  try{
    if(!window.google?.accounts?.oauth2)throw Error('GOOGLE_NOT_LOADED');
    el('auth').disabled=true; el('pin').disabled=true;
    google.accounts.oauth2.initTokenClient({
      client_id:pin.clientId,scope,include_granted_scopes:false,prompt:'select_account',login_hint:pin.email,
      callback:async grant=>{
        try{await writer.bind(grant);el('inspect').disabled=false;show({status:'TEST_ACCOUNT_VERIFIED'});}
        catch(e){fail(e)}
      },error_callback:()=>show({status:'ACCOUNT_NOT_CONNECTED'})
    }).requestAccessToken();
  }catch(e){fail(e)}
};
el('inspect').onclick=async()=>{el('inspect').disabled=true;try{show(await writer.inspect());el('review').disabled=!pin.parentId||!pin.seedSha;}catch(e){fail(e)}};
el('review').onclick=()=>{el('review').disabled=true;try{show(writer.review());el('commit').disabled=false;}catch(e){fail(e)}};
el('commit').onclick=async()=>{el('commit').disabled=true;try{show(await writer.commit());}catch(e){fail(e)}};

export const scope='https://www.googleapis.com/auth/drive.file';
const marker='xod-z-test-r1', api='https://www.googleapis.com/drive/v3/';
const old='XOD-Z Z01: контрольная правка', edit='XOD-Z P1: сохранено и открыто повторно';
const fields='id,name,mimeType,parents,owners(emailAddress,permissionId),trashed,capabilities(canEdit),appProperties,size,sha256Checksum,version,headRevisionId';
const idOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{12,128}$/.test(x);
const etOK=x=>typeof x==='string'&&/^"[\x21\x23-\x7e]+"$/.test(x);
const need=(b,s)=>{if(!b)throw Error(s);};
const sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
const en=new TextEncoder(),de=new TextDecoder('utf-8',{fatal:true});
export function fixtureWriter(pin,{net=fetch,storage=globalThis.localStorage,locks=globalThis.navigator?.locks}={}){
  const {fileId,parentId,name,seedSha}=pin,email=pin.email?.trim().toLowerCase();
  need(idOK(fileId)&&(parentId==null||idOK(parentId))&&/^XOD-Z TEST .+\.holst\.json$/.test(name)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email??'')&&(seedSha==null||/^[a-f0-9]{64}$/.test(seedSha)),'FIXTURE_PIN');
  const approvedPinHash='6a2e81e0cefc308546cc20296353b6fa45a13ce5016901b076a67fa670050132';
  let token,ownerPermissionId,inspected,reviewed,used=false,pending=false;
  need(typeof seedSha==='string'&&typeof pin.clientId==='string','FIXTURE_PIN');
  const grantPin=JSON.stringify([email,fileId,name,seedSha,pin.clientId]);
  async function assertApprovedPin(){need(await sha(en.encode(grantPin))===approvedPinHash,'WRONG_TEST_CARD');}
  const path=api+'files/'+fileId, info=path+'?fields='+encodeURIComponent(fields), reserve='xodz:p1:one-use:'+fileId;
  const pull=(u,opts={})=>net(u,{credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',...opts,headers:{...opts.headers,Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
  const yes=async(u,opts)=>{const r=await pull(u,opts);need(r.ok&&!r.redirected,'HTTP_'+r.status);return r;};
  const sig=(m,e)=>JSON.stringify([m.id,m.name,m.mimeType,m.parents,m.owners,m.size,m.sha256Checksum,m.version,m.headRevisionId,e]);
  function check(m){
    need(m.id===fileId&&m.parents?.length===1&&idOK(m.parents[0])&&(parentId==null||m.parents[0]===parentId)&&m.name===name&&m.mimeType==='application/json'&&m.trashed===false&&m.capabilities?.canEdit===true,'FILE_BINDING');
    need(m.owners?.length===1&&m.owners[0].emailAddress?.toLowerCase()===email&&m.owners[0].permissionId===ownerPermissionId,'NOT_FIXTURE_OWNER');
    need(m.appProperties?.kind===marker&&/^[a-f0-9]{64}$/.test(m.appProperties?.digest??'')&&(seedSha==null||m.appProperties.digest===seedSha),'NOT_FIXTURE_MARKED');
    need(/^[1-9]\d{0,5}$/.test(m.size??'')&&/^[a-f0-9]{64}$/.test(m.sha256Checksum??'')&&/^[1-9]\d{0,29}$/.test(m.version??'')&&typeof m.headRevisionId==='string'&&m.headRevisionId,'NO_REVISION');
  }
  async function meta(){const r=await yes(info), m=await r.json(),e=r.headers.get('ETag');check(m);return {m,e:etOK(e)?e:null};}
  async function stable(){
    const {m,e}=await meta(), reader=(await yes(path+'?alt=media')).body?.getReader(), bytes=new Uint8Array(Number(m.size));
    need(reader,'NO_BYTES');let n=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.length>bytes.length){await reader.cancel();throw Error('SIZE');}bytes.set(value,n);n+=value.length;}}
    finally{reader.releaseLock();}
    need(n===bytes.length&&await sha(bytes)===m.sha256Checksum,'BYTES_CHANGED');
    const after=await meta();need(sig(after.m,after.e)===sig(m,e),'REVISION_CHANGED');return {m,e,bytes};
  }
  function mutate(bytes){
    const text=de.decode(bytes),o=JSON.parse(text), wanted=JSON.stringify(old), chosen=o.board?.items?.filter(x=>x.id==='testtext');
    need(o.format==='holst-board'&&o.version===2&&o.board.items.length===2&&o.board.items.filter(x=>x.id==='testimage'&&x.type==='image'&&x.asset==='z01image').length===1&&chosen?.length===1&&chosen[0].type==='text'&&chosen[0].text===old&&!chosen[0].html&&/^data:image\/png;base64,/.test(o.board.assets?.z01image)&&text.split(wanted).length===2,'FIXTURE_MODEL');
    const replaced=text.replace(wanted,JSON.stringify(edit)),next=JSON.parse(replaced);chosen[0].text=edit;
    need(JSON.stringify(next)===JSON.stringify(o),'SHAPE_CHANGED');return en.encode(replaced);
  }
  return Object.freeze({
    async bind(grant){
      need(!pending&&!token&&grant?.scope?.trim()===scope&&/^\S+$/.test(grant.access_token??''),'SCOPE_OR_STATE');
      pending=true;token=grant.access_token;
      try{await assertApprovedPin();const r=await yes(api+'about?fields=user(emailAddress,permissionId)'),u=(await r.json()).user;
        need(u?.emailAddress?.toLowerCase()===email&&typeof u.permissionId==='string'&&u.permissionId,'WRONG_TEST_ACCOUNT');ownerPermissionId=u.permissionId;
      }catch(e){token=undefined;throw e;}finally{pending=false;}
    },
    async inspect(){
      need(token&&!used&&!pending,'STATE');pending=true;
      try{
        const f=await stable(),original=JSON.parse(de.decode(f.bytes)),body=mutate(f.bytes),seed=f.m.sha256Checksum;
        need(f.m.appProperties.digest===seed,'MARKER_DIGEST_MISMATCH');
        const png=Uint8Array.from(atob(original.board.assets.z01image.split(',')[1]),c=>c.charCodeAt(0));
        const pngHash=await sha(png),shape={format:'holst-board',version:2,items:2,inlinePng:1};
        inspected={sig:sig(f.m,f.e),parent:f.m.parents[0],body,seed,boardTitle:original.board.name,shape,pngHash,revisionId:f.m.headRevisionId};
        const {boardTitle,revisionId}=inspected;
        return {seed,boardTitle,revisionId,shape,pngHash,parents:[...f.m.parents]};
      }finally{pending=false;}
    },
    review(){
      need(token&&inspected&&!used&&!pending&&idOK(inspected.parent)&&seedSha===inspected.seed,'PINNED_SEED_REQUIRED');
      reviewed=inspected;
      return {before:old,after:edit,boardTitle:reviewed.boardTitle,seed:reviewed.seed,shape:reviewed.shape};
    },
    async commit(){
      need(token&&reviewed&&!used&&!pending&&storage&&locks?.request,'ONE_USE_REQUIRED');
      pending=true;used=true;
      try{return await locks.request(reserve,{ifAvailable:true},async lock=>{
        need(lock&&!storage.getItem(reserve),'ATTEMPT_ALREADY_RESERVED');
        const f=await stable();need(sig(f.m,f.e)===reviewed.sig,'REVIEW_STALE');
        const target=await sha(reviewed.body);
        const hold=JSON.stringify({seed:reviewed.seed,target,e:f.e});storage.setItem(reserve,hold);
        need(storage.getItem(reserve)===hold,'RESERVATION_FAILED');
        let r;
        try{r=await pull('https://www.googleapis.com/upload/drive/v3/files/'+fileId+'?uploadType=media&fields='+encodeURIComponent(fields),{method:'PATCH',headers:{'Content-Type':'application/json',...(f.e?{'If-Match':f.e}:{})},body:reviewed.body});
          if(r.status===412&&!r.redirected)return {status:'CONFLICT_NOT_WRITTEN'};
          need(r.ok&&!r.redirected,'WRITE_UNCERTAIN');
          const out=await r.json();check(out);need(out.parents[0]===reviewed.parent,'RECEIPT_PARENT');
          need(BigInt(out.version)>BigInt(f.m.version)&&out.headRevisionId!==f.m.headRevisionId&&out.sha256Checksum===target,'RECEIPT');
          const cold=await stable();
          need((!f.e||cold.e!==f.e)&&sig(cold.m,cold.e)===sig(out,cold.e)&&cold.m.sha256Checksum===target,'COLD_RECEIPT');
          return {status:'Z01_SAME_FILE_REOPENED',revisionId:cold.m.headRevisionId,sha256:target,pngSha256:reviewed.pngHash,text:edit};
        }catch{return {status:'UNKNOWN_DO_NOT_RETRY'};}
      });}finally{pending=false;}
    }
  });
}

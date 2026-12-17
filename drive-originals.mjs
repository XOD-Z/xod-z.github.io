export const READ_SCOPE='https://www.googleapis.com/auth/drive.readonly';
const API='https://www.googleapis.com/drive/v3/', FOLDER='application/vnd.google-apps.folder';
const ID=/^[A-Za-z0-9_-]{10,128}$/, SHA=/^[a-f0-9]{64}$/;
const CAP=64*1024*1024, MAX_FILES=3000, MAX_ASSETS=300;
const META='id,name,mimeType,parents,trashed,version,headRevisionId,size,sha256Checksum,capabilities(canDownload)';
const PROPS=new Set(['whim','mk222','ly222','font213','fsm','rt221','bf','ctx216','paths223','po223']);
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const own=(obj,key)=>Object.hasOwn(obj,key);
const dict=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const need=(p,code)=>{if(!p)throw Error(code)};
export function folderId(value){
  const s=String(value??'').trim();
  if(ID.test(s))return s;
  let u;try{u=new URL(s)}catch{}
  const m=u?.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{10,128})\/?$/);
  need(u?.origin==='https://drive.google.com'&&!u.username&&!u.password&&m,'FOLDER_LINK');
  return m[1];
}
const sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(n=>n.toString(16).padStart(2,'0')).join('');
const base64=b=>{let str='';for(let i=0;i<b.length;i+=8192)str+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(str)};
const NO_KEYS=new Set(['__proto__','prototype','constructor']);
export function groupPaths(m){
  need(m?.format==='holst-meta'&&m.kind==='org'&&m.version===1&&dict(m.data),'GROUP_FORMAT');
  const {groups,bm,deleted}=m.data;
  need(Array.isArray(groups)&&groups.length<=2000&&dict(bm)&&Array.isArray(deleted)&&deleted.every(x=>typeof x==='string'),'GROUP_SHAPE');
  const all=new Map(), removed=new Set(deleted);
  for(const g of groups){
    need(dict(g)&&typeof g.id==='string'&&g.id.length>0&&g.id.length<=128&&!all.has(g.id)&&
      typeof g.name==='string'&&g.name.length<=250&&typeof g.parent==='string','GROUP_ID');
    all.set(g.id,g);
  }
  const cache=new Map();
  function path(k,seen=new Set()){
    if(!k||removed.has(k))return [];
    if(cache.has(k))return cache.get(k);
    need(all.has(k)&&!seen.has(k)&&seen.size<32,'GROUP_TREE');
    const g=all.get(k);seen.add(k);
    const result=[...path(g.parent,seen),g.name];cache.set(k,result);return result;
  }
  for(const g of all.values())path(g.id);
  const mapped=new Map();
  for(const [id,slot] of Object.entries(bm)){
    if(!dict(slot)||typeof slot.g!=='string'||!all.has(slot.g)||removed.has(slot.g))continue;
    mapped.set(id,path(slot.g).join(' / '));
  }
  return mapped;
}
function parse(bytes){
  const d=JSON.parse(dec.decode(bytes),(k,v)=>{need(!NO_KEYS.has(k),'RESERVED_KEY');return v});
  return d;
}
function safeURL(s){
  if(!s)return true;
  if(typeof s!=='string')return false;
  try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}
}
const active=new Set(['html','embed','web','code']);
const passive=new Set(['image/png','image/jpeg','image/webp','image/gif','image/avif','application/pdf','text/plain']);
const readyMime=s=>String(s??'').split(';')[0].trim().toLowerCase();
function copyMap(v){return Object.fromEntries(Object.entries(v??{}))}
function safeBoard(raw, boundAs, filename){
  need(raw?.format==='holst-board'&&[2,4].includes(raw.version)&&dict(raw.board),'BOARD_FORMAT');
  const o=raw.board;
  need(typeof o.name==='string'&&o.name.length<=1000&&Array.isArray(o.items)&&o.items.length<=100000,'BOARD_MODEL');
  need(raw.version!==4||typeof boundAs==='string'&&o.id===boundAs,'BOARD_ID_MISMATCH');
  const ids=new Set();
  for(const i of o.items){
    need(dict(i)&&typeof i.id==='string'&&i.id.length>0&&i.id.length<257&&typeof i.type==='string'&&!ids.has(i.id),'ITEM_ID');
    ids.add(i.id);
    if(i.asset!=null&&!(i.type==='embed'&&i.asset===''))need(typeof i.asset==='string'&&/^[A-Za-z0-9_.-]{1,150}$/.test(i.asset)&&!NO_KEYS.has(i.asset),'ASSET_KEY');
    // Original bytes are never altered; a materialized viewing copy blocks live web/HTML on load.
    if(i.type==='embed'&&!i.asset){
      need([i.url,i.src,i.thumb].every(safeURL),'EMBED_URL');
    }
  }
  const attachmentKeys=[...new Set(o.items.map(x=>x.asset).filter(Boolean))];
  const prop=o.props??{};need(dict(prop)&&Object.keys(prop).every(k=>PROPS.has(k)),'UNSUPPORTED_BOARD_PROPERTIES');
  const files=o.assetFiles??{};need(dict(files),'ASSET_MAP');
  if(raw.version===4){
    need(attachmentKeys.every(k=>own(files,k)&&ID.test(files[k])),'MISSING_ASSET_BINDING');
  }else{need(dict(o.assets??{})&&attachmentKeys.every(k=>typeof o.assets[k]==='string'&&o.assets[k]),'MISSING_INLINE_ASSET');}
  return {o,attachmentKeys,prop,files,filename,v:raw.version};
}
export function createReader(grant,{fetcher=fetch,hash=sha}={}){
  need(grant?.scope?.trim()===READ_SCOPE&&typeof grant.access_token==='string'&&/^[^\s\x00-\x1f\x7f]+$/.test(grant.access_token),'EXACT_READONLY_SCOPE');
  let token=grant.access_token, folder, assets, boards=new Map(), enumerated=[], pending=false;
  const req=async path=>{
    need(token,'SESSION_END');
    const endpoint=new URL(path,API);need(endpoint.origin==='https://www.googleapis.com'&&endpoint.pathname.startsWith('/drive/v3/')&&!endpoint.hash,'ENDPOINT');
    const r=await fetcher(endpoint.href,{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
      headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(18000)});
    need(r.ok&&!r.redirected,'DRIVE_HTTP_'+r.status);return r;
  };
  async function bytes(r,max){
    const rd=r.body?.getReader();need(rd,'EMPTY_BODY');const chunks=[];let len=0;
    try{while(true){const x=await rd.read();if(x.done)break;if(!x.value)continue;len+=x.value.length;if(len>max){await rd.cancel();throw Error('SIZE_LIMIT')}chunks.push(x.value)}}finally{rd.releaseLock()}
    const all=new Uint8Array(len);let at=0;for(const q of chunks){all.set(q,at);at+=q.length}return all;
  }
  const json=async path=>parse(await bytes(await req(path),4194304));
  const meta=id=>{need(ID.test(id),'FILE_ID');return json('files/'+id+'?'+new URLSearchParams({fields:META}));};
  async function list(p){
    need(ID.test(p),'FOLDER');const all=[],seen=new Set();let page='';
    for(let i=0;i<20;i++){
      const qs=new URLSearchParams({q:"'"+p+"' in parents and trashed=false",fields:'nextPageToken,incompleteSearch,files('+META+')',pageSize:'500'});
      if(page)qs.set('pageToken',page);
      const j=await json('files?'+qs);need(!j.incompleteSearch&&Array.isArray(j.files),'INCOMPLETE_FOLDER_LIST');
      for(const f of j.files){
        need(ID.test(f.id)&&!seen.has(f.id)&&Array.isArray(f.parents)&&f.parents.includes(p)&&f.trashed!==true,'FOLDER_MEMBERSHIP');
        all.push(f);seen.add(f.id);
      }
      need(all.length<=MAX_FILES,'FOLDER_TOO_LARGE');
      if(!j.nextPageToken)return all;
      need(typeof j.nextPageToken==='string'&&j.nextPageToken!==page,'PAGE_TOKEN');page=j.nextPageToken;
    }
    throw Error('TOO_MANY_PAGES');
  }
  function sig(m,id,parent){
    need(m.id===id&&Array.isArray(m.parents)&&m.parents.length===1&&m.parents[0]===parent&&m.trashed===false&&m.capabilities?.canDownload!==false,'FILE_BINDING');
    need(typeof m.name==='string'&&/^\d{1,10}$/.test(m.size)&&Number(m.size)>0&&Number(m.size)<=CAP&&SHA.test(m.sha256Checksum)&&/^\d{1,30}$/.test(m.version??''),'NO_VERIFIED_REVISION');
    return JSON.stringify([m.name,m.mimeType,String(m.size),m.sha256Checksum,String(m.version),m.headRevisionId??null]);
  }
  async function stable(id,parent,validate=()=>{}){
    const a=await meta(id), p=sig(a,id,parent);validate(a);
    const body=await bytes(await req('files/'+id+'?alt=media'),Number(a.size));
    need(body.length===Number(a.size)&&await hash(body)===a.sha256Checksum,'BYTES_CHANGED');
    need(sig(await meta(id),id,parent)===p,'REVISION_CHANGED');return {a,body,sig:p};
  }
  const only=async f=>{need(!pending,'READ_BUSY');pending=true;try{return await f()}finally{pending=false}};
  return Object.freeze({
    async account(){const j=await json('about?fields=user(emailAddress)');need(typeof j.user?.emailAddress==='string','ACCOUNT');return j.user.emailAddress.toLowerCase()},
    async root(input){return only(async()=>{
      const id=folderId(input);folder=undefined;assets=undefined;boards.clear();
      const m=await meta(id);need(m.id===id&&m.mimeType===FOLDER&&m.trashed===false&&m.name==='Холст','NOT_HOLST_FOLDER');
      const inventory=await list(id), tmp=new Map(), labels=new Set();
      const assetDirs=inventory.filter(x=>x.name==='Файлы досок'&&x.mimeType===FOLDER);
      need(assetDirs.length<=1,'AMBIGUOUS_ASSET_FOLDER');assets=assetDirs[0]?.id;
      const or=inventory.filter(x=>x.name==='Холст · Группы досок.holst-meta.json'&&x.mimeType!==FOLDER);
      const duplicates=new Set();
      for(const o of inventory){
        const g=String(o.name??'').match(/^(.*?)\s+\[([A-Za-z0-9_-]{1,128})\]\.holst\.json$/i);
        if(!g||o.mimeType===FOLDER)continue;
        if(labels.has(g[2]))duplicates.add(g[2]);labels.add(g[2]);
        tmp.set(o.id,{id:o.id,label:g[1],bid:g[2],version:o.version??null,sha256:o.sha256Checksum??null});
      }
      folder=id;boards=new Map([...tmp].filter(([,o])=>!duplicates.has(o.bid)));enumerated=[...boards.values()];
      let mapping=new Map(), groupState=or.length>1?'ambiguous':'absent';
      if(or.length===1){
        try{const g=await stable(or[0].id,id,a=>need(a.name==='Холст · Группы досок.holst-meta.json'&&readyMime(a.mimeType)==='application/json','GROUP_FILE'));
          mapping=groupPaths(parse(g.body));groupState='read';
        }catch{groupState='unverified';}
      }
      return {boards:enumerated.map(({id,label,bid})=>mapping.has(bid)?{id,label,group:mapping.get(bid)}:{id,label}),duplicates:duplicates.size,groups:groupState,attachments:!!assets};
    })},
    async open(id){return only(async()=>{
      const b=boards.get(id);need(folder&&b,'NOT_IN_SELECTION');
      const f=await stable(id,folder,a=>{need(/\.holst\.json$/i.test(a.name)&&['application/json','application/octet-stream','text/plain'].includes(readyMime(a.mimeType)),'BOARD_MIME');if(b.version!==null)need(String(a.version)===String(b.version),'LIST_CHANGED');if(b.sha256!==null)need(a.sha256Checksum===b.sha256,'LIST_CHANGED')});
      const x=safeBoard(parse(f.body),b.bid,f.a.name);
      need(x.attachmentKeys.length<=MAX_ASSETS,'TOO_MANY_ASSETS');
      const out={}, sigs=new Map(), restored=new Map();let bytesTotal=f.body.length;
      for(const k of x.attachmentKeys){
        if(x.v===2){
          const val=x.o.assets[k];bytesTotal+=enc.encode(val).length;need(bytesTotal<=CAP,'TOTAL_SIZE');
          if(/^data:(image\/(?:png|jpeg|webp|gif|avif)|application\/pdf|text\/plain);base64,[A-Za-z0-9+/=]+$/i.test(val)){out[k]=val;restored.set(k,{mime:readyMime(val.slice(5,val.indexOf(';')))});}
          else{const raw=enc.encode(val);out[k]='data:text/plain;base64,'+base64(raw);restored.set(k,{mime:'text/html'});}
          continue;
        }
        need(assets,'MISSING_ASSET_FOLDER');const fid=x.files[k];
        const t=await stable(fid,assets,a=>{const mime=readyMime(a.mimeType);need(passive.has(mime)||mime==='text/html','UNSUPPORTED_ASSET_MIME');need(Number(a.size)+bytesTotal<=CAP,'TOTAL_SIZE');});
        bytesTotal+=t.body.length;
        const mime=readyMime(t.a.mimeType);sigs.set(fid,t.sig);
        // HTML is kept as plain downloadable bytes, never evaluated in XOD-Z.
        out[k]='data:'+(mime==='text/html'?'text/plain':mime)+';base64,'+base64(t.body);
        restored.set(k,{mime});
      }
      for(const [fid,pin] of sigs)need(sig(await meta(fid),fid,assets)===pin,'ASSET_CHANGED');
      need(sig(await meta(id),id,folder)===f.sig,'BOARD_CHANGED');
      let shielded=0;
      const items=x.o.items.map(i=>{
        const mime=restored.get(i.asset)?.mime;
        if(i.type==='embed'||i.type==='file'||mime==='text/html'||(i.type==='image'&&mime&&!mime.startsWith('image/'))){
          if(i.type==='embed'||mime==='text/html')shielded++;
          if(i.asset){
            let n=String(i.fname??i.title??i.name??'Вложение');
            if(mime==='text/html')n+='.txt';
            return {id:i.id,type:'file',title:n,fname:n,fid:'zro-'+i.id,asset:i.asset,fmime:mime==='text/html'?'text/plain':mime??'application/octet-stream',fview:'local',x:i.x,y:i.y,w:i.w,h:i.h};
          }
          return {id:i.id,type:'text',text:String(i.title??'Внешнее вложение отключено'),x:i.x,y:i.y,w:i.w,h:i.h};
        }
        return structuredClone(i);
      });
      return {data:{format:'holst-board',version:2,board:{name:x.o.name,items,assets:out,view:x.o.view,props:copyMap(x.prop)}},count:items.length,attachments:x.attachmentKeys.length,shielded};
    })},
    close(){token=undefined;boards.clear();folder=undefined;assets=undefined;enumerated=[];}
  });
}

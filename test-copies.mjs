export const scope='https://www.googleapis.com/auth/drive.file';
const api='https://www.googleapis.com/drive/v3/';
const marker='xod-z-test-r1';
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export function makeTestCopies(expected,net=fetch,hash=sha){
 expected=expected?.trim().toLowerCase();
 if(!expected||!/^\S+@\S+\.\S+$/.test(expected))throw Error('TEST_EMAIL_REQUIRED');
 let at, used=false, pending=false;
 const requests=async (u,options={})=>{
  const r=await net(u,{credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',...options,
    headers:{...options.headers,authorization:'Bearer '+at},signal:AbortSignal.timeout(12000)});
  if(!r.ok||r.redirected)throw Error('GOOGLE_'+r.status);
  return r;
 };
 return Object.freeze({
  async bind(t){
   if(pending||at)throw Error('SESSION_ALREADY_BOUND');pending=true;
   if(t?.scope?.trim()!==scope||typeof t.access_token!=='string'||!/^\S+$/.test(t.access_token))throw Error('SCOPE');
   at=t.access_token;
   try{
    const a=await (await requests(api+'about?fields=user(emailAddress)')).json();
    if(expected!==a.user?.emailAddress?.trim().toLowerCase())throw Error('WRONG_ACCOUNT');
   }catch(e){at=undefined;throw e}finally{pending=false}
  },
  async save(bytes){
   if(!at||pending||used)throw Error('FRESH_TEST_SESSION_REQUIRED');
   if(!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>8000000)throw Error('SIZE');
   used=true;
   const digest=await hash(bytes), boundary='xod_'+crypto.randomUUID();
   const data={name:'XOD-Z TEST '+new Date().toISOString()+'.holst.json',mimeType:'application/json',appProperties:{kind:marker,digest}};
   const blob=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(data),'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',bytes,'\r\n--'+boundary+'--\r\n']);
   const m=await (await requests('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,appProperties',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:blob})).json();
   if(!/^[A-Za-z0-9_-]{12,128}$/.test(m.id??'')||m.appProperties?.kind!==marker||m.appProperties?.digest!==digest)throw Error('UNKNOWN_SAVE_DO_NOT_REPEAT');
   return m.id;
  },
  async read(id){
   if(!at||pending||!/^[A-Za-z0-9_-]{12,128}$/.test(id))throw Error('TEST_FILE_ID');
   const u=api+'files/'+id;
   const m=await (await requests(u+'?fields=id,name,mimeType,appProperties,trashed,size')).json();
   if(m.id!==id||m.trashed!==false||m.mimeType!=='application/json'||!m.name?.startsWith('XOD-Z TEST ')||m.appProperties?.kind!==marker||
    !/^[a-f0-9]{64}$/.test(m.appProperties?.digest??'')||!/^\d{1,7}$/.test(m.size??'')||Number(m.size)>8000000)throw Error('NOT_TEST_COPY');
   const reader=(await requests(u+'?alt=media')).body?.getReader();if(!reader)throw Error('SIZE');
   const out=new Uint8Array(Number(m.size));let n=0;
   try{while(true){const {value,done}=await reader.read();if(done)break;if(n+value.length>out.length){await reader.cancel();throw Error('SIZE')};out.set(value,n);n+=value.length}}
   finally{reader.releaseLock()}
   if(n!==out.length||await hash(out)!==m.appProperties.digest)throw Error('HASH');
   return out;
  }
 });
}

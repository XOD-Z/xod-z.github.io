// Cloud group controller. No Store/S.index/legacy Drive references.
export function createCloudParent({makeReader,projectBoard,openCloudReadOnly,closeCloudReadOnly,changed=()=>{},progressChanged}){
  let generation=0, listRevision=0, session, provisional, rows=new Map(), operation, opened;
  const state=()=>({phase:operation?.phase??(session?'connected':'off'),rows:[...rows].map(([key,{label,group}])=>({key,label,group})),active:opened?.key??null,downloads:opened?.files.map(({name},n)=>({name,n}))??[],progress:operation?.progress??null});
  const WORD='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const suffixes=new Map([[WORD,'.docx'],['application/pdf','.pdf'],['text/plain','.txt']]);
  const validDownload=f=>suffixes.has(f?.mime)&&typeof f.name==='string'&&f.name.length<=250&&f.name.toLowerCase().endsWith(suffixes.get(f.mime))&&!/[\x00-\x1f\x7f<>:"/\\|?*]/.test(f.name)&&f.bytes instanceof Uint8Array&&f.bytes.byteLength>0;
  const emit=()=>{try{changed(state())}catch{}};
  function dropViewer(){
    const hadViewer=opened!==undefined||operation?.phase==='open';
    opened=undefined;
    if(hadViewer)try{closeCloudReadOnly?.()}catch{}
  }
  function disconnect(){
    generation++;
    dropViewer();
    operation?.abort.abort();
    operation=undefined;
    session?.close();provisional?.close();
    session=undefined;provisional=undefined;
    rows=new Map();
    emit();
  }
  const live=op=>generation===op.generation&&operation===op&&!op.abort.signal.aborted;
  const start=(phase)=>{
    if(operation)throw Error('READ_BUSY');
    const op={phase,generation,abort:new AbortController()};
    operation=op;emit();
    return op;
  };
  const finish=op=>{if(live(op)){operation=undefined;emit();}};
  return {
    state,disconnect,
    dismiss(){if(operation||!opened)return false;dropViewer();emit();return true;},
    download(key,n){
      if(!session||!opened||opened.key!==key||operation||!Number.isSafeInteger(n))return null;
      const f=opened.files[n];
      return f?{name:f.name,bytes:f.bytes}:null;
    },
    async connect(grant,email){
      if(session)throw Error('ALREADY_CONNECTED');
      const op=start('connect');let reader;
      try{
        reader=makeReader(grant);provisional=reader;
        if(await reader.account()!==email)throw Error('WRONG_ACCOUNT');
        if(!live(op))return false;
        session=reader;provisional=undefined;reader=undefined;return true;
      }catch(e){if(!live(op))return false;throw e;}
      finally{if(provisional===reader)provisional=undefined;reader?.close();finish(op);}
    },
    async list(folder){
      if(!session)throw Error('SESSION_END');
      if(operation)throw Error('READ_BUSY');
      dropViewer();rows=new Map();
      const op=start('list'), used=session, revision=++listRevision;
      try{
        const result=await used.root(folder);
        if(!live(op))return false;
        const next=new Map();
        for(const [n,row] of result.boards.entries()){
          if(typeof row.id!=='string'||typeof row.label!=='string')throw Error('CLOUD_LIST');
          const key='cloud-'+op.generation+'-'+revision+'-'+n;
          next.set(key,{id:row.id,label:row.label,group:typeof row.group==='string'?row.group:''});
        }
        rows=next;
        return {count:next.size,duplicates:result.duplicates??0};
      }catch(e){if(!live(op))return false;throw e;}
      finally{finish(op);}
    },
    async open(key){
      if(!session)throw Error('SESSION_END');
      if(operation)throw Error('READ_BUSY');
      const row=rows.get(key);
      if(!row)throw Error('NOT_IN_SELECTION');
      if(typeof projectBoard!=='function'||typeof openCloudReadOnly!=='function')throw Error('VIEWER_UNAVAILABLE');
      dropViewer();
      const op=start('open'), used=session;
      try{
        const res=await used.open(row.id,progress=>{
          if(!live(op))return;
          op.progress={phase:progress.phase,done:progress.done,total:progress.total};
          if(typeof progressChanged==='function'){try{progressChanged(op.progress)}catch{}}else emit();
        });
        if(!live(op))return false;
        const files=res.downloadOnly??[];
        if(!Array.isArray(files)||!files.every(validDownload))throw Error('UNVERIFIED_DOWNLOAD');
        const board=projectBoard(res.data?.board);
        if(!board||!Array.isArray(board.items)||typeof board.name!=='string')throw Error('CLOUD_VIEW_MODEL');
        const counts={items:res.count,attachments:res.attachments,shielded:res.shielded};
        if(Object.values(counts).some(x=>!Number.isSafeInteger(x)||x<0))throw Error('CLOUD_VIEW_MODEL');
        if(!live(op))return false;
        if(await openCloudReadOnly({board,counts},{signal:op.abort.signal})===false)throw Error('VIEWER_UNAVAILABLE');
        if(!live(op))return false;
        opened={key,id:row.id,files};
        return true;
      }catch(e){if(!live(op))return false;dropViewer();throw e;}
      finally{finish(op);}
    }
  };
}

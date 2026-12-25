(() => {
  const configKey='finances-cloud-v1',baseKey='finances-sync-base-v1';
  const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch{return null;}};
  const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
  const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const meaningful=d=>validData(d)&&(d.initial!==0||d.reserve!==0||d.transactions.length>0||!!d.plan);
  let config=read(configKey),base=read(baseKey),busy=false,again=false,sendRequested=false;
  function normalize(d){
    if(!d)return null;
    const out=clone(d),seen=new Map();
    out.transactions=out.transactions.map(t=>{
      if(t.id)return t;
      const signature=JSON.stringify([t.type,t.category,t.amount,t.date,t.note||'']);
      const n=seen.get(signature)||0;seen.set(signature,n+1);
      return {...t,id:'legacy:'+encodeURIComponent(signature)+':'+n};
    });
    return out;
  }
  function merge(b,l,r){
    b=normalize(b);l=normalize(l);r=normalize(r);
    if(!r)return l;
    if(!l)return r;
    if(!b&&!meaningful(l))return r;
    if(!b&&!meaningful(r))return l;
    let conflict=false,preferLocal=false;
    const pick=(old,local,remote)=>{
      if(equal(local,remote))return local;
      if(b&&equal(local,old))return remote;
      if(b&&equal(remote,old))return local;
      if(!b&&local===undefined)return remote;
      if(!b&&remote===undefined)return local;
      conflict=true;return remote;
    };
    const fields=['initial','reserve','plan','details'],out={};
    const conflicts=[];
    const choose=(label,old,local,remote)=>{
      conflict=false;const value=pick(old,local,remote);
      if(conflict)conflicts.push({label,local,remote});
      return value;
    };
    for(const k of fields)out[k]=choose(k,b?.[k],l[k],r[k]);
    const maps=[b,l,r].map(d=>new Map((d?.transactions||[]).map(t=>[t.id,t])));
    const ids=new Set(maps.flatMap(m=>Array.from(m.keys())));
    const tx=new Map();
    for(const id of ids){
      const [old,local,remote]=maps.map(m=>m.get(id));
      const value=choose('операция',old,local,remote);
      tx.set(id,value);
    }
    if(conflicts.length){
      if(document.hidden)throw Error('Откройте страницу для разрешения конфликта.');
      preferLocal=confirm('Данные изменены на двух устройствах. Использовать значения этого устройства для конфликтующих полей? Отмена выберет облачные значения.');
      if(preferLocal){
        for(const k of fields)if(conflicts.some(c=>c.label===k))out[k]=l[k];
        for(const id of ids){
          const old=maps[0].get(id),local=maps[1].get(id),remote=maps[2].get(id);
          if(!equal(local,remote)&&(!b||( !equal(local,old)&&!equal(remote,old))))tx.set(id,local);
        }
      }
    }
    out.transactions=Array.from(tx.values()).filter(Boolean).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||a.id.localeCompare(b.id));
    for(const k of fields)if(out[k]===undefined)delete out[k];
    return out;
  }
  function setData(d){
    if(!validData(d))throw Error('Некорректная копия.');
    data=d;save(key,data);render();
  }
  function setBase(s){base={version:s.version,data:normalize(s.data)};save(baseKey,base);}
  function status(s){$('cloudStatus').textContent=s;}
  async function request(path,method='GET',body){
    const url=config.url.replace(/\/backup$/,path);
    const r=await fetch(url,{method,cache:'no-store',headers:{Authorization:'Bearer '+config.key,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    if(r.status===409)return {conflict:true,state:await r.json()};
    if(!r.ok)throw Error('Облако недоступно. Данные остались на устройстве.');
    return r.json();
  }
  async function synchronize(){
    if(!config||busy)return;
    busy=true;
    try{
      for(let attempt=0;attempt<5;attempt++){
        const remote=await request('/sync');
        const local=normalize(data);
        const merged=merge(base?.data||null,local,remote.data);
        if(!meaningful(merged)){
          setBase(remote);status('Подключено. Ожидаются данные для синхронизации.');break;
        }
        let result=remote;
        if(!equal(normalize(remote.data),merged)){
          result=await request('/sync','POST',{version:remote.version,data:merged});
          if(result.conflict)continue;
        }
        const current=normalize(data);
        const changed=!equal(current,local);
        const finalData=changed?merge(local,current,result.data):normalize(result.data);
        setData(finalData);setBase(result);
        status('Синхронизировано. '+new Date().toLocaleTimeString('ru-RU'));
        if(changed){again=true;continue;}
        if(sendRequested){
          sendRequested=false;
          await request('/backup','POST',data);
          status('Копия отправлена в Telegram.');
        }
        break;
      }
    }catch(e){status(e.message||'Нет связи с облаком. Повторим автоматически.');}
    finally{busy=false;if(again){again=false;setTimeout(synchronize,100);}}
  }
  function queue(sendNow=false){if(sendNow)sendRequested=true;if(busy){again=true;return Promise.resolve();}return synchronize();}
  window.financeSync={queue};
  function connect(c){
    const u=new URL(c.url);
    if(u.origin!=='https://my-finances-backup.stasko-27-01-2005.workers.dev'||u.pathname!=='/backup'||u.search||u.hash||typeof c.key!=='string'||!c.key)throw Error();
    if(!config||config.url!==u.href||config.key!==c.key){base=null;localStorage.removeItem(baseKey);}
    config={url:u.href,key:c.key};save(configKey,config);
    $('workerUrl').value=config.url;$('appKey').value=config.key;
  }
  function encode(v){const a=new TextEncoder().encode(JSON.stringify(v));let s='';for(const n of a)s+=String.fromCharCode(n);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
  function decode(s){return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));}
  const syncButton=document.createElement('button');syncButton.type='button';syncButton.className='full';syncButton.textContent='Синхронизировать сейчас';
  $('sendTest').parentElement.before(syncButton);syncButton.onclick=()=>queue();
  $('cloudForm').onsubmit=e=>{
    e.preventDefault();
    try{
      if(!confirm('Подключить синхронизацию с вашим облаком?'))return;
      connect({url:$('workerUrl').value,key:$('appKey').value.trim()});queue();
    }catch{status('Проверьте адрес и ключ подключения.');}
  };
  $('sendTest').onclick=()=>{if(!config){status('Сначала подключите облако.');return;}queue(true);};
  $('disconnect').onclick=()=>{
    config=null;base=null;localStorage.removeItem(configKey);localStorage.removeItem(baseKey);
    $('workerUrl').value='';$('appKey').value='';status('Подключение отключено на этом устройстве.');
  };
  $('showQr').onclick=()=>{
    if(!config){status('Сначала подключите облако.');return;}
    try{
      const url=location.origin+location.pathname+'?v=9#connect='+encode(config);
      const qr=qrcode(0,'M');qr.addData(url,'Byte');qr.make();
      $('qrImage').innerHTML=qr.createSvgTag(5,16,'Код подключения');$('qrArea').hidden=false;
    }catch{status('Не удалось создать QR.');}
  };
  $('hideQr').onclick=()=>{$('qrArea').hidden=true;$('qrImage').replaceChildren();};
  if(location.hash.startsWith('#connect=')){
    const encoded=location.hash.slice(9);history.replaceState(null,'',location.pathname+location.search);
    try{
      const c=decode(encoded);
      if(confirm('Подключить синхронизацию с вашим облаком?')){
        connect(c);
        if(c.data&&validData(c.data)&&!meaningful(data))setData(c.data);
      }
    }catch{status('Код подключения не распознан.');}
  }
  if(config){
    $('workerUrl').value=config.url;$('appKey').value=config.key;
    status('Проверяем синхронизацию…');queue();
  }
  setInterval(()=>{if(!document.hidden&&navigator.onLine)queue();},3000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue();});
  window.addEventListener('online',()=>queue());
})();

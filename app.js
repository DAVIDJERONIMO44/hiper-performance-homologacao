// HIPER PERFORMANCE 1.5.1 — public application. No copyrighted program content is embedded here.
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TYPES = ['total', 'por halter', 'por lado', 'peso corporal'];
const letter = number => 'ABCD'[number % 4];
const phase = number => Math.floor(number / 20) + 1;
const week = number => Math.floor(number / 5) + 1;
const localDate = () => { const now = new Date(); return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-'); };
const groups = {A:'Peito, Ombro e Tríceps',B:'Pernas',C:'Costas e Bíceps',D:'Ombros, Femorais e Panturrilha'};
const storeName = 'hiper-performance-homologacao';
const db = await new Promise((resolve,reject) => {
  const request = indexedDB.open(storeName, 2);
  request.onupgradeneeded = () => {
    const database = request.result;
    if (!database.objectStoreNames.contains('state')) database.createObjectStore('state');
    if (!database.objectStoreNames.contains('programs')) database.createObjectStore('programs');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
function dbRead(store, key) {
  return new Promise((resolve,reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function writeAtomically(entries) {
  return new Promise((resolve,reject) => {
    const stores = [...new Set(entries.map(e => e.store))];
    const transaction = db.transaction(stores, 'readwrite');
    entries.forEach(({store,key,value}) => transaction.objectStore(store).put(structuredClone(value),key));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || Error('Falha no banco'));
    transaction.onabort = () => reject(transaction.error || Error('Transação cancelada'));
  });
}
const initialState = () => ({version:1,start:'',sessions:[],active:null,rest:90});
let state = await dbRead('state','main') || initialState();
let program = await dbRead('programs','private') || null;
let activeTab='Início';
let saveQueue=Promise.resolve();
const main=$('#main');
function queueWrite(entries) {
  const snapshots=entries.map(item=>({...item,value:structuredClone(item.value)}));
  const pending=saveQueue.then(()=>writeAtomically(snapshots));
  saveQueue=pending.catch(error=>{console.error('Falha ao salvar:',error);showStorageError();});
  return pending;
}
function persist(){return queueWrite([{store:'state',key:'main',value:state}]);}
function showStorageError(){let notice=$('#storage-error');if(notice)return;notice=document.createElement('aside');notice.id='storage-error';notice.className='notice';notice.setAttribute('role','alert');notice.textContent='Falha ao salvar localmente. Confira o espaço disponível e faça um backup.';document.body.prepend(notice);}
function isObject(x){return !!x && typeof x === 'object' && !Array.isArray(x);}
function checkProgram(p) {
  if (!isObject(p) || !Array.isArray(p.phases) || p.phases.length !== 4) throw Error('O programa precisa conter quatro fases.');
  const counts=[8,6,7,7];
  p.phases.forEach((ph,i)=>{
    if (ph.id !== i+1 || typeof ph.validated!=='boolean' || !isObject(ph.workouts)) throw Error('Fase inválida: '+(i+1));
    const letters=Object.keys(ph.workouts);
    if (letters.some(l=>!['A','B','C','D'].includes(l))) throw Error('Nome de ficha inválido.');
    if (ph.validated && letters.length !== 4) throw Error('A fase validada precisa conter A, B, C e D.');
    if (i===0 && !ph.validated) throw Error('A Fase 01 precisa estar validada.');
    for (const [code,exercises] of Object.entries(ph.workouts)) {
      if (!Array.isArray(exercises) || !exercises.length || exercises.length>60) throw Error('Ficha vazia/inválida: '+code);
      if (i<2 && exercises.length!==counts['ABCD'.indexOf(code)]) throw Error('A fase '+(i+1)+' está incompleta.');
      exercises.forEach(ex=>{
        if (!isObject(ex) || typeof ex.name!=='string' || !ex.name.trim() || ex.name.length>300 || !Number.isInteger(ex.page) || ex.page<1 || ex.page>10000 || !Array.isArray(ex.equipment) || !ex.equipment.length || ex.equipment.some(x=>typeof x!=='string'||!x.trim()||x.length>100) || !Array.isArray(ex.sets) || !ex.sets.length || ex.sets.length>50) throw Error('Prescrição de exercício inválida.');
        if (ex.video !== undefined && ex.video !== '' && (!isValidVideo(ex.video))) throw Error('Link de vídeo inválido.');
        ex.sets.forEach(s=>{
          if (!isObject(s)||typeof s.type!=='string'||!s.type.trim()||s.type.length>120||typeof s.reps!=='string'||s.reps.length>120||!Array.isArray(s.blocks||[])) throw Error('Série inválida.');
          if (s.rest!==null && s.rest!==undefined && (!Number.isFinite(s.rest)||s.rest<0||s.rest>3600))throw Error('Descanso inválido.');
          if ((s.blocks||[]).some(b=>!isObject(b)||typeof b.reps!=='string')) throw Error('Bloco avançado inválido.');
        });
      });
    }
  });
  return p;
}
function isValidVideo(value){try{const u=new URL(value);return u.protocol==='https:' && ['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtu.be'].includes(u.hostname);}catch{return false;}}
function parsePrivateFile(doc) {
  if (!isObject(doc)||doc.format!=='hiper-performance-private-program'||doc.schemaVersion!==1)throw Error('Este arquivo não é um pacote de fichas HIPER PERFORMANCE.');
  checkProgram(doc.program);
  if (!Array.isArray(doc.originalLinks)||doc.originalLinks.length!==124)throw Error('O catálogo original de links está incompleto.');
  const rows=new Map();
  for(const item of doc.originalLinks){if(!isObject(item)||!Number.isInteger(item.pagina)||!Number.isInteger(item.linha_na_pagina)||!isValidVideo(item.url))throw Error('O catálogo de vídeos possui um endereço inválido.');const key=item.pagina+':'+item.linha_na_pagina;if(rows.has(key))throw Error('Link duplicado na mesma linha.');rows.set(key,item.url);}
  for(const ph of doc.program.phases)for(const exercises of Object.values(ph.workouts))for(const e of exercises)if(e.video && rows.get(e.page+':'+e.row)!==e.video)throw Error('Link sem correspondência na página '+e.page+'.');
  return doc;
}
function validateState(x, p) {
  if (!isObject(x) || x.version!==1 || typeof x.start!=='string'||!Number.isFinite(x.rest)||x.rest<0||x.rest>3600||!Array.isArray(x.sessions)||x.sessions.length>80)return false;
  function validSession(s,n,isComplete) {
    const expected=p.phases[phase(n)-1]?.workouts?.[letter(n)];
    if (!isObject(s)||s.n!==n||typeof s.id!=='string'||typeof s.date!=='string'||!Array.isArray(expected)||!Array.isArray(s.exercises))return false;
    // A completed workout may be declared without fabricated measurements.
    if(s.reportedOnly===true){
      if(!isComplete||p.phases[phase(n)-1]?.validated!==true||s.exercises.length!==0)return false;
      if(s.reportedMeasurements===undefined)return true;
      if(!Array.isArray(s.reportedMeasurements)||s.reportedMeasurements.length!==expected.length)return false;
      return s.reportedMeasurements.every((ex,i)=>isObject(ex)&&ex.name===expected[i].name&&typeof ex.chosen==='string'&&ex.chosen.trim()&&TYPES.includes(ex.unit)&&Array.isArray(ex.sets)&&Array.isArray(ex.records)&&JSON.stringify(ex.sets)===JSON.stringify(expected[i].sets)&&ex.records.length===ex.sets.length&&ex.records.every(r=>isObject(r)&&typeof r.done==='boolean'&&(!r.done||(r.loadOnly===true?validCarriedLoad(r,n):measured(r)))));
    }
    if(s.exercises.length!==expected.length)return false;
    if (!isComplete && (!Number.isInteger(s.index)||s.index<0||s.index>=s.exercises.length))return false;
    return s.exercises.every(ex=>{
      if(!isObject(ex)||typeof ex.name!=='string'||typeof ex.chosen!=='string'||typeof ex.unit!=='string'||!Array.isArray(ex.sets)||!Array.isArray(ex.records)||ex.sets.length!==ex.records.length||!ex.sets.length)return false;
      if(ex.skipped===true)return true;
      return ex.records.every(r=>isObject(r)&&typeof r.done==='boolean'&&(!isComplete||r.done)&&(!r.done||(r.kg!==''&&Number.isFinite(+r.kg)&&+r.kg>=0&&Number.isInteger(+r.reps)&&+r.reps>0)));
    });
  }
  if(!x.sessions.every((s,n)=>validSession(s,n,true)))return false;
  if(x.active&&!validSession(x.active,x.sessions.length,false))return false;
  return true;
}
async function importFichas(file) {
  if (!file) return;
  try {
    const candidate=parsePrivateFile(JSON.parse(await file.text()));
    if (program && !confirm('As fichas já estão instaladas. Deseja substituí-las por uma nova versão validada? O histórico será preservado.'))return;
    // Do not remove a phase that is already represented in an existing training session.
    if (!validateState(state,candidate.program))throw Error('As novas fichas não são compatíveis com o histórico ou a sessão em andamento. Nenhum dado foi alterado.');
    await queueWrite([{store:'programs',key:'private',value:candidate}]);
    program=candidate;
    render();
    alert('Fichas importadas e armazenadas neste aparelho. Nas próximas aberturas não será necessário importar novamente.');
  } catch(error){alert('Importação não realizada: '+error.message);}
}
function downloadJson(data,filename){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
async function exportBackup(){try{await saveQueue;downloadJson({format:'hiper-performance-backup',schemaVersion:2,createdAt:new Date().toISOString(),state:structuredClone(state),privateProgram:structuredClone(program)},'hiper-performance-homologacao-backup-'+localDate()+'.json');}catch(error){alert('Não foi possível exportar o backup: '+error.message)}}
async function restoreBackup(file){if(!file)return;try{const doc=JSON.parse(await file.text());let nextState,nextProgram;
  if(isObject(doc)&&doc.format==='hiper-performance-backup'&&doc.schemaVersion===2){nextState=doc.state;nextProgram=doc.privateProgram;parsePrivateFile(nextProgram);}else if(isObject(doc)&&doc.version===1){if(!program)throw Error('Importe primeiro as fichas privadas antes de restaurar um backup antigo.');nextState=doc;nextProgram=program;}else throw Error('Formato de backup não reconhecido.');
  if(!validateState(nextState,nextProgram.program))throw Error('Histórico do backup inválido ou incompatível com as fichas.');
  if(!confirm('Restaurar o backup e SUBSTITUIR integralmente fichas e registros deste dispositivo? Esta ação não pode ser desfeita sem outro backup.'))return;
  await queueWrite([{store:'state',key:'main',value:nextState},{store:'programs',key:'private',value:nextProgram}]);
  state=nextState;program=nextProgram;activeTab='Início';render();alert('Backup restaurado com sucesso.');
}catch(error){alert('Restauração não realizada. Dados anteriores mantidos. '+error.message)}}
function next(){return state.sessions.length;}
function sessionStatus(s){if(s.reportedOnly===true)return hasMeasurements(s)?'Informado · com medições':'Realizado (informado)';return s.exercises.every(ex=>!ex.skipped&&ex.records.every(r=>r.done))?'Completo':'Parcial';}
async function resetCycle(){
 if(!confirm('Reiniciar o programa? Todos os treinos e a sessão em andamento serão apagados. Fichas e preferencias serão mantidas. Exporte um backup antes.'))return;
 const candidate={...state,sessions:[],active:null};
 try{await queueWrite([{store:'state',key:'main',value:candidate}]);state=candidate;activeTab='Início';render();}catch(e){alert('Falha ao reiniciar.');}
}
async function deleteLast(){
 if(state.active){alert('Existe uma sessão em andamento. Reinicie o ciclo ou finalize a sessão antes.');return;}
 if(!state.sessions.length||!confirm('Excluir o último treino e retornar a etapa correspondente?'))return;
 const candidate={...state,sessions:state.sessions.slice(0,-1)};
 try{await queueWrite([{store:'state',key:'main',value:candidate}]);state=candidate;render();}catch(e){alert('Falha ao excluir.');}
}
function ready(n){return n<80&&!!program?.program.phases[phase(n)-1]?.validated&&!!program.program.phases[phase(n)-1]?.workouts[letter(n)];}
function nav(){ $('#nav').innerHTML=['Início','Treinar','Histórico','Evolução'].map(t=>`<button type="button" class="${t===activeTab?'active':''}" data-tab="${t}">${t}</button>`).join('');document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;if(activeTab==='Evolução')evolutionFilters.code=null;render()})}
function render(){syncWake();nav();if(activeTab==='Início')home();if(activeTab==='Treinar')train();if(activeTab==='Histórico')history();if(activeTab==='Evolução')evolution()}
function importWidget(){return `<section class="import-panel"><h2>Importar fichas privadas</h2><p class="tip">Selecione o arquivo <b>HIPER-PERFORMANCE-FICHAS.json</b>. Ele será guardado apenas neste dispositivo, no IndexedDB. Não é necessário publicar o arquivo nem importá-lo novamente a cada treino.</p><input id="private-import" type="file" accept=".json,application/json" aria-label="Selecionar fichas privadas"><p class="tip">Para começar, importe as fichas uma única vez.</p></section>`;}
function bindImport(){const el=$('#private-import');if(el)el.onchange=async()=>{await importFichas(el.files?.[0]);el.value='';}}
function home(){const n=next();if(!program){main.innerHTML='<h1>Meu treinamento</h1>'+importWidget()+'<section><p class="tip">Você pode instalar o aplicativo na tela inicial. Nenhuma ficha ou link está incluído nos arquivos públicos.</p></section>';bindImport();return}
  const active=!!state.active;const blocked=!ready(n);
  main.innerHTML=`<h1>Meu treinamento</h1><section><small>FASE ${Math.min(4,phase(n))} • SEMANA ${Math.min(16,week(n))}</small><h1>${n>=80?'Programa concluído':'Treino '+letter(n)}</h1><p>${n>=80?'':esc(groups[letter(n)])}</p><button type="button" id="start" class="primary" ${(!active&&blocked)?'disabled':''}>${active?'CONTINUAR TREINO':'INICIAR TREINO'}</button>${blocked&&n<80?'<p class="warn">Próxima fase bloqueada até validação e importação de nova ficha.</p>':''}</section><section><p>Progresso geral: ${n}/80</p><progress max="80" value="${n}"></progress><p>Semana atual: ${n%5}/5</p><progress max="5" value="${n%5}"></progress></section>${dashboard()}<section><label>Data de início<input id="date" type="date" value="${esc(state.start)}"></label><label>Descanso pessoal em segundos (quando não prescrito)<input id="rest" type="number" min="0" max="3600" value="${state.rest}"></label><p class="tip">Fichas privadas salvas neste aparelho. Novas versões do aplicativo não exigirão nova importação.</p></section>`;
  $('#date').onchange=async event=>{state.start=event.target.value;await persist()};
  $('#rest').onchange=async event=>{const v=Number(event.target.value);state.rest=Number.isFinite(v)?Math.max(0,Math.min(3600,Math.round(v))):90;await persist()};
  $('#start').onclick=begin;
  const settings=document.createElement('section');settings.innerHTML='<h2>Preferências do treino</h2>'+[['sound','Alerta sonoro'],['vibration','Vibração'],['keepScreen','Manter tela ligada']].map(([k,label])=>'<label><input style="width:auto" type="checkbox" data-pref="'+k+'" '+(state[k]!==false?'checked':'')+'> '+label+'</label>').join('')+'<button id="test-sound">Testar alerta sonoro</button>';main.append(settings);
  settings.querySelectorAll('[data-pref]').forEach(el=>el.onchange=()=>{state[el.dataset.pref]=el.checked;void persist();syncWake()});$('#test-sound').onclick=async()=>{await unlockAudio();beep(true)};
}
async function begin(){void unlockAudio();if(state.active){activeTab='Treinar';render();return}const n=next();if(!ready(n)){alert('Esta fase ainda não foi validada/importada.');return}
  const workout=program.program.phases[phase(n)-1].workouts[letter(n)];
  state.active={id:crypto.randomUUID(),n,date:localDate(),index:0,startedAt:Date.now(),restUntil:0,exercises:structuredClone(workout).map(ex=>({...ex,chosen:latestSetup(ex.name,letter(n))?.chosen||ex.equipment[0],unit:latestSetup(ex.name,letter(n))?.unit||'total',skipped:false,records:ex.sets.map(()=>({kg:'',reps:'',done:false}))}))};
  if(!state.start)state.start=localDate();await persist();activeTab='Treinar';render();
}
// Compare only the same workout, exercise, equipment, load unit and series technique.
const sessionExercises=s=>s.reportedOnly===true?(s.reportedMeasurements||[]):s.exercises;
function measured(record){return !!record?.done&&String(record.kg??'').trim()!==''&&Number.isFinite(+record.kg)&&+record.kg>=0&&Number.isInteger(+record.reps)&&+record.reps>0;}
function validCarriedLoad(r,n){return r.loadOnly===true&&r.done===true&&r.reps===''&&String(r.kg??'').trim()!==''&&Number.isFinite(+r.kg)&&+r.kg>=0&&Number.isInteger(r.sourceSession)&&r.sourceSession>=0&&r.sourceSession<n&&letter(r.sourceSession)===letter(n);}
function hasLoad(r){return measured(r)||(r?.loadOnly===true&&r.done===true&&r.reps===''&&String(r.kg??'').trim()!==''&&Number.isFinite(+r.kg)&&+r.kg>=0);}
function hasMeasurements(s){return sessionExercises(s).some(ex=>!ex.skipped&&ex.records.some(hasLoad));}
function repsLabel(r){return r.reps===null||r.reps===''?'Repetições não informadas':esc(r.reps)+' reps';} 
function durationLabel(s){return Number.isFinite(s.durationMs)?duration(s.durationMs)+(s.durationEstimated===true?' (estimada)':''):'Duração não registrada';}
function setKey(set){return JSON.stringify([set.type,!!set.cluster,(set.blocks||[]).map(b=>b.reps)]);}
function variantKey(ex){return JSON.stringify([ex.chosen,ex.unit]);}
function ordinal(sets,index){const key=setKey(sets[index]);return sets.slice(0,index+1).filter(s=>setKey(s)===key).length-1;}
function loadLabel(kg,unit){return esc(kg)+' kg'+(unit==='por halter'?' / halter':unit==='por lado'?' / lado':unit==='peso corporal'?' (registrados)':'');}
function fmtDate(value){return /^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('/'):'Data não informada';}
function sourceLabel(r){return fmtDate(r.date)+' · Fase '+phase(r.n)+(r.estimated?' · carga reaproveitada':r.reported?' · informado':'');}
function collectMeasurements(code,name){
  const rows=[];
  for(const session of state.sessions){
    if(letter(session.n)!==code)continue;
    for(const ex of sessionExercises(session)){
      if(ex.skipped||ex.name!==name)continue;
      ex.records.forEach((r,i)=>{if(!hasLoad(r)||!ex.sets[i])return;rows.push({n:session.n,date:session.date,reported:session.reportedOnly===true,chosen:ex.chosen,unit:ex.unit,variant:variantKey(ex),key:setKey(ex.sets[i]),ordinal:ordinal(ex.sets,i),type:ex.sets[i].type,kg:+r.kg,reps:r.loadOnly===true?null:+r.reps,estimated:r.loadOnly===true,sourceSession:r.sourceSession});});
    }
  }
  return rows;
}
function latestSetup(name,code){
  const rows=collectMeasurements(code,name);const row=rows.filter(r=>r.type==='Feeder Set 1').at(-1)||rows.at(-1);
  return row&&TYPES.includes(row.unit)?{chosen:row.chosen,unit:row.unit}:null;
}
function previousEntry(ex,index,code=letter(state.active?.n??next())){
  const key=setKey(ex.sets[index]),ord=ordinal(ex.sets,index);
  return collectMeasurements(code,ex.name).filter(r=>r.variant===variantKey(ex)&&r.key===key&&r.ordinal===ord).at(-1)||null;
}
function previous(ex,index){return previousEntry(ex,index);}
function referenceCard(ex,code){
  const index=ex.sets.findIndex(s=>s.type==='Feeder Set 1');
  if(index<0)return '<section class="reference"><b>Referência de carga</b><p class="tip">Este exercício não possui Feeder Set 1 na ficha. Consulte as séries individuais.</p></section>';
  const rows=collectMeasurements(code,ex.name).filter(r=>r.type==='Feeder Set 1'&&r.key===setKey(ex.sets[index])&&r.ordinal===ordinal(ex.sets,index));
  const prior=rows.filter(r=>r.variant===variantKey(ex)).at(-1);
  const latest=rows.at(-1);
  return '<section class="reference"><small>REFERÊNCIA · FEEDER SET 1</small>'+(prior?'<div class="reference-value">'+loadLabel(prior.kg,prior.unit)+'</div><p>'+repsLabel(prior)+' · '+esc(prior.chosen)+'</p><small>'+esc(sourceLabel(prior))+' · Treino '+code+'</small>'+(prior.chosen==='Não especificado'?'<p class="tip">Confirme que usou o mesmo equipamento.</p>':''):latest?'<p>Sem referência para o equipamento e tipo de carga selecionados.</p><p class="tip">Último registro em outra configuração: '+loadLabel(latest.kg,latest.unit)+' × '+repsLabel(latest)+' · '+esc(latest.chosen)+' · '+esc(sourceLabel(latest))+'</p>':'<p>Sem Feeder Set 1 registrado neste treino.</p>')+'</section>';
}
function seriesColor(type){if(type.startsWith('Feeder Set 1'))return '#eac34d';if(type.startsWith('Feeder'))return '#ef973d';if(type.startsWith('Working')||type.startsWith('Cluster'))return '#d65d55';if(type==='Back-off'||type.startsWith('Drop'))return '#8254b6';return '#999';}
function exerciseDone(ex){return ex.skipped===true||ex.records.every(r=>r.done)}
let audio=null,wake=null,wakePending=false;
async function unlockAudio(){try{const C=window.AudioContext||window.webkitAudioContext;if(C){audio ||= new C();if(audio.state==='suspended')await audio.resume()}}catch(e){console.warn(e)}}
function beep(force=false){if(!force&&state.sound===false)return;try{if(!audio||audio.state!=='running')return;for(let i=0;i<3;i++){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.24;o.frequency.value=880;g.gain.setValueAtTime(.18,t);g.gain.exponentialRampToValueAtTime(.001,t+.17);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.18)}}catch(e){console.warn(e)}}
document.addEventListener('pointerdown',unlockAudio,{passive:true});
function duration(ms){const n=Math.max(0,Math.floor(ms/1000));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')}
function wakeLabel(){const el=$('#wake-status');if(el)el.textContent=state.keepScreen===false?'Tela: normal':wake&&!wake.released?'Tela: ativa':!navigator.wakeLock?'Tela: recurso indisponível':'Tela: proteção não ativa'}
async function syncWake(){const wanted=()=>!!state.active&&state.keepScreen!==false&&document.visibilityState==='visible';if(!wanted()){if(wake){const old=wake;wake=null;try{await old.release()}catch(e){console.warn(e)}}wakeLabel();return}if(!navigator.wakeLock||wakePending||(wake&&!wake.released)){wakeLabel();return}wakePending=true;try{const lock=await navigator.wakeLock.request('screen');if(!wanted()){await lock.release();return}wake=lock;lock.addEventListener('release',()=>{if(wake===lock)wake=null;wakeLabel()})}catch(e){console.warn(e)}finally{wakePending=false;wakeLabel()}}
function restTick(){const a=state.active;if(!a)return;const el=$('#clock'),total=$('#total-clock');if(total)total.textContent=Number.isFinite(a.startedAt)?duration(Date.now()-a.startedAt):'Não registrado';const end=a.restUntil||0;const seconds=Math.max(0,Math.ceil((end-Date.now())/1000));if(el){el.textContent=seconds?'Descanso: '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):end?'Descanso finalizado':'Descanso pronto';el.classList.toggle('warn',!!end&&!seconds)}if(end&&!seconds&&a.alertedRestUntil!==end&&document.visibilityState==='visible'){a.alertedRestUntil=end;void persist();beep();if(state.vibration!==false)try{navigator.vibrate?.([150,100,150])}catch(e){console.warn(e)}}wakeLabel()}
setInterval(restTick,250);
document.addEventListener('visibilitychange',()=>{syncWake();restTick()});
function train(){if(!program){main.innerHTML=importWidget();bindImport();return}
  const a=state.active;
  if(!a){main.innerHTML=`<section><p>Nenhuma sessão em andamento.</p><button id="begin" class="primary" ${!ready(next())?'disabled':''}>Iniciar próximo treino</button>${!ready(next())&&next()<80?'<p class="warn">Fase ainda bloqueada.</p>':''}</section>`;$('#begin').onclick=begin;return}
  const ex=a.exercises[a.index];const completed=a.exercises.filter(exerciseDone).length;const performed=a.exercises.filter(x=>!x.skipped&&x.records.every(r=>r.done)).length;const safeLink=isValidVideo(ex.video)?`<a href="${esc(ex.video)}" target="_blank" rel="noopener noreferrer">▶ Abrir vídeo original (não verificado)</a>`:'<span class="warn">Vídeo não cadastrado</span>';
  main.innerHTML=`<small>FASE ${phase(a.n)} • SEMANA ${week(a.n)} • TREINO ${letter(a.n)} • ${performed}/${a.exercises.length} realizados • ${completed}/${a.exercises.length} resolvidos</small><progress max="${a.exercises.length}" value="${completed}"></progress><div class="timer" style="display:block"><div class="row-tight"><div><small>Tempo total do treino</small><b id="total-clock">00:00:00</b></div><div><span id="clock">Descanso pronto</span> <button id="stop" class="slim" type="button">Parar</button></div></div><small id="wake-status"></small><small>Som: ${state.sound!==false?"ativo":"desativado"}</small></div><h1>${esc(ex.name)}</h1><small>Exercício ${a.index+1} de ${a.exercises.length} • PDF p. ${esc(ex.page)}</small><p>${safeLink}</p><section><label>Equipamento<select id="equipment">${[...new Set([...ex.equipment,ex.chosen])].map(x=>`<option value="${esc(x)}" ${x===ex.chosen?'selected':''}>${esc(x)}</option>`).join('')}</select></label><label>Identificação adicional do equipamento<input id="custom" value="${esc(ex.chosen)}"></label><label>Tipo de carga<select id="unit">${TYPES.map(x=>`<option ${x===ex.unit?'selected':''}>${x}</option>`).join('')}</select></label></section>${referenceCard(ex,letter(a.n))}${ex.sets.map((s,i)=>{
    const record=ex.records[i],prior=previous(ex,i);const blocks=Array.isArray(s.blocks)?s.blocks:[];
    return `<section class="set ${record.done?'done':''}" style="border-left-color:${seriesColor(s.type)}"><b>${esc(s.type)} · ${esc(s.reps)} reps</b><small>Último registro desta série: ${prior?loadLabel(prior.kg,prior.unit)+' / '+repsLabel(prior)+' · '+esc(sourceLabel(prior)):'sem registro compatível'}</small>${blocks.length?`<p class="tip">Blocos prescritos: ${blocks.map(b=>esc(b.reps)).join(' · ')}</p>`:''}${s.cluster===true?'<p class="tip">Registre a soma das repetições realizadas nos 3 ou 4 blocos, com a carga utilizada.</p>':''}${Array.isArray(s.restRange)&&s.restRange.length===2?`<p class="tip">Intervalo prescrito: ${esc(s.restRange[0]/60)}–${esc(s.restRange[1]/60)} min · cronômetro: ${esc(s.rest)} s</p>`:''}<div class="row"><label>Carga kg<input data-kg="${i}" type="number" min="0" step="any" value="${esc(record.kg)}" ${record.done?'disabled':''}></label><label>${s.cluster===true?'Repetições totais':'Repetições'}<input data-reps="${i}" type="number" min="1" step="1" value="${esc(record.reps)}" ${record.done?'disabled':''}></label></div><div class="row"><button type="button" data-copy="${i}" ${!prior||record.done?'disabled':''}>Carga anterior</button><button type="button" data-done="${i}">${record.done?'Corrigir':'Confirmar série'}</button></div></section>`;}).join('')}<button id="advance" class="primary" type="button">${exerciseDone(ex)?'Próximo exercício':'Pular temporariamente'}</button><label>Ir para exercício<select id="jump">${a.exercises.map((x,i)=>`<option value="${i}" ${i===a.index?'selected':''}>${i+1}. ${esc(x.name)} ${x.skipped?'— dispensado':exerciseDone(x)?'✓':'•'}</option>`).join('')}</select></label><section class="advanced"><label><input id="skipped" type="checkbox" ${ex.skipped?'checked':''} style="width:auto"> Marcar este exercício como não realizado</label><p class="tip">Pular temporariamente não marca como realizado. Use esta opção somente se decidir não executar o exercício nesta sessão.</p></section><button id="finish" class="primary" ${completed!==a.exercises.length?'disabled':''}>Finalizar treino</button>`;
  $('#equipment').onchange=async event=>{ex.chosen=event.target.value;await persist();render()};
  $('#custom').onchange=async event=>{ex.chosen=event.target.value.trim()||ex.equipment[0];await persist();render()};
  $('#unit').onchange=async event=>{ex.unit=event.target.value;await persist();render()};
  ['kg','reps'].forEach(field=>document.querySelectorAll(`[data-${field}]`).forEach(input=>input.oninput=()=>{ex.records[+input.dataset[field]][field]=input.value;void persist()}));
  document.querySelectorAll('[data-copy]').forEach(button=>button.onclick=async()=>{const i=+button.dataset.copy;const prior=previous(ex,i);if(!prior)return;ex.records[i].kg=prior.kg;await persist();render()});
  document.querySelectorAll('[data-done]').forEach(button=>button.onclick=async()=>{const i=+button.dataset.done;const r=ex.records[i];if(!r.done && (r.kg===''||!Number.isFinite(+r.kg)||+r.kg<0||!Number.isInteger(+r.reps)||+r.reps<1)){alert('Informe carga e repetições válidas.');return}
    r.done=!r.done;if(r.done){ex.skipped=false;const s=ex.sets[i];a.alertedRestUntil=0;a.restUntil=(s.rest??state.rest)>0?Date.now()+1000*(s.rest??state.rest):0}await persist();render();
  });
  $('#advance').onclick=async()=>{a.index=(a.index+1)%a.exercises.length;await persist();render()};
  $('#jump').onchange=async event=>{a.index=+event.target.value;await persist();render()};
  $('#skipped').onchange=async event=>{ex.skipped=event.target.checked;await persist();render()};
  $('#stop').onclick=async()=>{a.restUntil=0;await persist();restTick()};
  $('#finish').onclick=async()=>{if(!a.exercises.every(exerciseDone))return;if(!confirm('Finalizar treino?'))return;a.endedAt=Date.now();if(Number.isFinite(a.startedAt))a.durationMs=Math.max(0,a.endedAt-a.startedAt);state.sessions.push(structuredClone(a));state.active=null;await persist();activeTab='Início';render();alert('Treino finalizado. Duração: '+(Number.isFinite(a.durationMs)?duration(a.durationMs):'não registrada'))};
  restTick();
}
function countStatus(){
  return {complete:state.sessions.filter(s=>sessionStatus(s)==='Completo').length,partial:state.sessions.filter(s=>sessionStatus(s)==='Parcial').length,reported:state.sessions.filter(s=>s.reportedOnly===true).length};
}
function calendarStats(){
  const now=new Date(),monday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-(now.getDay()+6)%7);
  const start=[monday.getFullYear(),String(monday.getMonth()+1).padStart(2,'0'),String(monday.getDate()).padStart(2,'0')].join('-'),today=localDate();
  const dated=state.sessions.filter(s=>s.date&&s.date<=today),timed=state.sessions.filter(s=>Number.isFinite(s.durationMs)&&s.durationMs>=0);
  return {week:dated.filter(s=>s.date>=start).length,month:dated.filter(s=>s.date.startsWith(today.slice(0,7))).length,undated:state.sessions.filter(s=>!s.date).length,latest:timed.at(-1),average:timed.length?timed.reduce((a,s)=>a+s.durationMs,0)/timed.length:null};
}
function metric(label,value,detail=''){return '<div class="metric"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</div>';}
function dashboard(){const c=calendarStats();return '<section><h2>Meu desempenho</h2><div class="metrics">'+metric('Programa',((next()/80)*100).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%',next()+' / 80 sessões')+metric('Mês calendário',c.month+' treinos')+metric('Última duração',c.latest?durationLabel(c.latest):'—',c.latest?'Treino '+letter(c.latest.n)+' · '+fmtDate(c.latest.date):'Sem duração registrada')+metric('Duração média',c.average===null?'—':duration(c.average),'Inclui durações estimadas, quando informadas')+'</div>'+(c.undated?'<p class="tip">'+c.undated+' sessões sem data não contam na frequência de calendário.</p>':'')+'</section>';}
function option(value,label,selected){return '<option value="'+esc(value)+'" '+(String(value)===String(selected)?'selected':'')+'>'+esc(label)+'</option>';}
function workoutButtons(selected,name){return '<div class="workout-selector">'+['Todos','A','B','C','D'].filter(x=>name==='history'||x!=='Todos').map(x=>'<button type="button" data-'+name+'-workout="'+x+'" class="'+(selected===x?'selected':'')+'" aria-pressed="'+(selected===x)+'">'+(x==='Todos'?x:'Treino '+x)+'</button>').join('')+'</div>';}
const historyFilters={code:'Todos',phase:'all',month:'all',week:'all',status:'all'};
let openedSessions=new Set(),managementOpen=false;
function history(){
  const c=countStatus(),f=historyFilters;
  const months=[...new Set(state.sessions.map(s=>s.date?.slice(0,7)).filter(Boolean))].sort().reverse();
  const weeks=[...new Set(state.sessions.map(s=>week(s.n)))].sort((a,b)=>a-b);
  const filtered=state.sessions.filter(s=>(f.code==='Todos'||letter(s.n)===f.code)&&(f.phase==='all'||phase(s.n)===+f.phase)&&(f.month==='all'||(f.month==='undated'?!s.date:s.date?.startsWith(f.month)))&&(f.week==='all'||week(s.n)===+f.week)&&(f.status==='all'||(f.status==='reported'?s.reportedOnly===true:sessionStatus(s)===f.status))).slice().reverse();
  main.innerHTML='<div class="page-title"><h1>Histórico</h1><button id="manage-jump" class="slim">Gestão de dados</button></div><section><div class="metrics">'+metric('Sessões registradas',next())+metric('Completas',c.complete)+metric('Parciais',c.partial)+metric('Informadas',c.reported)+'</div></section><section><h2>Consultar treinos</h2>'+workoutButtons(f.code,'history')+'<div class="filters"><label>Fase<select id="hist-phase">'+option('all','Todas',f.phase)+[1,2,3,4].map(v=>option(v,'Fase '+v,f.phase)).join('')+'</select></label><label>Semana do programa<select id="hist-week">'+option('all','Todas',f.week)+weeks.map(v=>option(v,'Semana '+v,f.week)).join('')+'</select></label><label>Mês<select id="hist-month">'+option('all','Todos',f.month)+months.map(v=>option(v,v.split('-').reverse().join('/'),f.month)).join('')+option('undated','Sem data',f.month)+'</select></label><label>Situação<select id="hist-status">'+option('all','Todas',f.status)+option('Completo','Completo',f.status)+option('Parcial','Parcial',f.status)+option('reported','Informado',f.status)+'</select></label></div><small>'+filtered.length+' sessão(ões)</small></section><div id="history-list">'+(filtered.length?filtered.map(historySession).join(''):'<section>Nenhum treino encontrado para estes filtros.</section>')+'</div><details class="advanced management" id="management" '+(managementOpen?'open':'')+'><summary><b>Configurações e gestão de dados</b></summary><section><button id="export">Exportar backup completo (JSON)</button><label>Restaurar backup<input id="restore" type="file" accept=".json,application/json"></label><p class="tip">As fichas, registros e sessão ativa são dados locais. Exporte antes de restaurar.</p></section>'+ (program?'<details><summary>Atualizar fichas privadas</summary>'+importWidget()+'</details>':importWidget())+'<section><h3>Gestão do programa</h3><button id="delete-last" '+(!state.sessions.length||state.active?'disabled':'')+'>Excluir último treino</button><p class="tip">Somente o último treino pode ser excluído para preservar a sequência.</p><button id="reset-cycle" class="danger">Reiniciar programa</button><p class="tip">Exporte um backup antes. As fichas e preferências serão preservadas.</p></section></details>';
  document.querySelectorAll('[data-history-workout]').forEach(b=>b.onclick=()=>{f.code=b.dataset.historyWorkout;history()});
  for(const k of ['phase','month','week','status'])$('#hist-'+k).onchange=e=>{f[k]=e.target.value;history()};
  $('#management').ontoggle=e=>{managementOpen=e.target.open};$('#manage-jump').onclick=()=>{const el=$('#management');el.open=true;el.scrollIntoView({behavior:'smooth',block:'start'});};
  $('#delete-last').onclick=deleteLast;$('#reset-cycle').onclick=resetCycle;$('#export').onclick=exportBackup;
  $('#restore').onchange=async e=>{await restoreBackup(e.target.files?.[0]);e.target.value='';};bindImport();
  document.querySelectorAll('[data-session]').forEach(el=>el.ontoggle=()=>{const n=+el.dataset.session;if(el.open)openedSessions.add(n);else openedSessions.delete(n)});
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=async()=>{const [n,i,j]=b.dataset.edit.split(',').map(Number),s=state.sessions[n],r=sessionExercises(s)[i]?.records[j];if(!r)return;const kg=prompt('Carga (kg)',r.kg);if(kg===null)return;const reps=prompt('Repetições',r.reps);if(reps===null)return;if(!validInput(kg,reps)){alert('Valores inválidos.');return}const candidate=structuredClone(state);const rec=sessionExercises(candidate.sessions[n])[i].records[j];rec.kg=kg;rec.reps=reps;delete rec.loadOnly;delete rec.sourceSession;await saveHistoryCandidate(candidate);});
  document.querySelectorAll('[data-report]').forEach(b=>b.onclick=()=>editReported(+b.dataset.report));
}
function validInput(kg,reps){return String(kg).trim()!==''&&Number.isFinite(+kg)&&+kg>=0&&String(reps).trim()!==''&&Number.isInteger(+reps)&&+reps>0;}
function historySession(s){
  const exs=sessionExercises(s),reported=s.reportedOnly===true,done=exs.filter(ex=>!ex.skipped&&ex.records.every(measured)).length,status=sessionStatus(s);
  const count=exs.reduce((n,ex)=>n+(ex.skipped?0:ex.records.filter(hasLoad).length),0);
  return '<section class="session"><details data-session="'+s.n+'" '+(openedSessions.has(s.n)?'open':'')+'><summary><div class="session-top"><span class="letter">'+letter(s.n)+'</span><div class="session-name"><b>Treino '+letter(s.n)+'</b><small>'+esc(fmtDate(s.date))+' · Fase '+phase(s.n)+' · Semana '+week(s.n)+'</small></div><span class="status '+(reported?'neutral':status==='Completo'?'positive':'caution')+'">'+esc(reported?'Informado':status)+'</span></div><small class="session-meta">'+durationLabel(s)+' · '+(reported?count+' séries registradas':done+'/'+exs.length+' exercícios completos'+(exs.length?' ('+Math.round(done/exs.length*100)+'%)':''))+'</small></summary>'+ (reported?'<p class="tip">Conclusão informada pelo usuário. Cargas reaproveitadas por informação do usuário são identificadas. Repetições desconhecidas não são presumidas.</p><button data-report="'+s.n+'">Complementar registro</button>':'')+exs.map((ex,i)=>'<details class="exercise-detail"><summary>'+esc(ex.name)+' — '+esc(ex.chosen)+(ex.skipped?' (não realizado)':'')+'</summary>'+ex.records.map((r,j)=>'<div class="record-line"><span>'+esc(ex.sets[j].type)+': '+(hasLoad(r)?loadLabel(r.kg,ex.unit)+' · '+repsLabel(r)+(r.loadOnly===true?' · carga reaproveitada da sessão '+(r.sourceSession+1):''):reported?'não informado':'não realizado')+'</span>'+(hasLoad(r)?'<button class="slim" data-edit="'+s.n+','+i+','+j+'">Corrigir</button>':'')+'</div>').join('')+'</details>').join('')+'</details></section>';
}
async function saveHistoryCandidate(candidate,rerender=true){
  if(!program||!validateState(candidate,program.program)){alert('Registro incompatível. Nenhum dado foi alterado.');return false;}
  try{await queueWrite([{store:'state',key:'main',value:candidate}]);state=candidate;if(rerender)history();return true;}catch(e){alert('Falha ao salvar. Os dados anteriores foram mantidos.');return false;}
}
function editReported(n){
  const s=state.sessions[n];if(!s?.reportedOnly)return;const prescribed=program?.program.phases[phase(n)-1]?.workouts[letter(n)];if(!prescribed)return;
  const blank=()=>structuredClone(prescribed).map(ex=>({...ex,chosen:ex.equipment[0],unit:'total',skipped:false,records:ex.sets.map(()=>({kg:'',reps:'',done:false}))}));
  const data=s.reportedMeasurements||blank();let exIndex=0,setIndex=0;
  main.innerHTML='<h1>Complementar Treino '+letter(n)+'</h1><p class="tip">Fase '+phase(n)+' · Semana '+week(n)+'. Preencha somente dados que você conhece. A sessão permanece identificada como informada.</p><section><label>Data (opcional)<input id="report-date" type="date" value="'+esc(s.date)+'"></label><label>Duração HH:MM:SS (opcional)'+(s.durationEstimated===true?' · estimada':'')+'<input id="report-duration" placeholder="01:00:00" value="'+(Number.isFinite(s.durationMs)?duration(s.durationMs):'')+'"></label><button id="save-report-meta" class="primary">Salvar data e duração</button></section><section><h2>Registrar série</h2><label>Exercício<select id="report-ex">'+data.map((e,i)=>option(i,e.name,0)).join('')+'</select></label><div id="report-fields"></div></section><button id="report-back">Voltar ao histórico</button>';
  $('#report-back').onclick=history;
  $('#save-report-meta').onclick=async()=>{const d=$('#report-date').value,t=$('#report-duration').value.trim();if(t&&!/^\d{1,3}:[0-5]\d:[0-5]\d$/.test(t)){alert('Use HH:MM:SS.');return}const candidate=structuredClone(state),r=candidate.sessions[n];r.date=d;if(t){const parts=t.split(':').map(Number);const newDuration=(parts[0]*3600+parts[1]*60+parts[2])*1000;if(r.durationMs!==newDuration)delete r.durationEstimated;r.durationMs=newDuration;}else{delete r.durationMs;delete r.durationEstimated;}if(await saveHistoryCandidate(candidate,false))alert('Dados salvos.');};
  function fields(){
    const data=state.sessions[n].reportedMeasurements||blank(),e=data[exIndex],r=e.records[setIndex],locked=e.records.some(hasLoad);
    $('#report-fields').innerHTML='<label>Série<select id="report-set">'+e.sets.map((v,i)=>option(i,v.type+' · '+v.reps+' reps',setIndex)).join('')+'</select></label><label>Equipamento<input id="report-equipment" value="'+esc(e.chosen)+'" '+(locked?'disabled':'')+'></label><label>Tipo de carga<select id="report-unit" '+(locked?'disabled':'')+'>'+TYPES.map(v=>option(v,v,e.unit)).join('')+'</select></label><div class="row"><label>Carga kg<input id="report-kg" type="number" min="0" step="any" value="'+esc(r.kg)+'"></label><label>Repetições<input id="report-reps" type="number" min="1" step="1" value="'+esc(r.reps)+'"></label></div><button id="report-save" class="primary">Salvar série</button>'+ (locked?'<p class="tip">Equipamento e unidade fixados pelas séries já registradas neste exercício.</p>':'');
    $('#report-set').onchange=ev=>{setIndex=+ev.target.value;fields()};
    $('#report-save').onclick=async()=>{const kg=$('#report-kg').value,reps=$('#report-reps').value,chosen=$('#report-equipment').value.trim(),unit=$('#report-unit').value;if(!chosen||chosen.length>100||!TYPES.includes(unit)||!validInput(kg,reps)){alert('Informe equipamento, carga e repetições válidos.');return}const candidate=structuredClone(state);candidate.sessions[n].reportedMeasurements??=blank();const target=candidate.sessions[n].reportedMeasurements[exIndex];target.chosen=chosen;target.unit=unit;target.records[setIndex]={kg,reps,done:true};if(await saveHistoryCandidate(candidate,false)){alert('Série registrada.');fields();}};
  }
  $('#report-ex').onchange=e=>{exIndex=+e.target.value;setIndex=0;fields()};fields();
}
let evolutionFilters={code:null,phase:'all',period:'all',series:'feeder'};
let evolutionVariants=new Map(),evolutionOpen=new Set();
function evolution(){
  const f=evolutionFilters;if(!f.code)f.code=letter(Math.min(state.active?.n??next(),79));
  const c=calendarStats();const ph= f.phase==='all'?Math.min(4,phase(Math.min(state.active?.n??next(),79))):+f.phase;
  const catalog=program?.program.phases||[],workout=catalog[ph-1]?.workouts[f.code]||[];
  const available=workout.length?workout:catalog.slice().reverse().find(p=>p.validated&&p.workouts[f.code])?.workouts[f.code]||[];
  const list=f.phase!=='all'&&!workout.length?[]:available;
  main.innerHTML='<h1>Evolução</h1><section><div class="metrics">'+metric('Semana do programa',next()>=80?'5/5':(next()%5)+'/5')+metric('Semana calendário',c.week+'/5')+metric('Mês calendário',c.month)+metric('Programa',next()+'/80')+'</div><progress max="80" value="'+next()+'"></progress>'+(c.undated?'<p class="tip">'+c.undated+' sem data não entram na frequência de calendário.</p>':'')+'</section><section><h2>Desempenho por treino</h2>'+workoutButtons(f.code,'evolution')+'<p>'+esc(groups[f.code])+'</p><div class="filters"><label>Fase<select id="evo-phase">'+option('all','Todas (referência anterior)',f.phase)+[1,2,3,4].map(v=>option(v,'Fase '+v,f.phase)).join('')+'</select></label><label>Período<select id="evo-period">'+option('all','Todo histórico',f.period)+option('30','Últimos 30 dias',f.period)+option('90','Últimos 90 dias',f.period)+'</select></label><label>Série de referência<select id="evo-series">'+option('feeder','Feeder Set 1',f.series)+option('working','Working Set 1',f.series)+option('all','Selecionar por exercício',f.series)+'</select></label></div><p class="tip">As comparações usam séries e configurações equivalentes do mesmo treino. Carga maior não significa necessariamente melhor desempenho.</p></section><div id="evo-list">'+(list.length?list.map((ex,i)=>evolutionExercise(ex,i,f,ph)).join(''):'<section>Não há ficha validada para esta seleção.</section>')+'</div>';
  document.querySelectorAll('[data-evolution-workout]').forEach(b=>b.onclick=()=>{f.code=b.dataset.evolutionWorkout;evolution()});
  for(const k of ['phase','period','series'])$('#evo-'+k).onchange=e=>{f[k]=e.target.value;evolution()};
  document.querySelectorAll('[data-variant]').forEach(el=>el.onchange=()=>{const key=el.dataset.variant,old=evolutionVariants.get(key)||{};evolutionVariants.set(key,{...old,variant:el.value});evolution()});
  document.querySelectorAll('[data-series]').forEach(el=>el.onchange=()=>{const key=el.dataset.series,old=evolutionVariants.get(key)||{};evolutionVariants.set(key,{...old,series:el.value,mode:f.series});evolution()});
  document.querySelectorAll('[data-evo-detail]').forEach(el=>el.ontoggle=()=>{if(el.open)evolutionOpen.add(el.dataset.evoDetail);else evolutionOpen.delete(el.dataset.evoDetail)});
}
function periodMatch(r,period){if(period==='all')return true;const d=new Date();d.setDate(d.getDate()-Number(period)+1);const min=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');return !!r.date&&r.date>=min&&r.date<=localDate();}
function evolutionExercise(ex,i,f,ph){
  const key=f.code+'|'+ph+'|'+i,stored=evolutionVariants.get(key)||{},eligible=collectMeasurements(f.code,ex.name).filter(r=>(f.phase==='all'||phase(r.n)===+f.phase)&&periodMatch(r,f.period));
  const setOptions=[...new Map([...ex.sets.map((s,j)=>({key:setKey(s),ordinal:ordinal(ex.sets,j),type:s.type})),...eligible].map(r=>[JSON.stringify([r.key,r.ordinal]),r])).entries()];
  const desired=f.series==='working'?'Working Set 1':'Feeder Set 1';
  const defaultSet=setOptions.find(([,r])=>r.type===desired)||setOptions.find(([,r])=>r.type==='Série 1')||setOptions.find(([,r])=>!r.type.startsWith('Aquecimento'))||setOptions[0];
  const selected=stored.mode===f.series&&setOptions.some(([v])=>v===stored.series)?stored.series:defaultSet?.[0];
  const seriesRows=eligible.filter(r=>JSON.stringify([r.key,r.ordinal])===selected);
  const variants=[...new Map(seriesRows.map(r=>[r.variant,r])).entries()];
  const currentVariant=variants.some(([v])=>v===stored.variant)?stored.variant:seriesRows.at(-1)?.variant;
  const values=seriesRows.filter(r=>r.variant===currentVariant),last=values.at(-1),prior=values.at(-2);
  const selectedType=setOptions.find(([v])=>v===selected)?.[1].type||'Série';
  const comparison=last&&prior?last.kg-prior.kg:null,pct=comparison!==null&&prior.kg>0?100*comparison/prior.kg:null;
  const maximum=values.length?Math.max(...values.map(r=>r.kg)):null;
  const css=comparison===null?'neutral':comparison>0?'positive':comparison<0?'caution':'neutral';
  const status=last?.estimated?'Carga mantida (informada)':comparison===null?'Sem comparação':comparison>0?'Carga aumentou':comparison<0?'Carga reduziu':'Carga mantida';
  const change=last?.estimated||pct===null?'':(pct>0?'+':'')+pct.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
  const labelRecord=last&&!last.estimated&&last.chosen!=='Não especificado'&&comparison!==null&&comparison>0&&values.slice(0,-1).filter(v=>!v.estimated).every(v=>v.kg<last.kg);
  const options='<div class="filters"><label>Série<select data-series="'+esc(key)+'">'+setOptions.map(([id,r])=>option(id,r.type+(r.ordinal?' ('+(r.ordinal+1)+')':''),selected)).join('')+'</select></label><label>Equipamento / carga<select data-variant="'+esc(key)+'" '+(!variants.length?'disabled':'')+'>'+(variants.length?variants.map(([id,r])=>option(id,r.chosen+' · '+r.unit,currentVariant)).join(''):option('','Sem registros',''))+'</select></label></div>';
  return '<section class="evo-card"><div class="evo-heading"><h3>'+esc(ex.name)+'</h3><span class="status '+css+'">'+status+'</span></div><small>'+esc(selectedType)+'</small>'+ (last?'<p class="tip">'+esc(last.chosen)+' · '+esc(last.unit)+'</p><div class="comparison"><div><small>Anterior</small><strong>'+ (prior?loadLabel(prior.kg,prior.unit):'—')+'</strong><small>'+(prior?repsLabel(prior)+' · '+esc(sourceLabel(prior)):'Sem referência anterior')+'</small></div><span class="comparison-arrow">→</span><div><small>Último registro</small><strong>'+loadLabel(last.kg,last.unit)+'</strong><small>'+repsLabel(last)+' · '+esc(sourceLabel(last))+'</small></div></div><div class="evo-foot"><span class="status '+css+'">'+(change||status)+'</span><span>'+ (prior&&prior.reps!==null&&last.reps!==null?esc(prior.reps)+' → '+esc(last.reps)+' reps':last.estimated?'Carga reaproveitada · repetições não informadas':'')+'</span>'+(labelRecord?'<span class="status positive">Recorde no filtro</span>':'')+'</div>'+ (last.chosen==='Não especificado'?'<small>Equipamento não identificado: confirme a equivalência.</small>':''):'<p class="tip">Sem registro compatível nesta seleção.</p>')+'<details data-evo-detail="'+esc(key)+'" '+(evolutionOpen.has(key)?'open':'')+'><summary>Detalhes e gráfico</summary>'+options+(values.length?'<p>Maior carga registrada no filtro: <b>'+loadLabel(maximum,last.unit)+'</b></p>'+loadGraph(values)+(values.some(r=>r.estimated)?'<p class="tip">Pontos amarelos: cargas reaproveitadas, sem repetições informadas.</p>':'')+values.slice().reverse().map(r=>'<div class="record-line"><span>'+esc(sourceLabel(r))+'</span><b>'+loadLabel(r.kg,r.unit)+' · '+repsLabel(r)+'</b></div>').join(''):'<p class="tip">Sem medições nesta série ou período.</p>')+'</details></section>';
}
function loadGraph(values){
  if(values.length===1)return '<p class="tip">Uma medição registrada. O gráfico de tendência será exibido após outra sessão compatível.</p>';
  const max=Math.max(1,...values.map(r=>r.kg)),pts=values.map((r,i)=>[34+i*266/(values.length-1),126-r.kg/max*100]);
  return '<svg class="load-chart" viewBox="0 0 320 155" role="img" aria-label="Gráfico de cargas registradas; pontos amarelos representam cargas reaproveitadas"><line x1="34" y1="26" x2="300" y2="26" stroke="#476354" stroke-dasharray="4 4"/><line x1="34" y1="126" x2="300" y2="126" stroke="#476354"/><text x="2" y="29" fill="#b8c9c0" font-size="10">'+esc(max)+'</text><text x="14" y="129" fill="#b8c9c0" font-size="10">0</text><text x="2" y="12" fill="#b8c9c0" font-size="10">kg</text><polyline fill="none" stroke="#62d9aa" stroke-width="2.5" points="'+pts.map(p=>p.join(',')).join(' ')+'"/>'+pts.map((p,j)=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="4" fill="'+(values[j].estimated?'#ffd47b':'#62d9aa')+'"><title>'+esc(sourceLabel(values[j])+' · '+values[j].kg+' kg · '+(values[j].reps===null?'repetições não informadas':values[j].reps+' reps'))+'</title></circle>').join('')+'<text x="34" y="146" fill="#b8c9c0" font-size="10">'+esc(values[0].date?fmtDate(values[0].date).slice(0,5):'Sessão '+(values[0].n+1))+'</text><text x="300" y="146" text-anchor="end" fill="#b8c9c0" font-size="10">'+esc(values.at(-1).date?fmtDate(values.at(-1).date).slice(0,5):'Sessão '+(values.at(-1).n+1))+'</text></svg>';
}

render();
// Always check the worker script on the network; updating the shell never touches IndexedDB.
if('serviceWorker' in navigator){
  const wasControlled=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
    .then(registration=>registration.update()).catch(console.error);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(!wasControlled||$('#shell-update'))return;
    const notice=document.createElement('aside');
    notice.id='shell-update';notice.className='notice';
    notice.textContent='Atualização do aplicativo disponível. Reabra o aplicativo após concluir o treino.';
    document.body.prepend(notice);
  });
}



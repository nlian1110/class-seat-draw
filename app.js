'use strict';
const $=id=>document.getElementById(id), key=(r,c)=>r+':'+c, coords=k=>k.split(':').map(Number);
const defaultStudents=n=>Array.from({length:n},(_,i)=>({id:String(i+1),name:'',gender:'',note:''}));
const fresh=()=>({className:'2학년 4반',students:defaultStudents(22),rows:4,cols:6,mode:'pair',off:[],locks:{},preset:{},sep:[],gender:'none',drawMode:'random',sound:true,theme:'butter',draftAssignment:null,lastPublished:null});
let state=fresh();try{const saved=localStorage.getItem('seat-draw-v2');if(saved)state={...state,...JSON.parse(saved)}}catch{}
let tool='move', result=state.draftAssignment||null, publicResult=state.lastPublished?.assignment||null, view='main', previewReady=!!state.draftAssignment, selectedSeat=null, moveSelection=null, pendingSeatClick=null, countdownTimer=null, busy=false, announcementId=0, audioRequestId=0;
const save=()=>{try{localStorage.setItem('seat-draw-v2',JSON.stringify(state))}catch{}};
const name=s=>s?.name?s.id+'번 '+s.name:s?s.id+'번':'';
const find=id=>state.students.find(s=>s.id===id);
const allKeys=()=>Array.from({length:state.rows*state.cols},(_,i)=>key(Math.floor(i/state.cols),i%state.cols));
const activeKeys=()=>allKeys().filter(k=>!state.off.includes(k));
const message=(s,error=false)=>{$('status').textContent=s;$('status').classList.toggle('error',error)};
const rosterText=()=>state.students.map(s=>[s.id,s.name,s.gender,s.note].join(', ').replace(/(?:,\s*)+$/,'')).join('\n');
function updateRoster(students){if(!students.length)return message('학생을 한 명 이상 입력하세요.',true);if(students.length>30)return message('학생은 최대 30명까지 입력할 수 있습니다.',true);if(new Set(students.map(s=>s.id)).size!==students.length)return message('중복된 학생 번호가 있습니다.',true);
state.students=students;while(activeKeys().length<students.length&&state.rows<12)state.rows++;while(activeKeys().length<students.length&&state.cols<12)state.cols++;const ids=new Set(students.map(s=>s.id));for(const m of [state.locks,state.preset])for(const k in m)if(!ids.has(m[k]))delete m[k];state.sep=state.sep.filter(([a,b])=>ids.has(a)&&ids.has(b));$('roster').value=rosterText();$('count').value=students.length;result=null;publicResult=null;state.lastPublished=null;state.draftAssignment=null;moveSelection=null;previewReady=false;$('publicStatus').textContent='새로운 자리를 뽑아 볼까요?';render();message('학생 명단을 적용했습니다.');return true}
function parseRoster(){const lines=$('roster').value.split(/\r?\n/).map(l=>l.trim()).filter(Boolean),students=lines.map((line,i)=>{let p=line.split(/[,\t]/).map(x=>x.trim());if(p.length===1){const m=p[0].match(/^(\d+)\s*번?\s+(.+)$/);if(m)return{id:m[1],name:m[2],gender:'',note:''};return /^\d+번?$/.test(line)?{id:line.replace('번',''),name:'',gender:'',note:''}:{id:String(i+1),name:line,gender:'',note:''}}if(/^\d+번?$/.test(p[0]))return{id:p[0].replace('번',''),name:p[1]||'',gender:gender(p[2]),note:p.slice(3).join(', ')};return{id:String(i+1),name:p[0],gender:gender(p[1]),note:p.slice(2).join(', ')}});updateRoster(students)}
function gender(x){return /^(남|남자|남학생|m|male)$/i.test(x||'')?'남':/^(여|여자|여학생|f|female)$/i.test(x||'')?'여':''}
function populate(select, first, val=''){select.replaceChildren();if(first!==null)select.add(new Option(first,''));for(const s of state.students)select.add(new Option(name(s),s.id));select.value=val}
function render(){cancelPendingClick();applyTheme();save();renderPublic();if(view==='settings'&&tool==='move'&&!result)ensureMoveResult(false);$('className').value=state.className;$('studentCount').textContent=state.students.length+'명';$('rows').value=state.rows;$('cols').value=state.cols;$('genderRule').value=state.gender;$('sound').textContent=state.sound?'🔊 효과음 켜짐':'🔇 효과음 꺼짐';$('sound').setAttribute('aria-pressed',String(state.sound));$('roomTitle').textContent=state.className||'우리 반 교실';$('desksNum').textContent=activeKeys().length;$('fixedNum').textContent=Object.keys(state.locks).length;
document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===state.mode));document.querySelectorAll('[data-tool]').forEach(b=>{const selected=b.dataset.tool===tool||(b.dataset.tool==='layout'&&tool==='layoutMove');b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected))});$('physicalMove').setAttribute('aria-pressed',String(tool==='layoutMove'));$('physicalMove').classList.toggle('active',tool==='layoutMove');$('modifyDesk').setAttribute('aria-pressed',String(tool==='layout'));$('modifyDesk').classList.toggle('active',tool==='layout');const editing=['layout','layoutMove'].includes(tool);$('layoutControls').hidden=!editing;$('boardEditActions').hidden=!editing;$('classroomFront').classList.toggle('is-editing',editing);document.querySelector('.workspace').classList.toggle('layout-editing',editing);
$('toolHint').textContent=({move:'학생을 클릭한 뒤 목적지를 선택하세요. 더블 클릭하면 고정됩니다.',lock:'책상을 선택해 고정할 학생을 지정하세요.',layout:'책상을 클릭해 제거하고, 빈칸을 클릭해 추가하세요.',layoutMove:'책상 선택 후 빈 공간 클릭 또는 드래그로 이동하세요.',preset:'책상을 클릭해 발표할 학생을 미리 지정하세요.'})[tool];
const diff=activeKeys().length-state.students.length;$('capacity').textContent=diff>=0?(diff?'여유 '+diff+'석':'인원수 일치'):'책상 '+(-diff)+'개 부족';$('capacity').style.color=diff<0?'#ab4141':'';
$('genderHint').textContent=state.mode==='pair'?'짝꿍 책상에 성별 규칙을 적용합니다. 성별 미입력 학생은 제한하지 않습니다.':'바로 가로·세로로 인접한 책상에 규칙을 적용합니다. 성별 미입력 학생은 제한하지 않습니다.';
const a=$('sepA').value,b=$('sepB').value;populate($('sepA'),'학생 1',a);populate($('sepB'),'학생 2',b);
$('separations').replaceChildren();state.sep.forEach(([a,b],i)=>{const row=document.createElement('div');row.className='sep-item';const txt=document.createElement('span');txt.textContent=name(find(a))+' · '+name(find(b));const del=document.createElement('button');del.textContent='삭제';del.onclick=()=>{state.sep.splice(i,1);invalidate();render()};row.append(txt,del);$('separations').append(row)});
renderGrid($('grid'),false,result);refreshMoveSelection()}
function renderGrid(el,present,assignment,waiting=false){el.className='seat-grid '+state.mode;el.style.gridTemplateColumns='repeat('+state.cols+', minmax(0,1fr))';el.style.gridTemplateRows=present?'repeat('+state.rows+', minmax(0,1fr))':'';el.replaceChildren();
for(const k of allKeys()){const [r,c]=coords(k),off=state.off.includes(k);const desk=document.createElement(present?'div':'button');desk.className='desk';if(!present)desk.dataset.seat=k;if(state.mode==='pair')desk.classList.add(c%2?'pair-right':'pair-left');if(off){desk.classList.add(present||!['layout','layoutMove'].includes(tool)?'invisible':'off');desk.textContent=present?'':'＋';if(!present&&['layout','layoutMove'].includes(tool)){desk.onclick=()=>tool==='layoutMove'?physicalSeatClick(k):toggleDesk(k);desk.setAttribute('aria-label',tool==='layoutMove'?'이동할 빈 공간':'책상 추가')}}
else{const id=present?assignment?.[k]:(tool==='preset'?state.preset[k]||state.locks[k]||assignment?.[k]:assignment?assignment[k]:state.locks[k]);const s=find(id);
if(!present){desk.classList.toggle('fixed',!!state.locks[k]);desk.classList.toggle('preset',(tool==='preset'||tool==='move'&&state.drawMode==='preset')&&!!state.preset[k]&&!state.locks[k]);desk.classList.toggle('assigned',!!assignment?.[k]&&!state.locks[k]&&!(state.preset[k]&&(tool==='preset'||state.drawMode==='preset')));if(tool==='move'){desk.onclick=e=>queueSeatClick(e,k);desk.ondblclick=e=>{e.preventDefault();cancelPendingClick();toggleMoveLock(k)}}else desk.onclick=()=>tool==='layout'?toggleDesk(k):tool==='layoutMove'?physicalSeatClick(k):openSeat(k)}
else if(!s&&!waiting)desk.classList.add('blank');
const title=document.createElement('span');title.textContent=s?(s.name||s.id+'번'):(present?(waiting?'?':'빈자리'):tool==='move'&&assignment?'빈자리':'책상');desk.append(title);const sub=document.createElement('small');sub.textContent=s?(present?(s.name?s.id+'번':''):(state.locks[k]?'🔒 ':(state.preset[k]&&(tool==='preset'||state.drawMode==='preset'))?'✎ ':'')+(s.name?s.id+'번':'')):present?'':(r+1)+'행 '+(c+1)+'열';if(sub.textContent)desk.append(sub);
if(!present){desk.setAttribute('aria-label',(r+1)+'행 '+(c+1)+'열 '+(s?name(s):'빈 책상'));desk.draggable=tool==='layout'||tool==='layoutMove';desk.ondragstart=e=>{e.dataTransfer.setData('text/plain',k);e.dataTransfer.effectAllowed='move'}}
}if(!present&&['layout','layoutMove'].includes(tool)){desk.ondragover=e=>e.preventDefault();desk.ondrop=e=>{e.preventDefault();const from=e.dataTransfer.getData('text/plain');movePhysicalDesk(from,k)}}
el.append(desk)}}
function invalidate(){result=null;publicResult=null;state.lastPublished=null;state.draftAssignment=null;moveSelection=null;previewReady=false;message('');$('publicStatus').textContent='새로운 자리를 뽑아 볼까요?'}
function toggleDesk(k){if(state.off.includes(k))state.off=state.off.filter(x=>x!==k);else{if((state.locks[k]||state.preset[k])&&!confirm('이 책상의 지정 학생도 해제할까요?'))return;state.off.push(k);delete state.locks[k];delete state.preset[k]}invalidate();render()}
function openSeat(k){selectedSeat=k;const [r,c]=coords(k),preset=tool==='preset';$('seatDialogTitle').textContent=(preset?'사전 배치':'자리 고정')+' · '+(r+1)+'행 '+(c+1)+'열';$('seatDialogHint').textContent=preset?'이 학생은 사전 배치 발표에서 해당 자리에 배정됩니다.':'이 학생은 무작위 배정에서도 이 자리에 유지됩니다.';populate($('seatStudent'),'학생 선택', (preset?state.preset:state.locks)[k]||'');$('seatDialog').showModal()}
$('seatDialog').addEventListener('close',()=>{const action=$('seatDialog').returnValue,m=tool==='preset'?state.preset:state.locks;if(action==='remove'){delete m[selectedSeat]}else if(action==='save'){const id=$('seatStudent').value;if(!id)return;if(Object.entries(m).some(([k,v])=>k!==selectedSeat&&v===id)){message('이미 다른 책상에 지정된 학생입니다. 먼저 기존 지정을 해제하세요.',true);return}const other=tool==='preset'?state.locks:state.preset;if((other[selectedSeat]&&other[selectedSeat]!==id)||Object.entries(other).some(([k,v])=>k!==selectedSeat&&v===id)){message('다른 고정석 또는 사전 배치석과 충돌합니다. 기존 지정을 해제하세요.',true);return}m[selectedSeat]=id}else return;invalidate();render()});
function shuffle(xs){const a=[...xs];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function solve(usePreset){const keys=activeKeys(),students=state.students;if(students.length>30)throw Error('학생은 최대 30명까지 입력할 수 있습니다.');if(keys.length<students.length)throw Error('책상이 부족합니다. 책상 수를 늘려 주세요.');const map={...state.locks};if(usePreset)for(const [k,id] of Object.entries(state.preset)){if(map[k]&&map[k]!==id)throw Error('고정석과 사전 배치가 충돌합니다.');map[k]=id}if(new Set(Object.values(map)).size!==Object.values(map).length)throw Error('한 학생이 여러 자리에 지정되어 있습니다.');if(Object.keys(map).some(k=>!keys.includes(k))||Object.values(map).some(id=>!find(id)))throw Error('사용할 수 없는 사전 지정 자리가 있습니다.');
const sep=new Set(state.sep.flatMap(([a,b])=>[a+'|'+b,b+'|'+a])),genderRule=state.gender;
const neighbors={};for(const k of keys){const [r,c]=coords(k);neighbors[k]=keys.filter(j=>j!==k).map(j=>{const [r2,c2]=coords(j);const near=Math.max(Math.abs(r-r2),Math.abs(c-c2))===1;const g=state.mode==='pair'?r===r2&&Math.floor(c/2)===Math.floor(c2/2)&&Math.abs(c-c2)===1:Math.abs(r-r2)+Math.abs(c-c2)===1;return {j,near,g}}).filter(n=>n.near||n.g)}
const gs=Object.fromEntries(students.map(s=>[s.id,s.gender]));const valid=(k,id)=>{if(!id)return true;for(const {j,near,g} of neighbors[k]){const other=map[j];if(!other)continue;if(near&&sep.has(id+'|'+other))return false;if(g&&genderRule!=='none'&&gs[id]&&gs[other]&&(genderRule==='mixed'?gs[id]===gs[other]:gs[id]!==gs[other]))return false}return true};
for(const [k,id] of Object.entries(map))if(!valid(k,id))throw Error('고정석 또는 사전 배치가 성별·거리 조건과 충돌합니다.');
const unused=shuffle(students.map(s=>s.id).filter(id=>!Object.values(map).includes(id)));const free=keys.filter(k=>!Object.hasOwn(map,k));const blankCount=keys.length-students.length;
for(let i=0;i<blankCount;i++)unused.push(null);
if(genderRule==='none'&&!sep.size){shuffle(unused).forEach((id,i)=>map[free[i]]=id);return map}
let steps=0;const started=performance.now();const constrained=new Set(state.sep.flat());
function search(left,remaining){if(!left.length)return true;if(++steps>100000||performance.now()-started>1800)return false;let best=null,candidates=null,maxWeight=-1;for(const k of left){const possible=[...new Set(remaining)].filter(id=>valid(k,id));if(!possible.length)return false;const weight=neighbors[k].filter(n=>Object.hasOwn(map,n.j)).length*10+neighbors[k].length;if(candidates===null||possible.length<candidates.length||possible.length===candidates.length&&weight>maxWeight){best=k;candidates=possible;maxWeight=weight}}
const order=shuffle(candidates).sort((a,b)=>Number(constrained.has(b))-Number(constrained.has(a)));for(const id of order){map[best]=id;const rest=[...remaining];rest.splice(rest.indexOf(id),1);if(search(left.filter(k=>k!==best),rest))return true;delete map[best];if(steps>100000||performance.now()-started>1800)break}return false}
if(!search(free,unused))throw Error('조건을 모두 만족하는 배치를 찾지 못했습니다. 성별 비율, 여유 책상, 고정석 또는 거리 조건을 조정해 주세요.');return map}
function getDraw(){return solve(state.drawMode==='preset')}
function showView(next){view=next;$('publicView').hidden=next!=='main';$('settingsView').hidden=next!=='settings';$('mainTab').setAttribute('aria-selected',String(next==='main'));$('settingsTab').setAttribute('aria-selected',String(next==='settings'));window.scrollTo(0,0);if(next==='settings')render();else{cancelPendingClick();moveSelection=null;renderPublic()}}
function renderPublic(){$('publicTitle').textContent=state.className||'우리 반 교실';$('publicCount').textContent=state.students.length+'명';renderGrid($('publicGrid'),true,publicResult,!publicResult);$('printActions').hidden=!publicResult;if(publicResult)$('publicStatus').textContent='새로운 자리가 발표되었습니다.'}
$('openSettings').onclick=()=>showView('settings');$('mainTab').onclick=()=>showView('main');$('settingsTab').onclick=()=>showView('settings');$('finishSettings').onclick=()=>showView('main');$('publicDraw').onclick=announce;
function audioNotice(text){$('audioNotice').textContent=text;$('audioNotice').hidden=!text}
function stopSound(id){const el=$(id);el.pause();try{el.currentTime=0}catch{}}
function stopSounds(){audioRequestId++;stopSound('countdownAudio');stopSound('testAudio')}
function playSound(id){const el=$(id);el.pause();el.currentTime=0;el.muted=false;el.volume=1;return Promise.resolve(el.play())}
function testSound(){stopSounds();const request=audioRequestId;state.sound=true;render();audioNotice('효과음 테스트 중…');try{playSound('testAudio').then(()=>{if(request===audioRequestId){audioNotice('테스트 소리가 재생됩니다. 안 들리면 브라우저 탭 음소거 및 Windows 볼륨을 확인하세요.');}}).catch(()=>{if(request===audioRequestId)audioNotice('소리를 재생할 수 없습니다. 새 탭으로 열어 다시 시도하거나 브라우저 소리 권한을 확인하세요.')})}catch{audioNotice('소리를 재생할 수 없습니다. 브라우저 소리 권한을 확인하세요.')}}
function confetti(){const box=$('confetti');box.replaceChildren();for(let i=0;i<54;i++){const p=document.createElement('i');p.className='confetti-piece';p.style.left=Math.random()*100+'vw';p.style.background=['#13b5ac','#f5bd5d','#668add','#a889db','#e98572'][i%5];p.style.animationDelay=Math.random()*.5+'s';p.style.setProperty('--drift',(Math.random()*240-120)+'px');box.append(p)}setTimeout(()=>box.replaceChildren(),2800)}
function announce(){if(busy)return;try{const assignment=previewReady&&result?result:getDraw();result=assignment;previewReady=false;busy=true;const id=++announcementId;stopSounds();audioNotice('');$('presentation').hidden=false;$('presentClass').textContent=state.className||'우리 반';$('countdown').hidden=false;$('presentGrid').replaceChildren();let n=3;
 const display=()=>{$('countNumber').textContent=n;$('countNumber').style.animation='none';void $('countNumber').offsetWidth;$('countNumber').style.animation='pop .6s ease-out'};
 display();document.body.style.overflow='hidden';
 let started=false;const startClock=()=>{if(started||announcementId!==id||!busy)return;started=true;countdownTimer=setInterval(()=>{n--;if(n>0){display()}else{clearInterval(countdownTimer);countdownTimer=null;publicResult=assignment;state.draftAssignment=null;state.lastPublished={assignment,date:new Date().toLocaleDateString('ko-KR')};save();renderPublic();renderGrid($('presentGrid'),true,assignment);$('countdown').hidden=true;confetti();busy=false}},1000)};
 if(!state.sound){startClock();return}
 // Directly invoke media playback inside the click handler, not from a timer.
 const failed=()=>{if(announcementId!==id||started)return;stopSound('countdownAudio');audioNotice('효과음 재생이 차단되었거나 준비되지 않았습니다. 상단 소리 테스트를 눌러 확인하세요.');startClock()};
 const timeout=setTimeout(failed,1600);
 try{playSound('countdownAudio').then(()=>{clearTimeout(timeout);startClock()}).catch(()=>{clearTimeout(timeout);failed()})}catch{clearTimeout(timeout);failed()}
 }catch(e){busy=false;message(e.message,true);$('publicStatus').textContent='자리 배치가 준비되지 않았습니다. 설정을 확인해 주세요.'}}
function exitPresent(){if(busy&&state.draftAssignment){result={...state.draftAssignment};previewReady=true}announcementId++;stopSounds();if(countdownTimer)clearInterval(countdownTimer);countdownTimer=null;busy=false;$('presentation').hidden=true;$('confetti').replaceChildren();document.body.style.overflow='';if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});render();showView('main');$('publicStatus').textContent=publicResult?'새로운 자리가 발표되었습니다.':'새로운 자리를 뽑아 볼까요?';message('자리 발표 결과를 확인할 수 있습니다.')}
// Printing is independent of the preview/teacher settings and uses only the announced result.
function printOrder(teacher){return teacher?allKeys().reverse():allKeys()}
function preparePrint(teacher){if(!publicResult)return false;
 const grid=$('printGrid'),room=$('printRoom');room.classList.toggle('teacher-view',teacher);
 $('printTitle').textContent=(state.className?state.className+' ':'')+'자리 배치표';
 $('printMeta').textContent=(teacher?'교탁용 (교사 시점)':'게시용 (학생 시점)')+' · '+state.students.length+'명'+(state.lastPublished?.date?' · '+state.lastPublished.date:'');
 grid.replaceChildren();grid.style.gridTemplateColumns='repeat('+state.cols+',minmax(0,1fr))';grid.style.gridTemplateRows='repeat('+state.rows+',minmax(0,1fr))';
 grid.style.setProperty('--print-name-size',Math.min(22,Math.max(8, Math.min(120/state.cols, 98/state.rows)))+'pt');
 for(const k of printOrder(teacher)){
   const [r,c]=coords(k),desk=document.createElement('div');desk.className='print-desk';
   if(state.off.includes(k)){desk.classList.add('print-space');grid.append(desk);continue}
   if(state.mode==='pair'){
      const partner=c%2?c-1:c+1;
      if(partner<state.cols&&!state.off.includes(key(r,partner)))desk.classList.add((c%2===0)!==teacher?'print-pair-left':'print-pair-right');
   }
   const student=find(publicResult[k]);
   if(student){const title=document.createElement('strong');title.textContent=student.name||student.id+'번';desk.append(title);if(student.name){const number=document.createElement('small');number.textContent=student.id+'번';desk.append(number)}}
   else{desk.classList.add('print-empty');desk.textContent='빈자리'}
   grid.append(desk);
 }
 return true;
}
function printSeating(teacher){if(!preparePrint(teacher))return;document.body.classList.add('printing-seating');window.print()}
window.addEventListener('afterprint',()=>document.body.classList.remove('printing-seating'));
$('printTeacher').onclick=()=>printSeating(true);$('printStudent').onclick=()=>printSeating(false);
// Import a local Excel or CSV student roster, with confirmation before replacing.
let importedRoster=null;
function importStatus(text,error=false){$('importStatus').textContent=text;$('importStatus').classList.toggle('import-error',error)}
$('importRoster').onclick=()=>$('rosterFile').click();
$('rosterFile').onchange=async()=>{
 const file=$('rosterFile').files?.[0];if(!file)return;const input=$('rosterFile');$('importRoster').disabled=true;importStatus('명단을 읽는 중…');
 try{const data=await window.RosterImporter.read(file);importedRoster=data.students;
 const summary=[file.name,data.sheet?'시트: '+data.sheet:'',data.students.length+'명'].filter(Boolean).join(' · ');$('importSummary').textContent=summary;
 const body=$('importBody');body.replaceChildren();for(const student of data.students){const tr=document.createElement('tr');for(const value of [student.id,student.name,student.gender,student.note]){const td=document.createElement('td');td.textContent=value||'—';tr.append(td)}body.append(tr)}
 const different=state.students.length!==data.students.length||data.students.some(s=>{const old=find(s.id);return !old||old.name!==s.name});
 $('importWarning').textContent=(different?'기존 명단을 교체하며, 이전 학생에게 설정된 고정석과 비공개 배정 조건은 초기화합니다.':'기존 학생 번호·이름이 같아 고정석과 비공개 배정 조건을 유지합니다.')+(data.missingGender?' 인식하지 못한 성별 '+data.missingGender+'건은 미입력으로 처리됩니다.':'');
 importStatus(data.students.length+'명 불러오기 완료. 명단을 확인한 뒤 적용하세요.');$('importDialog').showModal();
 }catch(error){importStatus(error.message||'명단을 불러올 수 없습니다.',true)}finally{input.value='';$('importRoster').disabled=false;}
};
$('cancelImport').onclick=()=>{$('importDialog').close();importedRoster=null;importStatus('불러온 명단을 적용하지 않았습니다.')};
$('confirmImport').onclick=()=>{if(!importedRoster)return;const different=state.students.length!==importedRoster.length||importedRoster.some(s=>{const old=find(s.id);return !old||old.name!==s.name});if(different){state.locks={};state.preset={};state.sep=[];state.drawMode='random';$('drawMode').value='random'}const n=importedRoster.length;if(updateRoster(importedRoster)){$('importDialog').close();importedRoster=null;importStatus(n+'명 명단을 적용했습니다.')}};
$('downloadRosterTemplate').onclick=()=>{const blob=new Blob(['\uFEFF번호,이름,성별,메모\r\n'],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='학생명단_양식.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
// Theme choices are stored locally and affect both audience and teacher views.
const THEMES=['butter','mint','sky','lavender','peach'];
function applyTheme(){if(!THEMES.includes(state.theme))state.theme='butter';document.documentElement.dataset.theme=state.theme;document.querySelectorAll('[data-theme-choice]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.themeChoice===state.theme)))}
document.querySelectorAll('[data-theme-choice]').forEach(btn=>btn.onclick=()=>{state.theme=btn.dataset.themeChoice;applyTheme();save()});
// Validate the manually changed layout exactly as the automatic solver would.
function checkAssignment(assignment){
 const keys=activeKeys(),ids=keys.map(k=>assignment[k]).filter(Boolean),expected=state.students.map(s=>s.id);
 if(ids.length!==expected.length||new Set(ids).size!==ids.length||expected.some(id=>!ids.includes(id)))return '학생 명단과 배정 결과가 일치하지 않습니다.';
 for(const [k,id] of Object.entries(state.locks))if(assignment[k]!==id)return '고정석은 먼저 고정을 해제해야 이동할 수 있습니다.';
 if(state.drawMode==='preset')for(const [k,id] of Object.entries(state.preset))if(assignment[k]!==id)return '사전 배치석은 사전 배치에서 먼저 지정을 해제해 주세요.';
 const locations=new Map(keys.filter(k=>assignment[k]).map(k=>[assignment[k],coords(k)]));
 for(const [a,b] of state.sep){const p=locations.get(a),q=locations.get(b);if(p&&q&&Math.max(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1]))===1)return '이동하면 학생 간 거리 조건과 충돌합니다.'}
 if(state.gender!=='none')for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++){
  const a=keys[i],b=keys[j],g1=find(assignment[a])?.gender,g2=find(assignment[b])?.gender;if(!g1||!g2)continue;
  const [r,c]=coords(a),[r2,c2]=coords(b),near=state.mode==='pair'?r===r2&&Math.floor(c/2)===Math.floor(c2/2)&&Math.abs(c-c2)===1:Math.abs(r-r2)+Math.abs(c-c2)===1;
  if(near&&(state.gender==='mixed'?g1===g2:g1!==g2))return '이동하면 성별 배치 조건과 충돌합니다.';
 }
 return '';
}
function ensureMoveResult(report=true){if(result)return true;try{if(publicResult&&!checkAssignment(publicResult)){result={...publicResult};previewReady=false}else{result=getDraw();previewReady=true}return true}catch(e){if(report)message(e.message,true);return false}}
function commitDraft(){state.draftAssignment={...result};previewReady=true;save()}
function cancelPendingClick(){if(pendingSeatClick){clearTimeout(pendingSeatClick.timer);pendingSeatClick=null}}
function selectTool(next){cancelPendingClick();moveSelection=null;tool=next;render();if(next==='move'&&!result)ensureMoveResult(true)}
function refreshMoveSelection(){
 $('moveActions').hidden=tool!=='move';
 $('toggleSelectedLock').disabled=tool!=='move'||!moveSelection||!result?.[moveSelection];
 $('cancelSelection').disabled=!moveSelection;
 document.querySelectorAll('#grid [data-seat]').forEach(d=>{const selected=d.dataset.seat===moveSelection&&['move','layoutMove'].includes(tool);d.classList.toggle('move-selected',selected);if(tool==='move'||tool==='layoutMove')d.setAttribute('aria-pressed',String(selected));else d.removeAttribute('aria-pressed')});
}
function queueSeatClick(e,k){
 // Wait briefly so a double click cannot inadvertently trigger a seat swap.
 if(e.detail===0){cancelPendingClick();studentSeatClick(k);return}
 if(e.detail>1){cancelPendingClick();return}
 if(pendingSeatClick&&pendingSeatClick.key!==k){const previous=pendingSeatClick.key;cancelPendingClick();studentSeatClick(previous)}
 else cancelPendingClick();
 pendingSeatClick={key:k,timer:setTimeout(()=>{pendingSeatClick=null;studentSeatClick(k)},420)};
}
function studentSeatClick(k){
 if(tool!=='move'||!activeKeys().includes(k))return;
 if(!result){if(!ensureMoveResult())return;render()}
 if(!moveSelection){moveSelection=k;refreshMoveSelection();message('이동할 다른 책상을 클릭하세요.');return}
 if(moveSelection===k){moveSelection=null;refreshMoveSelection();message('선택을 취소했습니다.');return}
 const from=moveSelection,next={...result,[from]:result[k]??null,[k]:result[from]??null};
 if(result[from]===result[k]){moveSelection=null;refreshMoveSelection();return}
 const error=checkAssignment(next);if(error){message(error,true);return}
 result=next;moveSelection=null;commitDraft();render();message('자리를 이동했습니다. 다음 발표에 반영됩니다.');
}
function toggleMoveLock(k){
 if(tool!=='move'||!activeKeys().includes(k))return;
 if(!result&&!ensureMoveResult())return;
 const id=result[k];if(!id){message('학생이 배정된 자리만 고정할 수 있습니다.',true);return}
 if(state.locks[k]){delete state.locks[k];moveSelection=null;commitDraft();render();message(name(find(id))+' 자리 고정 해제');return}
 if(Object.entries(state.locks).some(([other,v])=>other!==k&&v===id)||Object.entries(state.preset).some(([other,v])=>other!==k&&v===id)||state.preset[k]&&state.preset[k]!==id){message('다른 고정석 또는 사전 배치석과 충돌합니다.',true);return}
 state.locks[k]=id;moveSelection=null;commitDraft();render();message(name(find(id))+' 자리 고정 완료');
}
function movePhysicalDesk(from,to){
 if(from===to||!activeKeys().includes(from)||!state.off.includes(to)||!allKeys().includes(to))return false;
 state.off=state.off.filter(k=>k!==to);state.off.push(from);for(const m of [state.locks,state.preset])if(m[from]){m[to]=m[from];delete m[from]}invalidate();render();message('책상 위치를 이동했습니다.');return true;
}
function physicalSeatClick(k){
 if(!moveSelection){if(state.off.includes(k)){message('먼저 이동할 책상을 선택하세요.',true);return}moveSelection=k;refreshMoveSelection();message('이동할 빈 공간을 선택하세요.');return}
 if(k===moveSelection){moveSelection=null;refreshMoveSelection();return}
 if(!movePhysicalDesk(moveSelection,k)){if(!state.off.includes(k)){moveSelection=k;refreshMoveSelection();message('이동할 빈 공간을 선택하세요.')}else message('빈 공간을 확인하세요.',true)}
}
$('physicalMove').onclick=()=>selectTool('layoutMove');$('modifyDesk').onclick=()=>selectTool('layout');$('finishLayout').onclick=()=>{if(activeKeys().length<state.students.length){message('책상이 '+(state.students.length-activeKeys().length)+'개 부족합니다. 책상을 추가해 주세요.',true);return}selectTool('move');if(result)message('책상 배치를 적용했습니다. 학생 이동 화면에서 확인하세요.')};
$('toggleSelectedLock').onclick=()=>{if(moveSelection)toggleMoveLock(moveSelection)};
$('cancelSelection').onclick=()=>{cancelPendingClick();moveSelection=null;refreshMoveSelection()};
// controls
$('className').oninput=e=>{state.className=e.target.value;$('roomTitle').textContent=state.className||'우리 반 교실';renderPublic();save()};$('generate').onclick=()=>{const n=Number($('count').value);if(!Number.isInteger(n)||n<1||n>30)return message('인원은 1~30명으로 입력하세요.',true);if(state.students.some(s=>s.name||s.gender||s.note)&&!confirm('기존 명단을 번호 명단으로 바꿀까요?'))return;updateRoster(defaultStudents(n))};$('applyRoster').onclick=parseRoster;
$('editRoster').onclick=()=>{const body=$('rosterBody');body.replaceChildren();for(const s of state.students){const tr=document.createElement('tr');[s.id,s.name,s.gender,s.note].forEach((v,i)=>{const td=document.createElement('td');const input=document.createElement(i===2?'select':'input');if(i===2){['','남','여'].forEach(g=>input.add(new Option(g||'미입력',g)))}input.value=v;input.setAttribute('aria-label',['번호','이름','성별','메모'][i]);td.append(input);tr.append(td)});body.append(tr)}$('rosterDialog').showModal()};$('closeRoster').onclick=()=>$('rosterDialog').close();$('saveRoster').onclick=()=>{const ss=[...$('rosterBody').rows].map((r,i)=>{const values=[...r.querySelectorAll('input,select')].map(x=>x.value.trim());return{id:values[0]||String(i+1),name:values[1],gender:values[2],note:values[3]}});if(updateRoster(ss))$('rosterDialog').close()};
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;invalidate();render()});document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{selectTool(b.dataset.tool);if(b.dataset.tool==='layout')$('layoutControls').scrollIntoView({behavior:'smooth',block:'nearest'})});
$('resize').onclick=()=>{const r=Number($('rows').value),c=Number($('cols').value);if(!Number.isInteger(r)||!Number.isInteger(c)||r<1||c<1||r>12||c>12)return message('행과 열은 1~12로 입력하세요.',true);const keep=k=>{const [a,b]=coords(k);return a<r&&b<c};if([...Object.keys(state.locks),...Object.keys(state.preset)].some(k=>!keep(k))&&!confirm('범위 밖 자리 지정은 해제됩니다. 계속할까요?'))return;state.rows=r;state.cols=c;state.off=state.off.filter(keep);for(const m of [state.locks,state.preset])for(const k in m)if(!keep(k))delete m[k];invalidate();render()};
$('fill').onclick=()=>{state.off=[];invalidate();render()};$('genderRule').onchange=e=>{state.gender=e.target.value;invalidate();render()};$('addSep').onclick=()=>{const a=$('sepA').value,b=$('sepB').value;if(!a||!b||a===b)return message('서로 다른 두 학생을 선택하세요.',true);if(state.sep.some(([x,y])=>x===a&&y===b||x===b&&y===a))return message('이미 추가한 조건입니다.',true);state.sep.push([a,b]);invalidate();render();message('비공개 거리 조건을 추가했습니다.')};
$('presetEdit').onclick=()=>{tool='preset';state.drawMode='preset';$('drawMode').value='preset';invalidate();render();document.querySelector('.workspace').scrollIntoView({behavior:'smooth'})};$('clearPreset').onclick=()=>{if(confirm('모든 사전 배치를 지울까요?')){state.preset={};invalidate();render()}};$('clearLocks').onclick=()=>{if(confirm('모든 고정석을 해제할까요?')){state.locks={};invalidate();render()}};$('drawMode').onchange=()=>{state.drawMode=$('drawMode').value;invalidate();render()};
$('preview').onclick=()=>{try{result=getDraw();state.draftAssignment=null;moveSelection=null;previewReady=true;tool='move';render();message('미리보기 완료. 발표를 시작하면 같은 결과가 공개됩니다.')}catch(e){message(e.message,true)}};$('draw').onclick=()=>{showView('main');announce()};$('exitPresent').onclick=exitPresent;$('presentFullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else $('presentation').requestFullscreen?.().catch(()=>{})};document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('presentation').hidden)exitPresent()});
$('sound').onclick=()=>{state.sound=!state.sound;if(!state.sound){stopSounds();audioNotice('효과음을 껐습니다.')}else{testSound();}render()};$('testSound').onclick=testSound;$('reset').onclick=()=>{if(confirm('학생 정보, 배치, 조건을 모두 초기화할까요?')){state=fresh();tool='move';$('drawMode').value='random';$('roster').value=rosterText();$('count').value=state.students.length;invalidate();render()}};
$('roster').value=rosterText();$('count').value=state.students.length;$('drawMode').value=state.drawMode;render();

'use strict';
// Local Excel/CSV reader. Student data never leaves this browser.
(function(){
const decoder=new TextDecoder('utf-8');
const MAX_PART=12*1024*1024;
const xml=source=>{const doc=new DOMParser().parseFromString(source,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('엑셀 파일 내부 형식을 읽을 수 없습니다.');return doc};
const nodes=(root,tag)=>Array.from(root.getElementsByTagNameNS('*',tag));
const textNodes=(node,tag)=>nodes(node,tag).map(n=>n.textContent||'').join('');
function zipReader(buffer){
 const view=new DataView(buffer),bytes=new Uint8Array(buffer);
 let eocd=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break}}
 if(eocd<0)throw Error('올바른 .xlsx 파일이 아닙니다. Excel에서 .xlsx로 다시 저장해 주세요.');
 let cursor=view.getUint32(eocd+16,true),count=view.getUint16(eocd+10,true),parts=new Map();
 if(count>5000)throw Error('엑셀 파일에 너무 많은 데이터가 있습니다.');
 for(let i=0;i<count;i++){
  if(cursor+46>bytes.length||view.getUint32(cursor,true)!==0x02014b50)throw Error('엑셀 압축 파일을 읽을 수 없습니다.');
  const flags=view.getUint16(cursor+8,true),method=view.getUint16(cursor+10,true),size=view.getUint32(cursor+20,true),expanded=view.getUint32(cursor+24,true),nameLen=view.getUint16(cursor+28,true),extra=view.getUint16(cursor+30,true),comment=view.getUint16(cursor+32,true),offset=view.getUint32(cursor+42,true);
  const name=decoder.decode(bytes.subarray(cursor+46,cursor+46+nameLen));parts.set(name,{flags,method,size,expanded,offset});cursor+=46+nameLen+extra+comment;
 }
 return async function get(path){
  const p=parts.get(path);if(!p)return null;if(p.flags&1)throw Error('암호가 설정된 엑셀 파일은 지원하지 않습니다.');
  if(p.expanded>MAX_PART||p.size>MAX_PART)throw Error('명단 파일이 너무 큽니다.');
  if(p.offset+30>bytes.length||view.getUint32(p.offset,true)!==0x04034b50)throw Error('엑셀 파일을 열 수 없습니다.');
  const start=p.offset+30+view.getUint16(p.offset+26,true)+view.getUint16(p.offset+28,true);if(start+p.size>bytes.length)throw Error('엑셀 파일이 손상되었습니다.');
  const compressed=bytes.subarray(start,start+p.size);
  if(p.method===0)return decoder.decode(compressed);
  if(p.method!==8||typeof DecompressionStream==='undefined')throw Error('이 브라우저에서는 엑셀 압축 형식을 지원하지 않습니다. CSV 파일을 사용해 주세요.');
  const result=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  if(result.byteLength>MAX_PART)throw Error('명단 파일이 너무 큽니다.');
  return decoder.decode(result);
 };
}
const normalizePath=(base,target)=>{const result=[];for(const p of (target.startsWith('/')?target.slice(1):base+'/'+target).split('/')){if(p==='..')result.pop();else if(p&&p!=='.')result.push(p)}return result.join('/')};
function columnIndex(ref){const m=String(ref||'').match(/^[A-Z]+/i);if(!m)return -1;return [...m[0].toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1}
async function readXlsx(buffer){
 const get=zipReader(buffer),wb=await get('xl/workbook.xml');if(!wb)throw Error('엑셀 통합 문서를 찾을 수 없습니다.');
 const rels=await get('xl/_rels/workbook.xml.rels');const relationships=rels?nodes(xml(rels),'Relationship'):[],sheets=nodes(xml(wb),'sheet');
 if(!sheets.length)throw Error('엑셀 시트가 없습니다.');
 const sheet=sheets.find(s=>s.getAttribute('state')!=='hidden'&&s.getAttribute('state')!=='veryHidden')||sheets[0];
 const relId=sheet.getAttribute('r:id')||sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
 const relationship=relationships.find(r=>r.getAttribute('Id')===relId);
 const path=relationship?normalizePath('xl',relationship.getAttribute('Target')||''):'xl/worksheets/sheet1.xml';
 const source=await get(path);if(!source)throw Error('첫 번째 시트의 데이터를 찾을 수 없습니다.');
 const shared=await get('xl/sharedStrings.xml');const strings=shared?nodes(xml(shared),'si').map(si=>textNodes(si,'t')):[];
 const rows=[];for(const row of nodes(xml(source),'row')){
  const arr=[];for(const cell of nodes(row,'c')){
   let idx=columnIndex(cell.getAttribute('r'));if(idx<0)idx=arr.length;if(idx>200)continue;
   const type=cell.getAttribute('t');let value=type==='inlineStr'?textNodes(cell,'t'):textNodes(cell,'v');
   if(type==='s')value=strings[Number(value)]??'';
   if(type==='e')continue;
   arr[idx]=String(value??'').trim();
  }if(arr.some(v=>v))rows.push(Array.from(arr,v=>v||''));
  if(rows.length>2000)throw Error('명단이 너무 깁니다. 해당 학급만 있는 첫 번째 시트를 사용하세요.');
 }
 return {rows,sheet:sheet.getAttribute('name')||'첫 시트'};
}
function parseCsv(input){
 const text=input.replace(/^\uFEFF/,'');const line=text.split(/\r?\n/).find(l=>l.trim())||'';const delimiter=line.includes('\t')?'\t':',';
 let rows=[],row=[],field='',quoted=false;for(let i=0;i<text.length;i++){
 const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++}else if(quoted||field==='')quoted=!quoted;else field+=c}
 else if(!quoted&&c===delimiter){row.push(field.trim());field=''}
 else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field.trim());if(row.some(Boolean))rows.push(row);row=[];field=''}
 else field+=c;}
 if(quoted)throw Error('CSV 파일의 따옴표가 닫혀 있지 않습니다.');row.push(field.trim());if(row.some(Boolean))rows.push(row);return rows;
}
const aliases={id:['번호','학번','학생번호','출석번호','학생id','id','no','number'],name:['이름','성명','학생명','학생이름','성함','name','student'],gender:['성별','남녀','남여','sex','gender'],note:['메모','비고','특이사항','참고','note','memo','remarks']};
function headerKind(value){const clean=String(value||'').toLowerCase().replace(/[\s._:()（）*]+/g,'');return Object.keys(aliases).find(k=>aliases[k].includes(clean))}
const normalizeGender=value=>/^(남|남자|남학생|m|male)$/i.test(String(value||'').trim())?'남':/^(여|여자|여학생|f|female)$/i.test(String(value||'').trim())?'여':'';
function rosterFromRows(rows){
 const cleaned=rows.map(r=>Array.from(r,v=>String(v??'').replace(/\r?\n/g,' ').trim())).filter(r=>r.some(Boolean));if(!cleaned.length)throw Error('파일에 학생 명단이 없습니다.');
 let headerIndex=-1,columns={};
 for(let i=0;i<Math.min(cleaned.length,15);i++){const mapping={};cleaned[i].forEach((v,c)=>{const k=headerKind(v);if(k&&mapping[k]===undefined)mapping[k]=c});
  if(mapping.name!==undefined||mapping.id!==undefined){headerIndex=i;columns=mapping;break}
 }
 if(headerIndex<0){
  const first=cleaned[0],firstNonempty=first.findIndex(Boolean);if(firstNonempty<0)throw Error('파일에 학생 명단이 없습니다.');
  if(/^\d+번?$/.test(first[firstNonempty]))columns={id:firstNonempty,name:firstNonempty+1,gender:firstNonempty+2,note:firstNonempty+3};
  else columns={name:firstNonempty,gender:firstNonempty+1,note:firstNonempty+2};
 }
 const get=(r,key)=>columns[key]===undefined?'':(r[columns[key]]||'').trim();
 const students=[];let missingGender=0;
 for(const row of cleaned.slice(headerIndex+1)){
  const n=get(row,'name'),rawId=get(row,'id'),g=get(row,'gender'),note=get(row,'note');
  if(!n&&!rawId)continue;
  if(!n&&rawId&&!/^\d+번?$/.test(rawId))continue;
  if(/^(합계|총계|소계|총원|합 계)$/.test(n)||/^(합계|총계|소계)$/.test(rawId))continue;
  const id=rawId.replace(/번$/,'').trim()||String(students.length+1);
  if(!normalizeGender(g)&&g)missingGender++;
  students.push({id,name:n,gender:normalizeGender(g),note});
 }
 if(!students.length)throw Error('학생 번호 또는 이름이 있는 행을 찾지 못했습니다. 첫 행에 번호, 이름, 성별, 메모를 입력해 주세요.');
 if(students.length>30)throw Error('학생 '+students.length+'명: 최대 30명까지 불러올 수 있습니다. 해당 학급 명단만 남겨 주세요.');
 if(new Set(students.map(s=>s.id)).size!==students.length)throw Error('학생 번호가 중복되어 있습니다. 파일에서 중복 번호를 확인해 주세요.');
 return {students,missingGender};
}
async function read(file){
 if(file.size>10*1024*1024)throw Error('파일 크기는 10MB 이하로 선택해 주세요.');const buffer=await file.arrayBuffer();let data;
 if(/\.xlsx$/i.test(file.name))data=await readXlsx(buffer);
 else if(/\.(csv|tsv)$/i.test(file.name)){let input;try{input=new TextDecoder('utf-8',{fatal:true}).decode(buffer)}catch{input=new TextDecoder('euc-kr').decode(buffer)}data={rows:parseCsv(input),sheet:null}}
 else throw Error('Excel .xlsx 또는 CSV 파일을 선택해 주세요. .xls 파일은 Excel에서 .xlsx로 다시 저장해 주세요.');
 return {...rosterFromRows(data.rows),sheet:data.sheet};
}
window.RosterImporter={read,rosterFromRows,parseCsv,zipReader,readXlsx};
})();

import { tools, byId } from './catalog.js';
import * as E from './engine.js';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { icon } from './icons.js';
import './theme.js';
const $ = s => document.querySelector(s);
let current = null, selected = [], signature = null;
const dialog = $('#toolDialog');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function setStatus(message, error = false) { $('#status').textContent = message; $('#status').classList.toggle('status-error', error); }
function input(id, label, placeholder = '', value = '') { return `<label>${label}<input id="${id}" placeholder="${placeholder}" value="${escape(value)}"></label>`; }
function textarea(id, label, placeholder = '') { return `<label style="width:100%">${label}<textarea id="${id}" placeholder="${placeholder}"></textarea></label>`; }
function selectFile(accept, multiple = false, capture = false) { return `<label style="width:100%">Choose ${multiple ? 'files' : 'a file'}<input id="files" type="file" accept="${accept}" ${multiple?'multiple':''} ${capture?'capture="environment"':''}></label>`; }
const pdf = '.pdf,application/pdf', images = 'image/png,image/jpeg';
function remember(action) { const recent = JSON.parse(localStorage.getItem('aipdf-recent') || '[]'); recent.unshift({ action, name: selected.map(f => f.name).join(', ') || 'Text', at: Date.now() }); localStorage.setItem('aipdf-recent', JSON.stringify(recent.slice(0,12))); renderRecent(); }
function renderRecent() { const recent = JSON.parse(localStorage.getItem('aipdf-recent') || '[]'); $('#recentList').innerHTML = recent.length ? recent.map(r => `<div class="recent-item"><b>${escape(r.action)}</b> · ${escape(r.name)}<br><small>${new Date(r.at).toLocaleString()}</small></div>`).join('') : '<p>No recent activity yet.</p>'; }
function renderCatalog(filter='All Tools') { $('#catalog').innerHTML = [...new Set(tools.map(t=>t[3]))].filter(c=>filter==='All Tools'||c===filter).map(category=>`<h2 class="group-label">${category}</h2><div class="tool-grid">${tools.filter(t=>t[3]===category).map(t=>`<button class="tile" style="--color:${t[5]}" data-tool="${t[0]}"><span class="tile-icon"><span class="material-symbols-rounded" aria-hidden="true">${icon(t[4])}</span></span><span class="tile-title">${escape(t[1])}</span><span class="tile-subtitle">${escape(t[2])}</span></button>`).join('')}</div>`).join(''); document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>openTool(b.dataset.tool)); }
function renderFilters() { const filters=['All Tools',...new Set(tools.map(t=>t[3]))]; $('#filters').innerHTML=filters.map((f,i)=>`<button class="${i?'':'active'}" data-filter="${f}">${f}</button>`).join(''); document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));renderCatalog(b.dataset.filter)}); }
function optionsFor(id) {
  const needsPdf = !['images','txt','camera','markdown','html','signature','ai-pdf','refine'].includes(id);
  const multi = id==='merge'||id==='images'||id==='camera';
  let fields = needsPdf ? selectFile(pdf,multi) : ['images','camera'].includes(id) ? selectFile(images,true,id==='camera') : '';
  if(needsPdf) fields += input('sourcePassword','Source PDF password (if required)');
  if (['txt','markdown','html','ai-pdf','refine'].includes(id)) fields += textarea('source','Your content','Paste text here or choose a text file below') + selectFile('.txt,.md,.markdown,.html,text/plain,text/markdown,text/html');
  if(id==='split') fields+=input('range','Page range','1-3,5');
  if(id==='organize') fields+=input('order','New page order','3,1,2 (omit pages to delete)')+input('rotations','Optional output page rotations','1:90,2:180');
  if(id==='rotate') fields+='<label>Rotation<select id="angle"><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label>';
  if(id==='viewer'||id==='sign'||id==='editor'||id==='redact') fields+=input('page','Page number','1','1');
  if(id==='watermark') fields+=input('watermark','Watermark text','CONFIDENTIAL');
  if(id==='editor') fields+=textarea('annotation','Text to add')+input('x','Horizontal position','50','50')+input('y','Vertical position from bottom','100','100');
  if(id==='sign'||id==='signature') fields+='<label>Draw your signature</label><canvas id="signatureCanvas" class="signature-canvas" width="500" height="160" aria-label="Signature drawing area"></canvas><button type="button" id="clearSignature">Clear drawing</button>';
  if(id==='sign') fields+=input('signX','Left position','45','45')+input('signY','Bottom position','55','55')+input('signWidth','Width','180','180')+input('signHeight','Height','65','65')+input('stamp','Optional stamp text','APPROVED');
  if(id==='protect') fields+=input('userPassword','Open password')+input('ownerPassword','Owner password');
  if(id==='redact') fields+='<p class="ai-consent">This tool makes a flattened image copy, removing the original text layer. Select the blacked-out area as percentages of the page, measured from the top left.</p>'+input('x','Left %','10','10')+input('y','Top %','10','10')+input('w','Width %','30','30')+input('h','Height %','10','10');
  if(id==='chat') fields+=textarea('question','Your question','What does this document say about…');
  if(id==='summary') fields+=textarea('question','Optional focus','Key facts, action items and dates');
  if(id==='refine') fields+=input('mode','Desired style','Professional','Professional');
  if(['ai-pdf','refine','chat','summary'].includes(id)) fields+='<label class="ai-consent"><input id="consent" type="checkbox"> I agree to send my entered or extracted text to the AI provider. Free-tier requests may be used by the provider to improve its services. I will avoid confidential content.</label>';
  return fields;
}
function openTool(id) { current=byId(id); selected=[]; signature=null; $('#dialogCategory').textContent=current[3].toUpperCase(); $('#dialogTitle').textContent=current[1]; $('#dialogSubtitle').textContent=current[2]; $('#toolFields').innerHTML=`<div class="field-row">${optionsFor(id)}</div><div class="field-row"><button class="run-button" id="run">${id==='viewer'?'Open preview':id==='signature'?'Save signature':'Process and download'}</button></div><div id="preview"></div>`; setStatus(''); dialog.showModal(); $('#closeDialog').focus(); const file=$('#files'); if(file) file.onchange=async()=>{selected=[...file.files];setStatus(selected.map(f=>f.name).join(', '));if(id==='form')await showFormFields();}; $('#run').onclick=()=>runTool(id); if($('#signatureCanvas'))setupSignature(); }
function setupSignature(){const canvas=$('#signatureCanvas'),ctx=canvas.getContext('2d');ctx.lineWidth=3;ctx.lineCap='round';ctx.strokeStyle='#15233d';let drawing=false;const point=e=>{let r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]};canvas.onpointerdown=e=>{drawing=true;canvas.setPointerCapture(e.pointerId);const [x,y]=point(e);ctx.beginPath();ctx.moveTo(x,y)};canvas.onpointermove=e=>{if(!drawing)return;const [x,y]=point(e);ctx.lineTo(x,y);ctx.stroke()};canvas.onpointerup=()=>drawing=false;$('#clearSignature').onclick=()=>ctx.clearRect(0,0,canvas.width,canvas.height);}
async function showFormFields(){try{const fields=await E.formFields(selected[0]);$('#preview').innerHTML=fields.length?fields.map(f=>`<label class="field-row">${escape(f.name)} ${f.type==='checkbox'?`<input type="checkbox" class="form-field" data-name="${escape(f.name)}">`:f.type==='select'?`<select class="form-field" data-name="${escape(f.name)}">${f.options.map(o=>`<option>${escape(o)}</option>`).join('')}</select>`:`<input class="form-field" data-name="${escape(f.name)}" aria-label="${escape(f.name)}">`}</label>`).join(''):'<p>No fillable form fields found in this PDF.</p>';}catch(e){setStatus(e.message,true)}}
async function runTool(id) { const file=selected[0]; $('#run').disabled=true;setStatus('Processing locally…');try{E.setSourcePassword($('#sourcePassword')?.value);let output,filename=`${id}.pdf`,type='application/pdf',message='Done. Your download is ready.'; const source=$('#source')?.value || (file && ['txt','markdown','html','ai-pdf','refine'].includes(id) ? await file.text() : '');
  if(id==='images'||id==='camera')output=await E.imagesPdf(selected);
  else if(id==='txt') output=await E.textPdf(source,'Text document');
  else if(id==='markdown') output=await E.richPdf(DOMPurify.sanitize(marked.parse(source)),'Markdown document');
  else if(id==='html') output=await E.richPdf(DOMPurify.sanitize(source),'HTML document');
  else if(id==='extract'){output=await E.extractText(file,true);filename='extracted.txt';type='text/plain';}
  else if(id==='pdf-image'){output=await E.pdfImages(file);filename='pdf-pages.zip';type='application/zip';}
  else if(id==='merge')output=await E.merge(selected);
  else if(id==='split')output=await E.split(file,$('#range').value);
  else if(id==='organize')output=await E.organize(file,$('#order').value,$('#rotations').value);
  else if(id==='rotate')output=await E.rotate(file,Number($('#angle').value));
  else if(id==='compress'){let r=await E.compress(file);output=r.bytes;message=`Original: ${r.before.toLocaleString()} bytes. Result: ${r.after.toLocaleString()} bytes. ${r.after<r.before?'Size reduced.':'This PDF could not be made smaller without changing its content.'}`;}
  else if(id==='protect')output=await E.protect(file,$('#userPassword').value,$('#ownerPassword').value);
  else if(id==='watermark')output=await E.watermark(file,$('#watermark').value);
  else if(id==='editor')output=await E.addText(file,$('#annotation').value,Number($('#page').value),Number($('#x').value),Number($('#y').value));
  else if(id==='form'){const values={};document.querySelectorAll('.form-field').forEach(x=>values[x.dataset.name]=x.type==='checkbox'?x.checked:x.value);output=await E.fillForm(file,values);}
  else if(id==='sign'||id==='signature'){const canvas=$('#signatureCanvas');const data=Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),c=>c.charCodeAt(0));if(id==='signature'){output=data;filename='signature.png';type='image/png'}else output=await E.sign(file,data,Number($('#page').value),Number($('#signX').value),Number($('#signY').value),Number($('#signWidth').value),Number($('#signHeight').value),$('#stamp').value);}
  else if(id==='redact'){const region={};for(const k of ['x','y','w','h'])region[k]=Number($(`#${k}`).value)/100;if(Object.values(region).some(v=>!Number.isFinite(v)||v<0||v>1)||region.x+region.w>1||region.y+region.h>1)throw Error('Enter a redaction area within the page.');output=await E.redact(file,Number($('#page').value),region);}
  else if(id==='viewer'){const r=await E.renderPage(file,Number($('#page').value));$('#preview').replaceChildren(r.canvas);message=`Showing page ${$('#page').value} of ${r.count}.`;}
  else if(['ai-pdf','refine','chat','summary'].includes(id)){if(!$('#consent').checked)throw Error('Agree to the AI data notice before continuing.');const text=['ai-pdf','refine'].includes(id)?source:await E.extractText(file,false);const question=id==='chat'?$('#question').value:id==='summary'?($('#question').value||'Create an executive brief with key facts, action items and dates.'):id==='refine'?`Refine this text in a ${$('#mode').value} style.`:'Structure this text as a useful document.';const ai=await requestAi(text,question);if(id==='ai-pdf'){output=await E.textPdf(ai,'AI document')}else{output=ai;filename=id==='refine'?'refined.txt':`${id}-answer.txt`;type='text/plain';$('#preview').textContent=ai;}}
  else throw Error('This feature is not available in the browser build.');
  if(output){E.download(output,filename,type);remember(current[1])}setStatus(message);
}catch(error){setStatus(error instanceof Error?error.message:String(error),true)}finally{$('#run').disabled=false}}
async function requestAi(text,question){const url=import.meta.env.VITE_AI_URL;if(!url)throw Error('AI service is not connected yet.');if(!text.trim())throw Error('Enter text or use a PDF with selectable text.');if(text.length>30000)throw Error('AI text exceeds 30,000 characters. Choose a shorter section.');if(question.length>1000)throw Error('Question exceeds 1,000 characters.');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);try{const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,question}),signal:controller.signal});if(!response.ok)throw Error(response.status===429?'Daily AI allowance reached.':'AI is temporarily unavailable.');const data=await response.json();if(typeof data.text!=='string')throw Error('Invalid AI response.');return data.text}finally{clearTimeout(timer)}}
$('#closeDialog').onclick=()=>dialog.close();$('#clearHistory').onclick=()=>{localStorage.removeItem('aipdf-recent');renderRecent()};renderFilters();renderCatalog();renderRecent();const query=new URLSearchParams(location.search).get('tool');if(byId(query))openTool(query);

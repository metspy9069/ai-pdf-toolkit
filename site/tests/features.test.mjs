import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const base = 'http://127.0.0.1:4174';
const ids = ['images','txt','extract','camera','pdf-image','markdown','html','organize','merge','split','compress','rotate','viewer','sign','form','editor','watermark','signature','protect','redact','ai-pdf','refine','chat','summary'];
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');

async function fixtures() {
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  for(let n=0;n<2;n++){const page=doc.addPage([400,500]);page.drawText(`TEST SECRET SAMPLE PAGE ${n+1}`,{x:40,y:420,font,size:14});}
  const form=await PDFDocument.create(); const page=form.addPage([400,500]);const field=form.getForm().createTextField('Full Name');field.addToPage(page,{x:40,y:350,width:180,height:25});
  return {pdf:Buffer.from(await doc.save()),form:Buffer.from(await form.save())};
}
async function waitServer(){for(let i=0;i<50;i++){try{if((await fetch(`${base}/app.html`)).ok)return}catch{}await new Promise(r=>setTimeout(r,200))}throw Error('Vite did not start')}

test('all catalog tools execute or preview with real files', {timeout:240000}, async()=>{
  const child=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4174'],{cwd:process.cwd(),env:{...process.env,VITE_AI_URL:`${base}/ai`},stdio:'ignore'});
  let browser;
  try{
    await waitServer();browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
    const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route(`${base}/ai`, route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({text:'Generated response for testing.'})}));
    const {pdf,form}=await fixtures();let encrypted;await page.goto(`${base}/app.html`);assert.equal(await page.locator('[data-tool]').count(),24);
    for(const id of ids){
      await page.locator(`[data-tool="${id}"]`).click();const files=page.locator('#files');
      if(await files.count()){
        if(['images','camera'].includes(id))await files.setInputFiles({name:'sample.png',mimeType:'image/png',buffer:picture});
        else if(['txt','markdown','html','ai-pdf','refine'].includes(id))await page.locator('#source').fill(id==='html'?'<h1>Report</h1><p>Content</p>':'Simple test content');
        else await files.setInputFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:id==='form'?form:pdf});
      }
      if(id==='merge')await files.setInputFiles([{name:'one.pdf',mimeType:'application/pdf',buffer:pdf},{name:'two.pdf',mimeType:'application/pdf',buffer:pdf}]);
      if(id==='split')await page.locator('#range').fill('1');
      if(id==='organize')await page.locator('#order').fill('2,1');
      if(id==='watermark')await page.locator('#watermark').fill('DRAFT');
      if(id==='editor')await page.locator('#annotation').fill('Note');
      if(id==='protect'){await page.locator('#userPassword').fill('readerpass');await page.locator('#ownerPassword').fill('ownerpass')}
      if(id==='chat')await page.locator('#question').fill('What is this document?');
      if(['ai-pdf','refine','chat','summary'].includes(id))await page.locator('#consent').check();
      if(id==='form'){await page.locator('.form-field').first().waitFor();await page.locator('.form-field').first().fill('Jane Example')}
      const download=id==='viewer'?null:page.waitForEvent('download',{timeout:30000});
      await page.locator('#run').click();if(download){const item=await download;const path=await item.path();assert.ok(path?.length>0,`${id} download missing`);const data=readFileSync(path);assert.ok(data.length>0,`${id} output empty`);
        if(id==='protect'){encrypted=data;await assert.rejects(PDFDocument.load(data),/encrypted|password/i)}
        if(id==='redact'){const result=await pdfjs.getDocument({data:new Uint8Array(data)}).promise;let text='';for(let n=1;n<=result.numPages;n++){const content=await(await result.getPage(n)).getTextContent();text+=content.items.map(x=>x.str).join(' ')}assert.ok(!text.includes('TEST SECRET'), 'redacted document retains source text')}
        if(id==='form'){const output=await PDFDocument.load(data);assert.equal(output.getForm().getTextField('Full Name').getText(),'Jane Example')}
      }
      await page.locator('#status').filter({hasText:/Done|Original:|Showing page/}).waitFor({timeout:30000});
      const status=await page.locator('#status').innerText();const classes=await page.locator('#status').getAttribute('class');assert.ok(!classes?.includes('status-error'),`${id}: ${status}`);
      await page.locator('#closeDialog').click();
    }
    await page.locator('[data-tool="rotate"]').click();await page.locator('#files').setInputFiles({name:'protected.pdf',mimeType:'application/pdf',buffer:encrypted});await page.locator('#sourcePassword').fill('readerpass');const unlocked=page.waitForEvent('download');await page.locator('#run').click();const rotated=await unlocked;assert.ok((await rotated.path()).length>0);await page.locator('#closeDialog').click();
    await page.locator('[data-tool="rotate"]').click();await page.locator('#files').setInputFiles({name:'invalid.pdf',mimeType:'application/pdf',buffer:Buffer.from('not a pdf')});await page.locator('#run').click();await page.locator('#status.status-error').waitFor();await page.locator('#closeDialog').click();
    const large=join(tmpdir(),'aipdf-large-test.pdf');writeFileSync(large,Buffer.alloc(50*1024*1024+1));try{await page.locator('[data-tool="rotate"]').click();await page.locator('#files').setInputFiles(large);await page.locator('#run').click();await page.locator('#status.status-error').filter({hasText:'50 MB'}).waitFor();await page.locator('#closeDialog').click()}finally{unlinkSync(large)}
    assert.deepEqual(errors,[]);
  }finally{await browser?.close();child.kill()}
});

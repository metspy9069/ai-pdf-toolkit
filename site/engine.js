import { PDFDocument, PDFCheckBox, PDFDropdown, PDFOptionList, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/build/pdf.mjs';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';
import Tesseract from 'tesseract.js';
import { optimize, encrypt, decrypt, inspect, configure } from '@arshad-shah/qpdf-wasm';
import wasmUrl from '@arshad-shah/qpdf-wasm/qpdf.wasm?url';
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
configure({ wasmUrl });

export const MAX_FILE_SIZE = 50 * 1024 * 1024;
let sourcePassword = '';
export function setSourcePassword(value) { sourcePassword = value || ''; }
export async function readBytes(file) {
  if (!file) throw Error('Choose a file first.');
  if (file.size > MAX_FILE_SIZE) throw Error('The 50 MB browser limit was exceeded.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!sourcePassword) return bytes;
  const state = await inspect(bytes);
  return state.encrypted ? (await decrypt(bytes, sourcePassword)).bytes : bytes;
}
export async function load(file) { return PDFDocument.load(await readBytes(file)); }
export function download(data, name, type = 'application/pdf') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function renderPage(file, pageNumber = 1, scale = 1.5) {
  const doc = await pdfjs.getDocument({ data: await readBytes(file) }).promise;
  if (pageNumber < 1 || pageNumber > doc.numPages) throw Error('Page number is outside the PDF.');
  const page = await doc.getPage(pageNumber); const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  return { canvas, count: doc.numPages, viewport };
}
export async function extractText(file, useOcr = false) {
  const doc = await pdfjs.getDocument({ data: await readBytes(file) }).promise;
  const result = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i); const content = await page.getTextContent();
    let text = content.items.map(item => item.str).join(' ').trim();
    if (!text && useOcr) {
      const viewport = page.getViewport({ scale: 1.6 }); const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      text = (await Tesseract.recognize(canvas, 'eng', {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr',
        langPath: '/ocr',
        workerBlobURL: false,
        gzip: false,
      })).data.text.trim();
    }
    result.push(`Page ${i}\n${text}`);
  }
  return result.join('\n\n');
}
export async function textPdf(text, title = 'Document') {
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold); let page = doc.addPage([595, 842]); let y = 795;
  page.drawText(title.slice(0, 65), { x: 48, y, size: 22, font: bold, color: rgb(.06, .1, .2) }); y -= 44;
  for (const raw of text.split(/\r?\n/)) {
    const words = raw.split(/\s+/); let line = '';
    for (const word of words) {
      if (font.widthOfTextAtSize(`${line} ${word}`, 11) > 490 && line) { if (y < 55) { page = doc.addPage([595, 842]); y = 790; } page.drawText(line, { x: 48, y, size: 11, font }); y -= 17; line = ''; }
      line += (line ? ' ' : '') + word;
    }
    if (y < 55) { page = doc.addPage([595, 842]); y = 790; }
    if (line) page.drawText(line, { x: 48, y, size: 11, font }); y -= 19;
  }
  return doc.save();
}
export async function richPdf(html, title) {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const blocks = [...body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,pre,blockquote')]
    .filter(el => !el.parentElement?.closest('p,li,pre,blockquote'))
    .map(el => ({ tag: el.tagName.toLowerCase(), text: el.textContent.trim() }))
    .filter(item => item.text);
  if (!blocks.length) blocks.push({ tag: 'p', text: body.textContent.trim() });
  const doc = await PDFDocument.create(), regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), mono = await doc.embedFont(StandardFonts.Courier);
  let page = doc.addPage([595,842]), y = 794;
  const newPage = () => { page = doc.addPage([595,842]); y = 794; };
  page.drawText(title, { x: 48, y, size: 20, font: bold, color: rgb(.06,.1,.2) }); y -= 45;
  for (const block of blocks) {
    const heading = /^h[1-6]$/.test(block.tag), size = heading ? Math.max(13,25-Number(block.tag[1])*2) : block.tag==='pre' ? 10 : 11;
    const font = heading ? bold : block.tag==='pre' ? mono : regular, leading = size+6;
    const left = block.tag==='li' || block.tag==='blockquote' ? 66 : 48, width = 595-left-48;
    const raw = (block.tag==='li' ? '• ' : block.tag==='blockquote' ? '“' : '') + block.text;
    if (y < 70+leading*2) newPage();
    for (const paragraph of raw.split(/\r?\n/)) {
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        if (!word) continue;
        const trial = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(trial,size)>width && line) { if (y<55) newPage(); page.drawText(line,{x:left,y,size,font}); y-=leading; line=word; }
        else line=trial;
      }
      if (line) { if (y<55) newPage(); page.drawText(line,{x:left,y,size,font}); y-=leading; }
    }
    y -= heading ? 10 : 7;
  }
  return doc.save();
}
export async function imagesPdf(files) {
  const doc = await PDFDocument.create();
  for (const file of files) {
    const data = await readBytes(file); const image = /png/i.test(file.type) ? await doc.embedPng(data) : await doc.embedJpg(data);
    const [width, height] = [image.width, image.height]; const scale = Math.min(595 / width, 842 / height);
    const page = doc.addPage([595, 842]); page.drawImage(image, { x: (595-width*scale)/2, y: (842-height*scale)/2, width: width*scale, height: height*scale });
  }
  return doc.save();
}
export async function merge(files) {
  if (files.length < 2) throw Error('Choose at least two PDFs.');
  const out = await PDFDocument.create();
  for (const file of files) { const source = await load(file); (await out.copyPages(source, source.getPageIndices())).forEach(p => out.addPage(p)); }
  return out.save();
}
export function parsePages(input, max) {
  const pages = [];
  for (const part of input.split(',')) {
    const match = part.trim().match(/^(\d+)(?:-(\d+))?$/); if (!match) throw Error('Use page numbers such as 1-3,5.');
    const a = Number(match[1]), b = Number(match[2] || match[1]);
    if (a < 1 || b < a || b > max) throw Error(`Pages must be between 1 and ${max}.`);
    for (let i = a; i <= b; i++) if (!pages.includes(i-1)) pages.push(i-1);
  }
  return pages;
}
export async function split(file, range) {
  const source = await load(file); const pages = parsePages(range, source.getPageCount()); const out = await PDFDocument.create();
  (await out.copyPages(source, pages)).forEach(p => out.addPage(p)); return out.save();
}
export async function organize(file, order, rotations = '') {
  const source = await load(file); const indexes = order.split(',').map(v => Number(v.trim())-1);
  if (indexes.length < 1 || indexes.some(n => !Number.isInteger(n) || n < 0 || n >= source.getPageCount())) throw Error('Enter valid page numbers in the new order.');
  const out = await PDFDocument.create(); (await out.copyPages(source, indexes)).forEach(p => out.addPage(p));
  if (rotations.trim()) for (const part of rotations.split(',')) {
    const match = part.trim().match(/^(\d+):(90|180|270)$/);
    if (!match || Number(match[1]) < 1 || Number(match[1]) > out.getPageCount()) throw Error('Use output page rotations such as 1:90,2:180.');
    out.getPage(Number(match[1])-1).setRotation(degrees(Number(match[2])));
  }
  return out.save();
}
export async function rotate(file, angle) { const doc = await load(file); doc.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + angle) % 360))); return doc.save(); }
export async function compress(file) {
  const source = await readBytes(file); const result = await optimize(source, { objectStreams: 'generate', compressStreams: true, recompressFlate: true, removeUnreferenced: true });
  return { bytes: result.bytes, before: source.byteLength, after: result.bytes.byteLength };
}
export async function protect(file, userPassword, ownerPassword) {
  if (!userPassword || !ownerPassword) throw Error('Enter both passwords.');
  const result = await encrypt(await readBytes(file), { userPassword, ownerPassword, permissions: { print: 'full', extract: false, modify: 'none' } });
  const check = await inspect(result.bytes); if (!check.encrypted || !check.needsPassword) throw Error('Password verification failed.');
  return result.bytes;
}
export async function pdfImages(file) {
  const doc = await pdfjs.getDocument({ data: await readBytes(file) }).promise; const zip = new JSZip();
  for (let n = 1; n <= doc.numPages; n++) { const page = await doc.getPage(n), viewport = page.getViewport({ scale: 1.7 }), canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height); await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise; zip.file(`page-${n}.png`, canvas.toDataURL('image/png').split(',')[1], { base64: true }); }
  return zip.generateAsync({ type: 'uint8array' });
}
export async function watermark(file, text, options = {}) {
  if (!text.trim()) throw Error('Enter watermark text.'); const doc = await load(file); const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const size = Number.isFinite(options.size) && options.size > 4 ? Math.min(options.size, 96) : 28;
  const opacity = Number.isFinite(options.opacity) ? Math.max(0.05, Math.min(options.opacity, 1)) : .28;
  const angle = Number.isFinite(options.angle) ? Math.max(-90, Math.min(options.angle, 90)) : 35;
  for (const page of doc.getPages()) { const { width, height } = page.getSize(); page.drawText(text.slice(0, 50), { x: width * .18, y: height * .5, size, font, color: rgb(.8, .1, .1), opacity, rotate: degrees(angle) }); }
  return doc.save();
}
export async function addText(file, text, pageNumber = 1, x = 50, y = 100) {
  if (!text.trim()) throw Error('Enter text to add.');
  const doc = await load(file); const page = doc.getPage(pageNumber-1); if (!page) throw Error('Page not found.');
  const font = await doc.embedFont(StandardFonts.Helvetica); page.drawText(text, { x, y, size: 13, font, color: rgb(.05,.1,.2) }); return doc.save();
}
export async function sign(file, pngBytes, pageNumber = 1, x = 45, y = 55, width = 180, height = 65, stampText = '') {
  const doc = await load(file); const page = doc.getPage(pageNumber-1); if (!page) throw Error('Page not found.');
  if (![x,y,width,height].every(Number.isFinite) || x<0 || y<0 || width<=0 || height<=0 || x+width>page.getWidth() || y+height>page.getHeight()) throw Error('Place the signature within the page.');
  const image = await doc.embedPng(pngBytes); page.drawImage(image, { x, y, width, height });
  const stamp=stampText.trim().slice(0,28);if(stamp){const font=await doc.embedFont(StandardFonts.HelveticaBold),stampWidth=font.widthOfTextAtSize(stamp,13)+20,stampY=Math.min(y+height+8,page.getHeight()-32);if(x+stampWidth>page.getWidth())throw Error('Stamp text is too wide for this position.');page.drawRectangle({x,y:stampY,width:stampWidth,height:26,borderWidth:2,borderColor:rgb(.85,.1,.1),color:rgb(1,1,1),opacity:.8});page.drawText(stamp,{x:x+10,y:stampY+7,size:13,font,color:rgb(.85,.1,.1)});}
  return doc.save();
}
export async function fillForm(file, values) {
  const doc = await load(file), form = doc.getForm();
  for (const [name, value] of Object.entries(values)) { const field = form.getField(name); if (typeof field.setText === 'function') field.setText(String(value)); else if (typeof field.select === 'function') field.select(String(value)); else if (typeof field.check === 'function') { if (value === true) field.check(); else field.uncheck(); } }
  return doc.save();
}
export async function formFields(file) { return (await load(file)).getForm().getFields().map(f => ({ name: f.getName(), type: f instanceof PDFCheckBox ? 'checkbox' : f instanceof PDFDropdown || f instanceof PDFOptionList ? 'select' : 'text', options: typeof f.getOptions === 'function' ? f.getOptions() : [] })); }
export async function redact(file, pageNumber, region) {
  const original = await pdfjs.getDocument({ data: await readBytes(file) }).promise; const out = await PDFDocument.create();
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > original.numPages || region.w <= 0 || region.h <= 0) throw Error('Choose a valid page and nonempty redaction area.');
  for (let n = 1; n <= original.numPages; n++) {
    const page = await original.getPage(n), view = page.getViewport({ scale: 1.5 }), canvas = document.createElement('canvas'); canvas.width = Math.ceil(view.width); canvas.height = Math.ceil(view.height); const ctx = canvas.getContext('2d'); await page.render({ canvasContext: ctx, viewport: view }).promise;
    if (n === pageNumber) { ctx.fillStyle = '#000'; ctx.fillRect(region.x * canvas.width, region.y * canvas.height, region.w * canvas.width, region.h * canvas.height); }
    const image = await out.embedPng(Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0)));
    const target = out.addPage([view.width / 1.5, view.height / 1.5]); target.drawImage(image, { x: 0, y: 0, width: target.getWidth(), height: target.getHeight() });
  }
  return out.save();
}

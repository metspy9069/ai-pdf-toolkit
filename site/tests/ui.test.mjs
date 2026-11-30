import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const base = 'http://127.0.0.1:4175';
const ids = ['images','txt','extract','camera','pdf-image','markdown','html','organize','merge','split','compress','rotate','viewer','sign','form','editor','watermark','signature','protect','redact','ai-pdf','refine','chat','summary'];

async function waitServer() { for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/app.html`)).ok) return; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); } throw Error('Vite did not start'); }
async function fixture() { const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica); for (let i = 0; i < 2; i++) { const page = doc.addPage([400, 500]); page.drawText(`UI TEST PAGE ${i + 1}`, { x: 30, y: 430, font, size: 16 }); } return { name: 'ui-test.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }; }

test('every tool exposes a dedicated panel and key visual controls work', { timeout: 90000 }, async () => {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4175'], { cwd: process.cwd(), stdio: 'ignore' });
  let browser;
  try {
    await waitServer(); browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
    const page = await browser.newPage(); const pdf = await fixture(); await page.goto(`${base}/app.html`);
    assert.equal(await page.locator('[data-tool]').count(), 24);
    for (const id of ids) {
      await page.locator(`[data-tool="${id}"]`).click();
      assert.ok(await page.locator('#toolFields .tool-intro').isVisible(), `${id} missing tool intro`);
      assert.ok(await page.locator('#run').isVisible(), `${id} missing action`);
      await page.locator('#closeDialog').click();
    }
    await page.locator('[data-tool="organize"]').click(); await page.locator('#files').setInputFiles(pdf); await page.locator('#organizePages .page-card').nth(1).waitFor();
    await page.locator('.page-card').first().locator('.page-rotation').click(); assert.match(await page.locator('#rotations').inputValue(), /1:90/); await page.locator('#closeDialog').click();
    await page.locator('[data-tool="viewer"]').click(); await page.locator('#files').setInputFiles(pdf); await page.locator('#pageStage .stage-canvas').waitFor(); await page.locator('#viewerNext').click(); assert.equal(await page.locator('#page').inputValue(), '2'); await page.locator('#closeDialog').click();
    await page.locator('[data-tool="editor"]').click(); await page.locator('#files').setInputFiles(pdf); const canvas = page.locator('#pageStage .stage-canvas'); await canvas.waitFor(); await canvas.click({ position: { x: 120, y: 120 } }); assert.notEqual(await page.locator('#x').inputValue(), '50'); await page.locator('#closeDialog').click();
    await page.locator('[data-tool="markdown"]').click(); await page.locator('[data-format="heading"]').click(); assert.match(await page.locator('#source').inputValue(), /^#/); await page.locator('#closeDialog').click();
    await page.locator('[data-tool="signature"]').click(); const signature = page.locator('#signatureCanvas'); await signature.hover({ position: { x: 30, y: 30 } }); await page.mouse.down(); await page.mouse.move(160, 100); await page.mouse.up(); await page.locator('#saveSignature').click(); assert.equal(await page.locator('.saved-signature').count(), 1);
  } finally { await browser?.close(); child.kill(); }
});

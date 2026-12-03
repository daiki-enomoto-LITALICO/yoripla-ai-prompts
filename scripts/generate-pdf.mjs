/**
 * index.html を印刷レイアウトで PDF に出力する（@media print 用スタイルを適用）
 */
import puppeteer from 'puppeteer';
import { fileURLToPath, pathToFileURL } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const htmlPath = join(root, 'index.html');
const outPath = join(root, 'yoripla-ai-prompts-handout.pdf');

if (!existsSync(htmlPath)) {
  console.error('index.html が見つかりません:', htmlPath);
  process.exit(1);
}

const fileUrl = pathToFileURL(htmlPath).href;

const browser = await puppeteer.launch({ headless: 'new' });
try {
  const page = await browser.newPage();
  await page.goto(fileUrl, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.emulateMediaType('print');
  await page.pdf({
    path: outPath,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
  });
  console.log('PDF を出力しました:', outPath);
} finally {
  await browser.close();
}

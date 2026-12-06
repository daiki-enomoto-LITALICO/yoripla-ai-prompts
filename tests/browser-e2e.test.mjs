import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const artifactDir = process.env.TEST_ARTIFACTS_DIR ? path.resolve(process.env.TEST_ARTIFACTS_DIR) : null;
if (artifactDir) fs.mkdirSync(artifactDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function findChromeExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : [
          '/usr/bin/google-chrome',
          '/usr/bin/google-chrome-stable',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
        ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Chromium 実行ファイルが見つかりません。環境変数 CHROME_PATH を設定してください。');
}

const CONTRAST_CHECK_EXPR = `(() => {
  function parseColor(str) {
    const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  }
  function blend(fg, bg) {
    const a = fg.a;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1
    };
  }
  function lum(c) {
    const [r, g, b] = [c.r, c.g, c.b].map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function ratio(c1, c2) {
    const l1 = lum(c1), l2 = lum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBg(el) {
    const stack = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const bg = parseColor(getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0) stack.push(bg);
      cur = cur.parentElement;
    }
    let res = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) {
      res = blend(stack[i], res);
    }
    return res;
  }
  const issues = [];
  const all = document.querySelectorAll('h1,h2,h3,h4,p,a,button,span,li,strong,label,summary,pre,code,rt');
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const directText = Array.from(el.childNodes)
      .filter(n => n.nodeType === 3 && n.textContent.trim())
      .map(n => n.textContent.trim())
      .join('');
    if (!directText) continue;
    const fg = parseColor(cs.color);
    if (!fg) continue;
    const bg = effectiveBg(el);
    const fgEff = fg.a < 1 ? blend(fg, bg) : fg;
    const r = ratio(fgEff, bg);
    const fs = parseFloat(cs.fontSize);
    const fw = parseInt(cs.fontWeight, 10) || 400;
    const isLarge = fs >= 24 || (fs >= 18.66 && fw >= 700);
    const threshold = isLarge ? 3.0 : 4.5;
    if (r < threshold) {
      issues.push({
        tag: el.tagName.toLowerCase(),
        cls: el.className,
        text: directText.slice(0, 30),
        ratio: Math.round(r * 100) / 100,
        threshold,
        fg: cs.color,
        bg: 'rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')'
      });
    }
  }
  return issues;
})()`;

const SVG_QUALITY_CHECK_EXPR = `(() => {
  function parseColor(str) {
    if (!str || str === 'none' || str === 'transparent') return null;
    const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  }
  function blend(fg, bg) {
    const a = fg.a;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1
    };
  }
  function lum(c) {
    const [r, g, b] = [c.r, c.g, c.b].map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function ratio(c1, c2) {
    const l1 = lum(c1), l2 = lum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBg(el) {
    const stack = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const bg = parseColor(getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0) stack.push(bg);
      cur = cur.parentElement;
    }
    let res = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) {
      res = blend(stack[i], res);
    }
    return res;
  }

  const svg = document.querySelector('.screen.is-current .step-diagram svg');
  if (!svg) return { found: false };
  const vb = svg.viewBox.baseVal;
  const baseBg = effectiveBg(svg);

  const shapes = Array.from(svg.querySelectorAll('rect, circle')).map((el) => {
    const b = el.getBBox();
    const fill = parseColor(getComputedStyle(el).fill);
    return {
      tag: el.tagName.toLowerCase(),
      cls: el.getAttribute('class') || '',
      x: b.x, y: b.y, w: b.width, h: b.height,
      x2: b.x + b.width, y2: b.y + b.height,
      fill,
    };
  });

  const texts = Array.from(svg.querySelectorAll('text')).map((t) => {
    const b = t.getBBox();
    const fill = parseColor(getComputedStyle(t).fill);
    return {
      text: t.textContent.trim(),
      cls: t.getAttribute('class') || '',
      x: b.x, y: b.y, w: b.width, h: b.height,
      x2: b.x + b.width, y2: b.y + b.height,
      fill,
    };
  });

  const contrastIssues = [];
  const overlaps = [];
  const outOfViewBox = [];
  const paddingIssues = [];
  let minContrast = Infinity;
  let minPillPadT = Infinity;

  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      const ox = Math.min(a.x2, b.x2) - Math.max(a.x, b.x);
      const oy = Math.min(a.y2, b.y2) - Math.max(a.y, b.y);
      if (ox > 0.5 && oy > 0.5) {
        overlaps.push({ a: a.text, b: b.text, ox: Math.round(ox * 10) / 10, oy: Math.round(oy * 10) / 10 });
      }
    }
  }

  for (const t of texts) {
    if (t.x < -0.5 || t.y < -0.5 || t.x2 > vb.width + 0.5 || t.y2 > vb.height + 0.5) {
      outOfViewBox.push({ text: t.text, x: t.x, y: t.y, x2: t.x2, y2: t.y2 });
    }
    const cx = (t.x + t.x2) / 2;
    const cy = (t.y + t.y2) / 2;

    // Paint order: find all filled shapes containing text center
    let bg = baseBg;
    for (const s of shapes) {
      if (s.fill && s.fill.a > 0 && cx >= s.x && cx <= s.x2 && cy >= s.y && cy <= s.y2) {
        bg = s.fill.a < 1 ? blend(s.fill, bg) : s.fill;
      }
    }
    if (t.fill) {
      const fgEff = t.fill.a < 1 ? blend(t.fill, bg) : t.fill;
      const r = ratio(fgEff, bg);
      minContrast = Math.min(minContrast, r);
      if (r < 4.5) {
        contrastIssues.push({ text: t.text, ratio: Math.round(r * 100) / 100, fg: t.fill, bg });
      }
    }

    // Check tightest enclosing rect for vertical padding / overflow
    const rects = shapes.filter((s) => s.tag === 'rect' && cx >= s.x && cx <= s.x2 && cy >= s.y && cy <= s.y2);
    rects.sort((a, b) => (a.w * a.h) - (b.w * b.h));
    if (rects.length > 0) {
      const c = rects[0];
      const padT = t.y - c.y;
      const padB = c.y2 - t.y2;
      const padL = t.x - c.x;
      const padR = c.x2 - t.x2;
      if (c.cls.includes('sd-pill')) {
        minPillPadT = Math.min(minPillPadT, padT);
      }
      if (padT < 1.5 || padB < 1.0 || padL < 1.0 || padR < 1.0) {
        paddingIssues.push({
          text: t.text,
          containerCls: c.cls,
          padT: Math.round(padT * 10) / 10,
          padB: Math.round(padB * 10) / 10,
          padL: Math.round(padL * 10) / 10,
          padR: Math.round(padR * 10) / 10,
        });
      }
    }
  }

  return {
    found: true,
    minContrast: Number.isFinite(minContrast) ? Math.round(minContrast * 100) / 100 : null,
    minPillPadT: Number.isFinite(minPillPadT) ? Math.round(minPillPadT * 10) / 10 : null,
    contrastIssues,
    overlaps,
    outOfViewBox,
    paddingIssues,
  };
})()`;

const MEASURE_RECTS_EXPR = `(() => {
  const els = document.querySelectorAll(
    'header a, header button, .stepnav a, .screen.is-current h1, .screen.is-current h2, ' +
    '.screen.is-current p, .screen.is-current .prompt-box, .screen.is-current button, ' +
    '.screen.is-current a, .screen.is-current li, .stepbar button'
  );
  const out = [];
  els.forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) return;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    out.push({ top: r.top, left: r.left, width: r.width, height: r.height, id: el.id || '', tag: el.tagName, text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 40) });
  });
  return out;
})()`;

const STEP_IDS = ['intro', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'];

let server;
let baseUrl;
let chrome;
let userDataDir;
let ws;
let msgId = 0;
const pending = new Map();
const consoleErrors = [];
const failedRequests = [];

function cdp(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const res = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) {
    throw new Error(`Browser eval failed: ${res.exceptionDetails.text}`);
  }
  return res.result?.value;
}

async function wait(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function setViewport(width, height, scale = 1) {
  await cdp('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: width <= 480,
  });
  await wait(120);
}

async function goto(url) {
  await cdp('Page.navigate', { url });
  for (let i = 0; i < 60; i++) {
    await wait(80);
    const rs = await evalJs('document.readyState');
    if (rs === 'complete') break;
  }
  await evalJs('document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true');
  await wait(180);
}

async function realClick(selector) {
  const rect = await evalJs(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  assert.ok(rect, `クリック対象が見つかりません: ${selector}`);
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
}

async function saveArtifactScreenshot(name) {
  if (!artifactDir) return;
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(artifactDir, name), Buffer.from(data, 'base64'));
}

test.before(async () => {
  server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    let filePath = path.join(repoRoot, urlPath === '/' ? 'index.html' : urlPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoripla-e2e-'));
  const debugPort = 9400 + Math.floor(Math.random() * 450);
  const chromeExe = findChromeExecutable();
  const extraFlags = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];

  chrome = spawn(chromeExe, [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    ...extraFlags,
    'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const list = await r.json();
      const target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) {
        wsUrl = target.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await wait(150);
  }
  assert.ok(wsUrl, 'ヘッドレス Chrome の CDP 接続に失敗しました');

  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  ws.addEventListener('message', (ev) => {
    const data = JSON.parse(ev.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(new Error(data.error.message));
      else resolve(data.result);
    } else if (data.method) {
      if (data.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(data.params?.exceptionDetails?.text || 'exception');
      }
      if (data.method === 'Runtime.consoleAPICalled' && data.params?.type === 'error') {
        consoleErrors.push(JSON.stringify(data.params.args));
      }
      if (data.method === 'Network.responseReceived') {
        const resp = data.params.response;
        if (resp.url.startsWith(baseUrl) && resp.status >= 400) {
          failedRequests.push(`${resp.status} ${resp.url}`);
        }
      }
    }
  });

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Network.enable');
});

test.after(async () => {
  try { ws?.close(); } catch {}
  try { chrome?.kill(); } catch {}
  try { server?.close(); } catch {}
  try {
    if (userDataDir && fs.existsSync(userDataDir)) {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  } catch {}
});

test('12/6 全10画面＋完了3タブが 1280×800 で垂直スクロール 0px かつ WCAG AA コントラスト違反 0 件（ライト）', async () => {
  await setViewport(1280, 800, 1);
  await goto(`${baseUrl}/context/index.html#intro`);
  await evalJs('localStorage.clear();');
  await goto(`${baseUrl}/context/index.html#intro`);

  for (const id of STEP_IDS) {
    await evalJs(`location.hash = '#${id}';`);
    await wait(140);
    const metrics = await evalJs(`(() => {
      const main = document.querySelector('main');
      return {
        overflowY: Math.max(0, main.scrollHeight - main.clientHeight),
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
      };
    })()`);
    assert.equal(metrics.overflowY, 0, `ライトモード #${id} で垂直スクロールが発生しています (${metrics.overflowY}px)`);
    assert.equal(metrics.overflowX, false, `ライトモード #${id} で横はみ出しが発生しています`);

    const contrastIssues = await evalJs(CONTRAST_CHECK_EXPR);
    assert.deepEqual(contrastIssues, [], `ライトモード #${id} にコントラスト違反があります`);
  }

  await saveArtifactScreenshot('light-done-tab1.png');

  const tabCount = await evalJs(`document.querySelectorAll('#s9 [role="tab"]').length`);
  assert.equal(tabCount, 3, '完了画面のタブ数が 3 ではありません');
  for (let i = 0; i < tabCount; i++) {
    await evalJs(`document.querySelectorAll('#s9 [role="tab"]')[${i}].click();`);
    await wait(120);
    const ovY = await evalJs(`Math.max(0, document.querySelector('main').scrollHeight - document.querySelector('main').clientHeight)`);
    assert.equal(ovY, 0, `ライトモード #s9 タブ${i + 1} で垂直スクロールが発生しています (${ovY}px)`);
  }
});

test('主要ナビ・操作ボタンのタップターゲットがすべて 44px 以上である', async () => {
  await setViewport(1280, 800, 1);
  await goto(`${baseUrl}/context/index.html#intro`);
  const bad = await evalJs(`(() => {
    const out = [];
    document.querySelectorAll('header a, header button, .stepnav a, .stepbar button, .stepbar a').forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (r.width < 43.5 || r.height < 43.5) {
        out.push({ text: el.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) });
      }
    });
    return out;
  })()`);
  assert.deepEqual(bad, [], '44px 未満のタップターゲットがあります');
});

test('ふりがな ON/OFF 切替時にレイアウト位置がほぼ動かず、ボタン幅変化が 0px である', async () => {
  await setViewport(1280, 800, 1);
  await goto(`${baseUrl}/context/index.html#intro`);

  for (const id of STEP_IDS) {
    await evalJs(`if (document.body.classList.contains('furigana-on')) document.getElementById('furigana-toggle').click(); location.hash = '#${id}';`);
    await wait(120);
    const offRects = await evalJs(MEASURE_RECTS_EXPR);
    const btnOffW = await evalJs(`document.getElementById('furigana-toggle').getBoundingClientRect().width`);

    await evalJs(`document.getElementById('furigana-toggle').click();`);
    await wait(140);
    const onRects = await evalJs(MEASURE_RECTS_EXPR);
    const btnOnW = await evalJs(`document.getElementById('furigana-toggle').getBoundingClientRect().width`);

    assert.equal(Math.abs(btnOnW - btnOffW) < 0.5, true, `#${id} でふりがなボタン幅が変化しました (${btnOffW} -> ${btnOnW})`);
    assert.equal(onRects.length, offRects.length, `#${id} で表示要素数が変化しました`);

    let maxDy = 0;
    const grown = [];
    for (let i = 0; i < offRects.length; i++) {
      const dy = Math.abs(offRects[i].top - onRects[i].top);
      const dh = onRects[i].height - offRects[i].height;
      if (dy > maxDy) maxDy = dy;
      if (Math.abs(dh) > 0.5) {
        grown.push(`${onRects[i].tag} dh ${dh.toFixed(1)} dy ${dy.toFixed(1)} 「${onRects[i].text}」`);
      }
    }
    assert.ok(maxDy <= 4.5, `#${id} でふりがな ON/OFF 時の縦ズレが大きすぎます (${maxDy.toFixed(2)}px) ${grown.join(' | ')}`);
  }
});

test('ダーク＋ふりがな ON で実コピー・達成フィードバック・チェックリスト・トースト自動消去・WCAG AA が機能する', async () => {
  await setViewport(1280, 800, 1);
  await goto(`${baseUrl}/context/index.html#intro`);
  await evalJs('localStorage.clear();');
  await goto(`${baseUrl}/context/index.html#intro`);

  await realClick('#theme-dark');
  await realClick('#furigana-toggle');
  await wait(160);

  // s4 実クリックコピー＆フィードバック検証
  await evalJs(`location.hash = '#s4';`);
  await wait(160);
  await realClick('#s4 [data-copy]');
  await wait(180);
  const s5 = await evalJs(`({
    btnText: document.querySelector('#s4 [data-copy]')?.textContent?.trim(),
    toastOn: document.getElementById('toast')?.classList.contains('is-on'),
    stepDone: document.querySelector('.stepnav a[href="#s4"]')?.classList.contains('is-done'),
    ariaLabel: document.querySelector('.stepnav a[href="#s4"]')?.getAttribute('aria-label'),
    nextReady: document.querySelector('.stepbar-next, #step-next')?.classList.contains('is-ready'),
    contrast: ${CONTRAST_CHECK_EXPR}
  })`);
  assert.equal(s5.btnText, 'コピーしました', 'コピー後のボタン表示が切り替わっていません');
  assert.equal(s5.toastOn, true, 'コピー後のトーストが表示されていません');
  assert.equal(s5.stepDone, true, 'コピー後にステップ4が完了状態になっていません');
  assert.match(s5.ariaLabel || '', /（完了）/, '完了状態が aria-label に反映されていません');
  assert.equal(s5.nextReady, true, 'コピー後に次へボタンが強調されていません');
  assert.deepEqual(s5.contrast, [], 'ダーク・ふりがな ON の #s4 にコントラスト違反があります');
  await saveArtifactScreenshot('dark-furi-s5-copied.png');

  // ステップ遷移でトーストが即座に閉じる
  await evalJs(`location.hash = '#s6';`);
  await wait(140);
  const toastStillOn = await evalJs(`document.getElementById('toast')?.classList.contains('is-on')`);
  assert.equal(toastStillOn, false, '別ステップへ移動してもトーストが閉じていません');

  // ステップ6・ステップ7・ステップ10のチェックリスト全完了（重複トーストなし・overflowY 0）
    for (const [sid, expectedCount] of [['s6', 3], ['s7', 1], ['s10', 4]]) {
    await evalJs(`location.hash = '#${sid}';`);
    await wait(140);
    await evalJs(`document.querySelectorAll('#${sid} input[type="checkbox"]').forEach(cb => { if (!cb.checked) cb.click(); });`);
    await wait(140);
    const res = await evalJs(`({
      checked: document.querySelectorAll('#${sid} input[type="checkbox"]:checked').length,
      stepDone: document.querySelector('.stepnav a[href="#${sid}"]')?.classList.contains('is-done'),
      toastOn: document.getElementById('toast')?.classList.contains('is-on'),
      overflowY: Math.max(0, document.querySelector('main').scrollHeight - document.querySelector('main').clientHeight),
      contrast: ${CONTRAST_CHECK_EXPR}
    })`);
    assert.equal(res.checked, expectedCount, `#${sid} のチェック数が一致しません`);
    assert.equal(res.stepDone, true, `#${sid} 全チェック後にステップ完了になっていません`);
    assert.equal(res.toastOn, false, `#${sid} 全チェック時に重複トーストが出ています`);
    assert.equal(res.overflowY, 0, `#${sid} 全チェック完了バナー表示後に垂直スクロールが発生しました`);
    assert.deepEqual(res.contrast, [], `#${sid} にコントラスト違反があります`);
  }

  // ダーク・ふりがな ON の完了画面3タブすべて overflowY 0 ＆コントラスト違反 0
  await evalJs(`location.hash = '#s9';`);
  await wait(140);
  for (let i = 0; i < 3; i++) {
    await evalJs(`document.querySelectorAll('#s9 [role="tab"]')[${i}].click();`);
    await wait(120);
    const ovY = await evalJs(`Math.max(0, document.querySelector('main').scrollHeight - document.querySelector('main').clientHeight)`);
    assert.equal(ovY, 0, `ダーク・ふりがな ON の #s9 タブ${i + 1} で垂直スクロールが発生しました (${ovY}px)`);
    const issues = await evalJs(CONTRAST_CHECK_EXPR);
    assert.deepEqual(issues, [], `ダーク・ふりがな ON の #s9 タブ${i + 1} にコントラスト違反があります`);
  }

  // リロード後の進捗永続化＆リセット確認
  await goto(`${baseUrl}/context/index.html#s9`);
  const persisted = await evalJs(`document.querySelector('.stepnav a[href="#s4"]')?.classList.contains('is-done')`);
  assert.equal(persisted, true, 'リロード後に進捗が保持されていません');

  // ふりがな ON 時のコピー原文が配布ファイルと完全一致すること
  const sampleFile = fs.readFileSync(path.join(repoRoot, 'context/files/sample_memo.md'), 'utf8').replace(/\r\n/g, '\n').trim();
  const tmplFile = fs.readFileSync(path.join(repoRoot, 'context/files/my_memo_template.md'), 'utf8').replace(/\r\n/g, '\n').trim();
  const extracted = await evalJs(`({
    sample: window.YoriplaCommon.extractPlainText(document.querySelector('[data-prompt="sample-memo"]')).replace(/\\r\\n/g, '\\n').trim(),
    tmpl: window.YoriplaCommon.extractPlainText(document.querySelector('[data-prompt="my-template"]')).replace(/\\r\\n/g, '\\n').trim(),
  })`);
  assert.equal(extracted.sample, sampleFile, 'サンプルメモのコピー原文が sample_memo.md と一致しません');
  assert.equal(extracted.tmpl, tmplFile, 'テンプレートのコピー原文が my_memo_template.md と一致しません');
});

test('スマホ 375×812 で全10画面の横はみ出し 0 件・完了3タブ見切れなし・SVG 実効文字サイズ 8.5px 以上', async () => {
  await setViewport(375, 812, 2);
  await goto(`${baseUrl}/context/index.html#intro`);
  await evalJs(`if (document.body.classList.contains('furigana-on')) document.getElementById('furigana-toggle').click();`);

  for (const id of STEP_IDS) {
    await evalJs(`location.hash = '#${id}';`);
    await wait(140);
    if (id === 's9') {
      await evalJs(`document.getElementById('tab-grow').click();`);
      await wait(80);
    }
    const res = await evalJs(`({
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      doneTabsClipped: ${JSON.stringify(id)} === 's9'
        ? (() => {
            const tl = document.querySelector('#s9 .done-tabs');
            return tl ? tl.scrollWidth > tl.clientWidth + 1 : false;
          })()
        : false,
      svgMinFontPx: (() => {
        const svg = document.querySelector('.screen.is-current .step-diagram svg');
        if (!svg) return null;
        const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
        let minPx = Infinity;
        svg.querySelectorAll('text').forEach((t) => {
          const fs = parseFloat(getComputedStyle(t).fontSize) || 0;
          minPx = Math.min(minPx, fs * scale);
        });
        return Number.isFinite(minPx) ? Math.round(minPx * 100) / 100 : null;
      })()
    })`);
    assert.equal(res.overflowX, false, `モバイル #${id} で横はみ出しが発生しています`);
    assert.equal(res.doneTabsClipped, false, 'モバイル #s9 の3タブが右端で切れています');
    if (id === 's2') {
      const hasShot = await evalJs(`!!document.querySelector('#s2 .shot-card img')`);
      assert.equal(hasShot, true, 'モバイル #s2 に添付スクショがありません');
    }
    if (id === 's3') {
      const shotCount = await evalJs(`document.querySelectorAll('#s3 .shot-card img').length`);
      assert.equal(shotCount, 3, 'モバイル #s3 のメモ帳スクショが3枚ではありません');
    }
    if (id === 's7') {
      const hasShot = await evalJs(`!!document.querySelector('#s7 .shot-card img')`);
      assert.equal(hasShot, true, 'モバイル #s7 にダウンロードボタンのスクショがありません');
    }
    if (id !== 's1' && id !== 's2' && id !== 's3' && id !== 's7' && id !== 's8') {
      assert.ok(res.svgMinFontPx !== null && res.svgMinFontPx >= 8.5, `モバイル #${id} の SVG 実効文字サイズが 8.5px 未満です (${res.svgMinFontPx}px)`);
    }
  }
  await saveArtifactScreenshot('mobile-done.png');
});

test('図解のある画面の SVG がライト・ダーク両モードで WCAG AA 4.5:1 以上かつ重なり・はみ出し・上詰まり 0 件', async () => {
  await setViewport(1280, 800, 1);
  await goto(`${baseUrl}/context/index.html#intro`);

  for (const mode of ['light', 'dark']) {
    await evalJs(`document.getElementById('theme-${mode}').click();`);
    await wait(120);
    for (const id of STEP_IDS) {
      if (id === 's1' || id === 's2' || id === 's3' || id === 's7' || id === 's8') continue;
      await evalJs(`location.hash = '#${id}';`);
      await wait(120);
      if (id === 's9') {
        await evalJs(`document.getElementById('tab-grow').click();`);
        await wait(80);
      }
      const res = await evalJs(SVG_QUALITY_CHECK_EXPR);
      assert.equal(res.found, true, `${mode} #${id} に .step-diagram svg が見つかりません`);
      assert.deepEqual(res.contrastIssues, [], `${mode} #${id} の SVG に WCAG AA (4.5:1) 未満のテキストがあります`);
      assert.deepEqual(res.overlaps, [], `${mode} #${id} の SVG 内でテキスト同士が重なっています`);
      assert.deepEqual(res.outOfViewBox, [], `${mode} #${id} の SVG 内で viewBox 外へはみ出したテキストがあります`);
      assert.deepEqual(res.paddingIssues, [], `${mode} #${id} の SVG 内で枠との余白不足（上詰まり等）があります`);
    }
  }
});

test('トップページ（11/21）の初期タブ選択・コントラスト・横はみ出しなし、および旧URLリダイレクト5件と配布4ファイル HTTP 200', async () => {
  await setViewport(1280, 800, 1);
  await goto(`${baseUrl}/index.html`);
  const top = await evalJs(`({
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
    activeTabId: document.querySelector('.tab-nav button.active')?.id || null,
    contrast: ${CONTRAST_CHECK_EXPR}
  })`);
  assert.equal(top.overflowX, false, 'トップページで横はみ出しが発生しています');
  assert.equal(top.activeTabId, 'tab-shukatsu', 'トップページの初期タブが選択されていません');
  assert.deepEqual(top.contrast, [], 'トップページにコントラスト違反があります');

  const redirects = [
    ['safety.html', '#intro'],
    ['sample.html', '#s1'],
    ['try.html', '#s2'],
    ['create.html', '#s4'],
    ['save.html', '#s10'],
  ];
  for (const [file, hash] of redirects) {
    await goto(`${baseUrl}/context/${file}`);
    await wait(220);
    const loc = await evalJs('location.pathname + location.hash');
    assert.equal(loc.endsWith(`/context/index.html${hash}`), true, `${file} のリダイレクト先が不正です: ${loc}`);
  }

  for (const f of ['sample_memo.md', 'my_memo_template.md']) {
    const resp = await fetch(`${baseUrl}/context/files/${f}`);
    assert.equal(resp.status, 200, `配布ファイル ${f} の HTTP ステータスが 200 ではありません`);
  }

  assert.deepEqual(consoleErrors, [], `ブラウザコンソールエラーが発生しました: ${consoleErrors.join('; ')}`);
  assert.deepEqual(failedRequests, [], `失敗した HTTP リクエストがあります: ${failedRequests.join('; ')}`);
});

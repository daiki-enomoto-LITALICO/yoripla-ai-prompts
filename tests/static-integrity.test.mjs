import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function readUtf8(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

function readBytes(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath));
}

test('GitHub Pages 配信に必須のファイルがすべて存在する', () => {
  const required = [
    '.nojekyll',
    'index.html',
    'assets/common.css',
    'assets/common.js',
    'context/index.html',
    'context/safety.html',
    'context/sample.html',
    'context/try.html',
    'context/create.html',
    'context/save.html',
    'context/files/sample_memo.md',
    'context/files/my_memo_template.md',
    'context/img/gemini-attach-steps.png',
    'context/img/gemini-md-download.png',
  ];
  for (const rel of required) {
    assert.equal(fs.existsSync(path.join(repoRoot, rel)), true, `必須ファイルが見つかりません: ${rel}`);
  }
});

test('配布ファイルは .md のみで、BOM がなく .txt は置かない', () => {
  for (const rel of ['context/files/sample_memo.md', 'context/files/my_memo_template.md']) {
    const bytes = readBytes(rel);
    assert.equal(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf, false, `BOM が含まれています: ${rel}`);
    assert.ok(bytes.length > 0, `${rel} が空です`);
  }
  for (const rel of ['context/files/sample_memo.txt', 'context/files/my_memo_template.txt']) {
    assert.equal(fs.existsSync(path.join(repoRoot, rel)), false, `.txt 配布が残っています: ${rel}`);
  }
});

test('12/6 専用ページ配下に 11/21 プロンプト集への導線が残っていない', () => {
  const contextDir = path.join(repoRoot, 'context');
  const htmlFiles = fs.readdirSync(contextDir).filter((f) => f.endsWith('.html'));
  assert.ok(htmlFiles.length >= 6, 'context/ 配下の HTML ファイル数が不足しています');

  const forbidden = [/\.\.\/index\.html/i, /11\/21/, /プロンプト(?:<ruby>)?集/];
  for (const file of htmlFiles) {
    const html = readUtf8(path.join('context', file));
    for (const pattern of forbidden) {
      assert.equal(pattern.test(html), false, `context/${file} に禁止パターン ${pattern} が残っています`);
    }
  }
});

test('12/6 講座の最新手順（Gemini添付・ドライブ接続条件・md保存プロンプト）が維持されている', () => {
  const html = readUtf8('context/index.html');
  const plain = html.replace(/<rt>[^<]*<\/rt>/g, '').replace(/<[^>]+>/g, '');

  assert.equal(/Workspace\s*連携/.test(plain), false, '誤解を招く「Workspace連携」表記が残っています');
  assert.match(plain, /「ファイル」/, 'Gemini 添付手順の「ファイル」表記が見つかりません');
  assert.match(plain, /無料アカウント/, 'ドライブ接続の無料アカウント案内が見つかりません');
  assert.match(plain, /履歴/, 'ドライブ接続の「履歴」オン案内が見つかりません');
  assert.match(plain, /初回のみ接続許可|接続を許可/, 'ドライブ接続の初回接続許可案内が見つかりません');
  assert.match(plain, /コードをダウンロードする/, 'Markdown のダウンロードボタン案内が見つかりません');
  assert.match(plain, /my_memo\.md/, '保存名 my_memo.md が見つかりません');
  assert.equal(/この内容を my_memo\.md のファイルにしてください。/.test(plain), false, '保存プロンプトが残っています');
});

test('HTML 内のローカル相対リンク・アセット参照がすべて実在する', () => {
  const htmlFiles = [
    'index.html',
    'context/index.html',
    'context/safety.html',
    'context/sample.html',
    'context/try.html',
    'context/create.html',
    'context/save.html',
    'context/videos.html',
  ];

  const refPattern = /\b(?:href|src)=["']([^"']+)["']/g;
  for (const rel of htmlFiles) {
    const html = readUtf8(rel);
    const dir = path.dirname(path.join(repoRoot, rel));
    let match;
    while ((match = refPattern.exec(html)) !== null) {
      const target = match[1].trim();
      if (
        !target ||
        target.startsWith('#') ||
        target.startsWith('http://') ||
        target.startsWith('https://') ||
        target.startsWith('mailto:') ||
        target.startsWith('data:')
      ) {
        continue;
      }
      const clean = target.split('#')[0].split('?')[0];
      if (!clean) continue;
      const resolved = path.resolve(dir, clean);
      assert.equal(fs.existsSync(resolved), true, `${rel} の参照先が見つかりません: ${target}`);
    }
  }
});

test('旧 URL 互換リダイレクト5ファイルが正しいステップハッシュへ向いている', () => {
  const expected = {
    'context/safety.html': './index.html#intro',
    'context/sample.html': './index.html#s1',
    'context/try.html': './index.html#s2',
    'context/create.html': './index.html#s4',
    'context/save.html': './index.html#s10',
  };
  for (const [rel, dest] of Object.entries(expected)) {
    const html = readUtf8(rel);
    assert.ok(html.includes(dest), `${rel} にリダイレクト先 ${dest} が含まれていません`);
  }
});

test('図解のある画面に .step-diagram svg が1つずつ存在し、スクショはステップ2と3にある', () => {
  const html = readUtf8('context/index.html');
  const stepIds = ['intro', 's4', 's5', 's6', 's9', 's10'];

  for (const id of stepIds) {
    const secRe = new RegExp(`<section[^>]*id="${id}"[^>]*>([\\s\\S]*?)<\\/section>`);
    const m = html.match(secRe);
    assert.ok(m, `セクション #${id} が見つかりません`);
    const body = m[1];
    const diagrams = [...body.matchAll(/<figure[^>]*class="[^"]*\bstep-diagram\b[^"]*"[^>]*>([\s\S]*?)<\/figure>/g)];
    assert.equal(diagrams.length, 1, `#${id} の .step-diagram 数が 1 ではありません (${diagrams.length})`);

    const svgMatch = diagrams[0][1].match(/<svg([^>]*)>([\s\S]*?)<\/svg>/);
    assert.ok(svgMatch, `#${id} の .step-diagram 内に <svg> がありません`);
    const attrs = svgMatch[1];
    const inner = svgMatch[2];
    assert.match(attrs, /\brole="img"/, `#${id} の SVG に role="img" がありません`);
    const labelMatch = attrs.match(/\baria-label="([^"]+)"/);
    assert.ok(labelMatch && labelMatch[1].trim().length > 0, `#${id} の SVG に非空の aria-label がありません`);
    assert.match(attrs, /\bviewBox="[^"]+"/, `#${id} の SVG に viewBox がありません`);
    assert.match(inner, /<g\s+aria-hidden="true">[\s\S]*<\/g>/, `#${id} の SVG 内部が <g aria-hidden="true"> で包まれていません`);
  }

  const section = (id) => {
    const m = html.match(new RegExp(`<section[^>]*id="${id}"[^>]*>([\\s\\S]*?)<\\/section>`));
    assert.ok(m, `#${id} が見つかりません`);
    return m[1];
  };
  const s1 = section('s1');
  assert.equal((s1.match(/class="[^"]*\bstep-diagram\b/g) || []).length, 0, '#s1 に図解 SVG が残っています');
  assert.equal((s1.match(/class="shot-card"/g) || []).length, 0, '#s1 にスクショが残っています');
  const s2 = section('s2');
  assert.equal((s2.match(/class="[^"]*\bstep-diagram\b/g) || []).length, 0, '#s2 に図解 SVG が残っています');
  assert.match(s2, /shot-card/, '#s2 に添付スクショがありません');
  assert.match(s2, /alt="[^"]*ファイル[^"]*"/, '#s2 の添付スクショに説明がありません');
  assert.match(s2, /メモなしで/, '#s2 にメモなしで送る手順がありません');
  assert.match(s2, /もう<ruby>一度/, '#s2 に同じ問いを送り直す手順がありません');
  const s3 = section('s3');
  assert.equal((s3.match(/class="[^"]*\bstep-diagram\b/g) || []).length, 0, '#s3 に図解 SVG が残っています');
  assert.equal((s3.match(/class="shot-card[^"]*"/g) || []).length, 3, '#s3 のメモ帳スクショが3枚ではありません');
  assert.match(s3, /alt="[^"]*メモ帳で編集[^"]*"/, '#s3 の右クリック画面に説明がありません');
  assert.match(s3, /メモ帳で編集/, '#s3 にメモ帳で開く手順がありません');
  assert.match(s3, /構文ビューで開く/, '#s3 に構文ビューで開く手順がありません');
  const s7 = section('s7');
  assert.equal((s7.match(/class="[^"]*\bstep-diagram\b/g) || []).length, 0, '#s7 に図解 SVG が残っています');
  assert.match(s7, /shot-card/, '#s7 にダウンロードボタンのスクショがありません');
  assert.match(s7, /コードをダウンロードする/, '#s7 にダウンロードボタンの説明がありません');
  assert.match(s7, /my_memo\.md/, '#s7 の保存名が my_memo.md ではありません');
  assert.match(s7, /data-checklist-group="rename"/, '#s7 にファイル名の確認チェックがありません');
  assert.match(s7, /data-step="s7"/, '#s7 の確認チェックがステップ7の完了につながっていません');
  assert.equal(/保存プロンプト/.test(s7), false, '#s7 に保存プロンプトが残っています');
  const s8 = section('s8');
  assert.equal((s8.match(/class="[^"]*\bstep-diagram\b/g) || []).length, 0, '#s8 に図解 SVG が残っています');
  assert.match(s8, /やっておくことを/, '#s8 の例1がありません');
  assert.match(s8, /はじめての<ruby>作業/, '#s8 の例2がありません');
  assert.match(s8, /わからないことを/, '#s8 の例3がありません');
  assert.match(s8, /my_memo\.md/, '#s8 に自分のメモの添付案内がありません');
  assert.equal(/\.txt/.test(html), false, 'context/index.html に .txt の案内が残っています');
});

test('全ステップのスライド対応表記・所要時間・プロンプト呼び名が一貫している', () => {
  const html = readUtf8('context/index.html');
  const sectionPlain = (id) => {
    const m = html.match(new RegExp(`<section[^>]*id="${id}"[^>]*>([\\s\\S]*?)<\\/section>`));
    assert.ok(m, `#${id} が見つかりません`);
    return m[1].replace(/<rt>[^<]*<\/rt>/g, '').replace(/<[^>]+>/g, '');
  };

  assert.match(sectionPlain('intro'), /スライド全6パート対応/);
  assert.match(sectionPlain('intro'), /Geminiを開く/);
  assert.match(readUtf8('context/index.html'), /href="https:\/\/gemini\.google\.com\/app"/);
  for (const id of ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10']) {
    assert.equal(/STEP 0\d \/ 08|スライド Part/.test(sectionPlain(id)), false, `#${id} に手順上の小さい見出しが残っています`);
  }
  assert.match(sectionPlain('s2'), /プロンプト①/);
  assert.match(sectionPlain('s3'), /メモに足す1行/);
  assert.match(sectionPlain('s4'), /質問スタート/);
  assert.match(sectionPlain('s5'), /プロンプト③（「記憶して」/);
  assert.match(sectionPlain('s6'), /3点チェック/);
  assert.match(sectionPlain('s7'), /コードをダウンロードする/);
  assert.match(sectionPlain('s7'), /my_memo\.md/);
  assert.match(sectionPlain('s7'), /ファイルの名前を my_memo\.md に変えた/);
  assert.match(sectionPlain('s8'), /例1：明日の準備/);
  assert.match(sectionPlain('s8'), /例2：作業の進め方/);
  assert.match(sectionPlain('s8'), /例3：人への伝え方/);
  assert.match(sectionPlain('s9'), /プロンプト④-1/);
  assert.match(sectionPlain('s9'), /プロンプト④-2/);
});

test('ふりがな誤読（8ふん・4ふん）および「アカウント可」のルビ漏れが存在しない', () => {
  const html = readUtf8('context/index.html');
  assert.equal(/8<ruby>分<rt>ふん<\/rt><\/ruby>/.test(html), false, '「8分」のふりがなが誤読（ふん）になっています');
  assert.equal(/4<ruby>分<rt>ふん<\/rt><\/ruby>/.test(html), false, '「4分」のふりがなが誤読（ふん）になっています');
  assert.equal(/アカウント可/.test(html), false, '「アカウント可」の「可」にふりがなが漏れています');
  assert.match(html, /アカウント<ruby>可<rt>か<\/rt><\/ruby>/, '「アカウント可」のふりがなが見つかりません');
});

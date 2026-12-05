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
    'context/files/sample_memo.txt',
    'context/files/my_memo_template.md',
    'context/files/my_memo_template.txt',
  ];
  for (const rel of required) {
    assert.equal(fs.existsSync(path.join(repoRoot, rel)), true, `必須ファイルが見つかりません: ${rel}`);
  }
});

test('配布ファイル（.md / .txt）の内容が完全一致し、BOM が含まれない', () => {
  const pairs = [
    ['context/files/sample_memo.md', 'context/files/sample_memo.txt'],
    ['context/files/my_memo_template.md', 'context/files/my_memo_template.txt'],
  ];

  for (const [mdPath, txtPath] of pairs) {
    const mdBytes = readBytes(mdPath);
    const txtBytes = readBytes(txtPath);
    assert.equal(mdBytes[0] === 0xef && mdBytes[1] === 0xbb && mdBytes[2] === 0xbf, false, `BOM が含まれています: ${mdPath}`);
    assert.equal(txtBytes[0] === 0xef && txtBytes[1] === 0xbb && txtBytes[2] === 0xbf, false, `BOM が含まれています: ${txtPath}`);
    assert.equal(mdBytes.toString('utf8'), txtBytes.toString('utf8'), `${mdPath} と ${txtPath} の内容が一致しません`);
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
  assert.match(plain, /この内容を my_memo\.md のファイルにしてください。/, 'ワーク④の .md 保存プロンプトが見つかりません');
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
    'context/safety.html': './index.html#s1',
    'context/sample.html': './index.html#s2',
    'context/try.html': './index.html#s3',
    'context/create.html': './index.html#s5',
    'context/save.html': './index.html#s9',
  };
  for (const [rel, dest] of Object.entries(expected)) {
    const html = readUtf8(rel);
    assert.ok(html.includes(dest), `${rel} にリダイレクト先 ${dest} が含まれていません`);
  }
});

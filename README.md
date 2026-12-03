# ヨリプラ AIプログラム プロンプト集

就活・仕事・生活で使えるAIプロンプト例をまとめたページです。GeminiなどのAIチャットにコピペして使えます。

## 公開ページ（GitHub Pages）

リポジトリをGitHubにpushしたあと、次の手順でGitHub Pagesを有効にすると公開できます。

1. リポジトリの **Settings** → **Pages**
2. **Source**: Deploy from a branch
3. **Branch**: `main`（または `master`） / フォルダ: **/ (root)**
4. **Save** をクリック

数分後、`https://<あなたのユーザー名>.github.io/yoripla-ai-prompts/` で表示されます。

※リポジトリ直下に `.nojekyll` を配置しています。これにより GitHub Pages の Jekyll 変換を無効化し、配布用の `.md` ファイルが `.html` に変換されて 404 になるのを防いでいます。

## 紙資料・PDF（配布用）

ブラウザの **印刷**（Ctrl+P）でも PDF 保存できます。表紙・余白・フォントは `@media print` 用に調整済みです。

### Windows（Microsoft Edge で一発生成）

リポジトリのルートで:

```powershell
.\scripts\generate-pdf.ps1
```

`yoripla-ai-prompts-handout.pdf` が同じフォルダに出力されます。

### Node.js + Puppeteer（任意）

`npm install` が使える環境では:

```bash
npm install
npm run pdf
```

同じく `yoripla-ai-prompts-handout.pdf` を出力します。

## ローカルで確認

`index.html` をブラウザで開くか、簡易サーバーで表示できます。

```bash
# 例: Python 3
python -m http.server 8000
# http://localhost:8000 で開く
```

## 構成

- **トップページ（`index.html`）：プロンプト30本ノック**（就活・仕事・生活、各30本）
  - 就活で使えるプロンプト30本ノック
  - 仕事で使えるプロンプト30本ノック
  - 生活で使えるプロンプト30本ノック
  - メタプロンプト（プロンプトの書き方に迷ったら）も掲載
- **2026年12月6日 コンテキスト実践ワーク用ページ（`context/index.html` → `/context/`）**
  - 「自分に合わせたコンテキストを作ってみよう」の講座進行に沿った配布ページ
  - 個人情報との2段の境界線、サンプルメモのダウンロード・全文コピー、ワーク用プロンプト（全文表示＋コピー）、Googleドライブ保存手順・端末別の続け方、安全の3原則を掲載
  - **配布ファイル一覧（`context/files/`）**（すべて UTF-8 BOMなし・CRLF 改行）
    - `context/files/sample_memo.md` — 体験1・2で使う架空のサンプルメモ（Markdown 形式・推奨）
    - `context/files/sample_memo.txt` — 上記と同一内容のテキスト版（メモ帳で開く人向け）
    - `context/files/my_memo_template.md` — 自分のメモを手直し・作成するとき用の空テンプレート（4見出し・更新日・注意コメント入り）
    - `context/files/my_memo_template.txt` — 上記と同一内容のテキスト版（メモ帳で開く人向け）

各プロンプトは「コピー」ボタンでクリップボードにコピーできます。

## 注意

- 個人情報をプロンプトに入力しないでください。
- 服薬・医療の判断は医師に相談してください。
- AIの回答は誤りを含む場合があります。考える材料として使い、大事なことは専門家や周りの人と相談してください。

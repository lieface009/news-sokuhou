# NEWS速報くん V9

3つのトピックを円で重ねて、交わる場所のニュースを探すアプリ。

## 動かす

```bash
npm install
npm run dev      # 開発用に動かす（ニュースの取得も動く）
npm run check    # 書き方の点検・自動テスト・組み立てをまとめて行う
```

Vercel に置くとそのまま動く。論文の要約・用語の説明・国内外くらべ・AIの声のラジオを使う時だけ、環境変数を2つ入れて公開し直す。

| 名前 | 中身 |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio で作ったキー |
| `APP_PASSCODE` | 自分で決めた合言葉（8文字以上）。アプリの設定で1回入れる |

入れない時は、ラジオは端末の声で読み、用語メモは手書きで使える。

## 仕組み

| 場所 | 役割 |
|---|---|
| `shared/sources.ts` | 配信元の一覧（入れていない配信元とその理由も書いてある） |
| `api/feed.ts` | 配信元からRSSを取るサーバー側の処理（Vercel Functions） |
| `shared/shelves.ts` | 海外デスクの棚（分野ごとの海外メディアと論文の探し方） |
| `api/papers.ts` | 論文を取る（Europe PMC・arXiv） |
| `api/ai.ts` `api/voice.ts` | 要約・用語・翻訳・ラジオ原稿と、音声（Gemini） |
| `api/_lib/safeFetch.ts` | 利用者が足したURLで内部のサーバーへ行かせない安全確認 |
| `api/_lib/parseFeed.ts` | RSS 1.0 / 2.0 / Atom の読み取り |
| `src/lib/rank.ts` | 当てはまりの判定と採点 |
| `src/lib/cluster.ts` | 同じ話題の記事をまとめる |
| `src/lib/taste.ts` | 好みの学習（端末内の単純ベイズ） |
| `src/lib/morning.ts` | 朝（4〜11時）だけ出す「昨日から増えた記事」 |
| `src/lib/digest.ts` | 番組で読む話題選び、要点の抜き出し、トピックの候補 |
| `src/lib/translate.ts` | Chromeに入っている翻訳で日本語にする |
| `shared/host.ts` `src/ui/Gen.tsx` | ラジオのパーソナリティー「樽見ゲン」の名前・決まり文句と絵 |
| `src/lib/more.ts` | 国内外くらべと、関係する論文（押した時だけ探す） |
| `src/lib/shows.ts` | 特別回「ゲンの一杯」（金曜）と「週末のまとめ」（土日）の曜日と、記事選び |
| `src/lib/radio.ts` | 番組で読む記事を選び、原稿と音声を用意する |
| `src/lib/terms.ts` | 用語メモ |
| `src/lib/db.ts` | 端末内の保存（IndexedDB）と旧版からの引き継ぎ |
| `src/ui` `src/screens` | 画面 |

## 注目度（100点満点）

一致45・新しさ25・交差20・話題の広がり10。好みを学習した後は、さらに±15。乱数は使わない。

## 配信元を足す時

RSSがあっても、アプリでの利用を禁じている所がある。`shared/sources.ts` に足す前に規約を確認する。

`continuous-timer/` は別のアプリ（連続タイマー君）で、このアプリからは使っていない。

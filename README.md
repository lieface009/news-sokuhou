# NEWS速報くん V7

3つのトピックを円で重ねて、交わる場所のニュースを探すアプリ。

## 動かす

```bash
npm install
npm run dev      # 開発用に動かす（ニュースの取得も動く）
npm run check    # 書き方の点検・自動テスト・組み立てをまとめて行う
```

Vercel に置くとそのまま動く。環境変数やAPIキーは使わない。

## 仕組み

| 場所 | 役割 |
|---|---|
| `shared/sources.ts` | 配信元の一覧（入れていない配信元とその理由も書いてある） |
| `api/feed.ts` | 配信元からRSSを取るサーバー側の処理（Vercel Functions） |
| `api/_lib/safeFetch.ts` | 利用者が足したURLで内部のサーバーへ行かせない安全確認 |
| `api/_lib/parseFeed.ts` | RSS 1.0 / 2.0 / Atom の読み取り |
| `src/lib/rank.ts` | 当てはまりの判定と採点 |
| `src/lib/cluster.ts` | 同じ話題の記事をまとめる |
| `src/lib/taste.ts` | 好みの学習（端末内の単純ベイズ） |
| `src/lib/morning.ts` | 朝（4〜11時）だけ出す「昨日から増えた記事」 |
| `src/lib/digest.ts` | 要点選びと、トピックの候補 |
| `src/lib/deviceAi.ts` | パソコン版Chrome・Edgeに入っている要約AI |
| `src/lib/db.ts` | 端末内の保存（IndexedDB）と旧版からの引き継ぎ |
| `src/ui` `src/screens` | 画面 |

## 注目度（100点満点）

一致45・新しさ25・交差20・話題の広がり10。好みを学習した後は、さらに±15。乱数は使わない。

## 配信元を足す時

RSSがあっても、アプリでの利用を禁じている所がある。`shared/sources.ts` に足す前に規約を確認する。

`continuous-timer/` は別のアプリ（連続タイマー君）で、このアプリからは使っていない。

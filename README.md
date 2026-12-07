# urban-conversion-map — 都市の用途転換・再開発ポテンシャルマップ

**武蔵小杉の、次を探す。** 公開地物から、都市の用途転換に向けた現地調査候補を見つける静的Webアプリです。

[GitHubリポジトリ](https://github.com/akidinosaurs/urban-conversion-map) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)

![デスクトップ表示](docs/desktop.png)

## 今回のMVP

対象は神奈川県川崎市・武蔵小杉駅周辺です。**架空の建物や駐車場は使用していません。** OpenStreetMap（OSM）から取得した建物10,574件・駐車場132件などを同梱しています。取得時点・範囲・データ件数は `data/musashi-kosugi.geojson` の `metadata` に記録しています。データは現況・登記・都市計画決定を保証しません。

| 視点 | MVPでできること | 未確認のため判定しないこと |
| --- | --- | --- |
| 隣地統合 | 形状間隔20m以内の駐車場ペアを抽出 | 筆界の隣接・取得可能性・容積改善 |
| 隙間需要 | 150m圏の小規模建物形状の集積を表示 | 住宅用途・世帯需要・既存サービスの空白 |
| 広さの活用 | 500m²以上の登録駐車場を面積順で表示 | 平坦性・道路付け・電力・各用途への適性 |
| 制度・防災 | 必要な追加データを案内 | 用途地域・誘導区域・浸水深の判定 |

候補の地図選択、一覧・詳細の往復、前後の候補への移動、探索半径400/600/800m、表示レイヤーの切替、出典・抽出条件付きGeoJSON保存、独自GeoJSONの読込に対応しています。

## ターミナルを使わずに開く

このフォルダ一式をダウンロードし、`index.html` をブラウザで開いてください。既定の2D表示はネット接続やMapboxトークンを必要としません。日本語フォントの取得に失敗した場合は端末内のフォントを使います。

地図はドラッグ・ホイール・ピンチ、または拡大縮小ボタンで操作できます。候補は一覧からも選択でき、キーボードでも操作できます。スマートフォンでは地図の下に探索シナリオと条件を配置しています。

## GitHub Pagesとブラウザでの更新

公開先リポジトリは個人アカウント **akidinosaurs** の `urban-conversion-map` です。Pagesは **Settings → Pages → Deploy from a branch → main / (root)** で有効化します。公開後のURLは `https://akidinosaurs.github.io/urban-conversion-map/` です。すべて相対パスなので、リポジトリ名を含むプロジェクトPagesでも動作します。

1. リポジトリの **Add file → Upload files**、または対象ファイルの編集ボタンから変更します。
2. `index.html` はリポジトリ直下、`css`・`js`・`data`・`vendor`・`docs` は同じフォルダ構成を維持してください。
3. **Commit changes** で `main` に保存すると、GitHub Pagesの再配信が始まります。
4. **Actions → pages build and deployment** で完了を確認してから、公開マップを再読込します。

別のリポジトリに公開する場合も、フォルダ内のファイル一式をルートへ配置し、同じPages設定を使えます。アプリの操作や更新にターミナルは必要ありません。

## Mapbox GL JSで表示する

画面左下の **地図設定・データ読込** を開き、Mapboxの `pk.` から始まる公開アクセストークンを入力して **Mapboxで表示** を押します。トークンはブラウザのlocalStorageだけに保存されます。リポジトリには保存しません。ページを再度開くと2Dで始まり、Mapbox利用は明示的に有効にします。

Mapbox表示も同じ実データを使うカスタムスタイルです。背景の建物・道路を別の地域の架空データで置き換えません。3Dボタンでは **高さタグのある建物** または **階数タグのある建物（1階3mで概算）** だけを立体化します。高さ不明の建物は立体化しません。Mapboxが利用できない場合は2Dへ戻ります。

Mapboxのアカウント・利用条件・料金体系は別途適用されます。公開時は公開トークンの利用可能URLを自分のPages URL等に制限してください。今回、有効なユーザートークンでのMapboxの認証・課金を伴う接続は検証していません。

## データを差し替える

**地図設定・データ読込 → 独自GeoJSONを読み込む** から、`data/musashi-kosugi.geojson` と同じ属性仕様のFeatureCollectionを読み込めます。読込先は現在のタブ内だけで、外部送信や自動保存はしません。

データ構造・出典・抽出閾値・制約・今後の拡張は [分析方法とデータ仕様](docs/methodology.md) を参照してください。公開データそのものを差し替える際は、`musashi-kosugi.geojson` と同内容の `default-data.js`（`window.URBAN_DEFAULT_DATA = …;`）も更新します。これは `file://` でのJSON読込制限を回避するためのラッパーです。

## 構成

```text
index.html                  UIとダイアログ
css/style.css               レスポンシブ表示
js/analysis.js              Turf.jsによる抽出・入力検証
js/map.js                   SVG / Mapbox GL JSの地図表示
js/app.js                   状態管理・読込・保存
data/musashi-kosugi.geojson  実データと出典メタデータ
data/default-data.js        同一データのscriptラッパー
data/osm-source.json        取得したOverpass応答（原本）
data/source-metadata.json   原本の取得日時・範囲（再変換で変更しない）
data/overpass-query.txt     取得クエリ
scripts/convert-osm.py      原本→GeoJSON変換（更新作業用のみ）
vendor/                     Turf.js 7.2.0 / Mapbox GL JS 3.9.4
tests/                      空間解析・ブラウザ操作の検証
```

実行時にNode.js・Python・ビルド工程・APIサーバーは不要です。開発時の検証だけはNode.jsとPlaywrightを使用しています。

## ライセンス

本プロジェクトの独自制作部分（コード・説明文・UI等）は **[CC BY 4.0](LICENSE)** です。© 2026 [akidinosaurs](https://github.com/akidinosaurs)。再利用時は著作者・出典・ライセンスを表示し、変更した場合はその旨を明記してください。

クレジット例：`urban-conversion-map / akidinosaurs / CC BY 4.0 / https://github.com/akidinosaurs/urban-conversion-map`。

**OSM原本・変換データ・OSMから派生する候補データはODbL 1.0** です（[データライセンス](DATA_LICENSE.md)）。地図画像を再利用する場合もOpenStreetMapの帰属表示を維持してください。バンドルした第三者ライブラリは各提供元のライセンスに従います（[第三者ライブラリ](THIRD_PARTY_NOTICES.md)）。適用範囲は [NOTICE.md](NOTICE.md) を参照してください。

# urban-conversion-map — 都市の用途転換・再開発ポテンシャルマップ

**武蔵小杉の、次を探す。** PLATEAUの建物・公開筆・OpenStreetMapから、用途転換に向けた現地調査候補を見つける静的Webアプリです。

**[公開マップを開く](https://akidinosaurs.github.io/urban-conversion-map/)** · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)

![PLATEAU建物と調査候補](docs/plateau-desktop.png)

## 入っているデータ

| データ | 内容・用途 | 取得できていない情報 |
| --- | --- | --- |
| PLATEAU・川崎市2022年度 | 中原区のLOD1から抽出した建物12,895件。高さ属性が有効なもの11,510件。形状・用途・階数の確認 | 現況・屋根形状・所有者・登記との同一性 |
| 法務省登記所備付地図・amx-a | 公共座標の公開筆69地物。地番・町丁目・図上形状。小杉町3丁目、新丸子東3丁目、上小田中7丁目の一部 | 全域の筆界・最新の分合筆・公簿地積・所有者・権利 |
| OpenStreetMap | 駐車場132件、道路・鉄道・公園等。建物10,574件への比較切替も可能 | 接道の法的条件・空室率・取得意向 |
| 手元の登記CSV | 利用者が確認した地目・地積・所有者・権利メモをタブ内で照合 | 登記事項の自動取得、原本の真正性確認 |

**架空の建物や筆界は使っていません。** 建物形状は筆界ではありません。公開筆の表示がない場所も、筆が存在しないという意味ではありません。データの時点・カバレッジ・加工方法は [出典台帳](docs/public-layers.md) に記録しています。

## 使い方

1. 左側の7つの探索シナリオを切り替え、候補を地図または一覧から選択します。
2. **建物・地番** タブで地物を検索、または地図上の建物をクリックすると、高さ・用途・階数・出典等が確認できます。
3. **登記所備付地図・筆** を表示すると公開区域の筆を重ねられます。同タブの「調べる地物」で筆を選ぶと地番・座標系・精度等が確認できます。
4. **3D** ボタンでトークン不要の立体表示へ切り替えます。**MapLibre GL JS** で同梱GeoJSONを描画します。
5. **建物データ** でPLATEAUとOpenStreetMapを比較できます。**候補を保存** は出典・条件付きGeoJSONを保存します。

3DはLOD1の水平投影形状と高さ属性による押し出しです。LOD2の屋根形状・テクスチャ・地形は再現しません。高さの欠損値（-9999等）と階数の不明コード（9999等）は除外し、階数だけがある場合は1階3mの概算とします。調査年は築年ではありません。

### 登記事項を照合する

**データ・登記設定 → 照合用CSVを保存** で、公開筆の地物ID・町丁目・地番を入れたテンプレートを保存します。利用者が別途取得・確認した登記資料から任意の属性を入力し、**登記CSVを読み込む** で照合できます。UTF-8 / Shift JIS、2MB・5,000件までです。

```text
地物ID,市区町村コード,大字名,丁目名,地番,地目,地積_m2,所有者,権利メモ,取得日
```

**CSVは現在のタブ内だけで処理します。サーバー・GitHub・Mapboxへ送信せず、ブラウザ保存や候補のGeoJSON出力にも含めません。** 公開地物を直接変更しません。「登記情報を消去」またはタブの再読込・終了で消えます。別のタブへ引き継ぎません。

これは登記情報の有料取得サービスではありません。所有者や抵当権等を公開データから自動取得せず、PDFのOCRも行いません。地番単独では照合しません。詳しくは [登記CSVの仕様](docs/public-layers.md) を参照してください。

## 7つの探索視点

| 視点 | 抽出するもの | 未判定の条件 |
| --- | --- | --- |
| 隣地統合 | 形状間隔20m以内の駐車場ペア | 筆界の隣接・所有者・取得可能性 |
| 暮らしの隙間 | 150m圏の小規模建物形状の集積 | 世帯需要・既存サービス不足 |
| 広さの活用 | 500m²以上の駐車場 | 平坦性・インフラ・用途適性 |
| 制度・防災 | 必要な区域データを案内 | 用途地域・誘導区域・浸水区域。未接続のため保留 |
| 自動運転・配送ロボット | 300m²以上で代表点から車道登録中心線まで50m以内の駐車場 | ODD・段差・接道・歩車分離・通信・充電・走行許可 |
| ドローンポート | 500m²以上の駐車場と代表点100m圏の登録建物高さ | 空域・離着陸許可・電線・風況・騒音・機体ごとの条件 |
| 地域の自律性 | 500m²以上の駐車場を共同配送・蓄電/充電・防災拠点の調査仮説として表示 | 系統接続・自給能力・非常時継続時間・需要・運営・収支 |

閾値は探索のための仮定で、法定基準・事業性・運航可否の判定ではありません。駅からの距離は直線距離です。確率や適性スコアを架空に生成しません。

## Mapbox GL JSも使用できます

**データ・登記設定** に `pk.` から始まる公開トークンを入力して **Mapboxで表示** を押します。Mapboxも同じ実データを使います。トークンはブラウザのlocalStorageにのみ保存し、リポジトリへ保存しません。ページを開くと同梱データの2Dから始まり、課金され得るサービスを自動起動しません。

Mapboxの利用条件・料金体系が別途適用されます。公開トークンには利用可能URLを制限してください。有効なユーザートークンでの認証・課金を伴う接続は今回検証していません。

## GitHub Pagesとブラウザでの更新

公開先は **akidinosaurs/urban-conversion-map**。Pagesは **Settings → Pages → Deploy from a branch → main / (root)** です。

1. GitHubの **Add file → Upload files** または編集ボタンで変更します。
2. `index.html` はリポジトリ直下、フォルダ構成はそのまま維持します。
3. `main` に **Commit changes** すると再配信されます。**Actions → pages build and deployment** で完了を確認します。

すべて相対パスなのでプロジェクトPagesに対応します。ダウンロードした一式の `index.html` を直接開く構成も用意しています。実行時にターミナル・Node.js・Python・ビルド工程・APIサーバーは不要です。直接起動は管理下ブラウザのポリシーで制限される場合があります。

### 独自GeoJSON

**データ・登記設定 → 独自GeoJSONを読み込む** で差し替えできます。20MB・30,000地物まで。入力属性は [分析仕様](docs/methodology.md) を参照してください。差し替え時は手元の登記CSVを消去し、別エリアへ誤照合しないようにします。

## ファイルと開発時の検証

```text
index.html / css/style.css      UIとレスポンシブ表示
js/analysis.js                 Turf.jsによる7シナリオの参考抽出
js/map.js                      SVG・MapLibre・Mapboxによる表示と地物選択
js/registry.js                 タブ内だけの厳密なCSV照合
js/app.js                      表示状態・公開データ・手元登記の分離
 data/musashi-kosugi.geojson    OSM原本からの変換データ
 data/plateau-buildings.*       PLATEAU建物のGeoJSONとJSラッパー
 data/cadastral-parcels.*       公開筆のGeoJSONとJSラッパー
 data/*catalog* / *tileset*     出典と取得した配信メタデータ
scripts/                       データ更新時だけの変換・抽出スクリプト
vendor/                        Turf / Mapbox GL JS / MapLibre GL JS
```

開発時には `node tests/analysis.cjs`、`node tests/public-layers.cjs`、Playwrightの `tests/browser.cjs` と `tests/browser-public-layers.cjs` を使用します。検証記録は [docs/validation.md](docs/validation.md)。

## ライセンス

独自制作部分（コード・説明文・UI等）は **[CC BY 4.0](LICENSE)**。© 2026 [akidinosaurs](https://github.com/akidinosaurs)。再利用時は著作者・出典・ライセンスを表示し、変更を明記してください。

クレジット例：`urban-conversion-map / akidinosaurs / CC BY 4.0 / https://github.com/akidinosaurs/urban-conversion-map`。

OSMデータはODbL、PLATEAUと法務省公開地図は各原提供条件・出典表示、第三者ライブラリはそれぞれのライセンスに従います。地図画像の原データへの帰属表示も維持してください。[DATA_LICENSE.md](DATA_LICENSE.md)・[NOTICE.md](NOTICE.md)・[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) を参照してください。

# 開発ガイド

遊ぶ人向けの導入・遊び方は [README](../README.md) を参照してください。

## 対応方針

- Script API: `@minecraft/server` `2.10.0`（Stable）
- UI API: `@minecraft/server-ui` `2.2.0`（Stable）
- Manifest: format version 2 / min engine version `1.21.130`
- Preview / Beta / Experimental API: 不使用
- 管理操作: 看板付き物理ボタン、Stable UI、携帯管理アイテム、`/scriptevent`
- JavaScript は機能別に31ファイルへ分割
- Behavior PackとResource Packを同じ`.mcaddon`へ同梱し、追加武器6種に専用ID、専用アイコン、Attachable 3Dモデルを使用

公式資料:

- [@minecraft/server Module](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/minecraft-server?view=minecraft-bedrock-stable)
- [Game Loops and system.runJob](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/system-run-guide?view=minecraft-bedrock-stable)
- [Script events](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/events?view=minecraft-bedrock-stable)
- [@minecraft/server-ui Module](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/minecraft-server-ui?view=minecraft-bedrock-stable)
- [カスタムアイテムの追加](https://learn.microsoft.com/en-us/minecraft/creator/documents/addcustomitems?view=minecraft-bedrock-stable)
- [Minecraftファイル拡張子](https://learn.microsoft.com/en-us/minecraft/creator/documents/minecraftfileextensions?view=minecraft-bedrock-stable)

## ソースの確認とパッケージ作成

Node.js、npm、Python 3を使います（検証環境: Node.js 24 / npm 11）。ソースをクローンまたは展開したフォルダーで実行します。

```sh
npm ci --ignore-scripts
npm test
python tools/build-release.py
```

生成物は `dist/` へ出力され、Gitの管理対象には含めません。作業PCのMinecraftやワールドは変更しません。GitHubで配布する際は、この `.mcaddon` を Releases に添付します。パックを開発用フォルダーへ展開する場合は `BattleRoyale_BP` と `BattleRoyale_RP` を対応する開発パックフォルダーにコピーしてください。

[公開前チェック](../RELEASE_CHECKLIST.md) ／ [素材の確認](../ASSET_NOTICES.md) ／ [非公式作品に関する公式ガイドライン](https://www.minecraft.net/ja-jp/usage-guidelines)

## 設定

主な設定は `BattleRoyale_BP/scripts/config.js` に集約しています。

- `TEST_MODE`: `true` なら1人開始可・最後の1人でも自動終了しない
- `PVP_GRACE_SECONDS`: 開始直後にPvPを無効化する秒数（既定30秒）
- `AUTO_GRANT_FIRST_ADMIN`: ワールド最初のプレイヤーへ管理タグを自動付与
- `MIN_PLAYERS`: 通常モードの最低人数
- `START_CINEMATIC`: 開始時カメラツアーの有効化と各カットの長さ
- `LOBBY`: ロビー、スポーン、生成・開始・管理ボタン座標
- `MAP`: 街の中心、範囲、グリッド、道路幅、ランドマーク数、道路イベント数
- `LOOT`: コンテナ数と抽選回数
- `SHOP`: 中央広場の4専門売店の種類・位置・個別タグ
- `UNDERGROUND`: 地下格子網の路線位置、中央入口、地下Mob、エメラルド報酬
- `UNDERGROUND_VAULT`: 封鎖倉庫の有効化、解禁時間、接近距離、警備Mob・特殊武器の候補
- `ZONE.phases`: 半径、縮小前の待ち時間、縮小にかける時間、エリア外ダメージ
- `ZONE.visuals`: 赤いZone壁の描画間隔・距離・高さ・密度
- `SUPPLY_DROP`: 初回、間隔、最大回数、紫色マーカーの高さと表示時間

Zone半径は 235 → 180 → 125 → 70 → 25 です。最初の半径235は街の四隅まで安全エリアに含めます。縮小は瞬間移動ではなく60〜70秒かけて連続的に進み、試合開始から最終円までは15分25秒です。

## 管理・デバッグ

ロビー奥の紫色の `管理メニュー` ボタンを押すと、日本語の管理メニューが開きます。最初に入ったプレイヤーには管理タグと、どこでも開ける管理用ヤギの角を配布します。説明本はインベントリへ配布せず、ロビー右奥の書見台で閲覧します。メニューからテストモード切替、街生成、強制開始・終了、即時リセット、地形復元、街削除、物資、安全エリア、補給物資、特殊武器、各種時間設定を操作できます。特殊武器画面では全13種、3D近接3種、3D飛び道具3種、または各武器1種をボタンで選択できます。付与・発射・着弾・失敗理由はContent Logへ記録します。

### 特殊飛び道具

- `蒼雷連弩`: 使用で超高速雷弾。直撃14ダメージ、半径9の最大24体へ10実ダメージ、再発射0.3秒。
- `炎星砲`: 使用で広域火球。直撃32ダメージ、半径12の最大32体へ24実ダメージと炎上、再発射2秒。ブロックは壊しません。
- `霜晶杖`: 使用で広域凍結弾。直撃20ダメージ、半径10の最大24体へ14実ダメージと極寒鈍足、直撃対象は弱体化II、再発射0.8秒。

3種とも矢などの弾薬は不要です。照準を敵の近くへ合わせると最大42〜48ブロック先まで弾道を自動補正し、弾が敵の1.35〜1.8ブロック以内を通過すると近接信管が作動します。発射時のActionBarへ`[照準補正]`が出ればロック成功です。試合中の生存参加者が使用でき、テストモード中は`br_admin`も開始前に動作確認できます。管理メニューの`3D飛び道具3種を入手`からまとめて受け取れます。

`時間設定`はWAITING中に使用します。フォームは次の3分類とプリセットに分かれています。

- 試合基本: カウントダウン、対人戦禁止時間、勝敗決定後のロビー帰還
- 安全エリア: 第1〜4段階の縮小前待機、第2〜5段階の縮小時間、エリア外ダメージ間隔
- 補給・地下: 初回投下、投下間隔、マーカー時間、地下の敵の初回・ウェーブ・予兆・地点クールダウン・無人整理
- プリセット: 短め約9分30秒、標準約15分25秒、長め約24分

変更値はワールドのDynamic Propertyへ保存されるため、ゲームやワールドを閉じても維持されます。`すべて初期値に戻す`で`config.js`の値へ戻せます。

別プレイヤーを管理者にする場合は次を実行します。この内容はゲーム内の説明本にも記載しています。

```text
/tag @s add br_admin
/scriptevent br:admin help
```

コマンド一覧:

```text
/scriptevent br:admin start
/scriptevent br:admin stop
/scriptevent br:admin reset
/scriptevent br:admin generate
/scriptevent br:admin clear
/scriptevent br:admin terrain-reset
/scriptevent br:admin terrain-status
/scriptevent br:admin loot
/scriptevent br:admin zone-start
/scriptevent br:admin zone-shrink
/scriptevent br:admin drop
/scriptevent br:admin weapon all
/scriptevent br:admin alive
/scriptevent br:admin state
/scriptevent br:admin test
/scriptevent br:admin revive PlayerName
```

`terrain-reset` は、初回保存した元地形を復元します。旧バージョンですでに街を生成済みで元地形が残っていない場合は、アリーナ範囲を平坦な草地へリセットします。リセット後は街の自動生成を停止し、青い生成ボタンまたは `generate` を実行したときだけ再生成します。

`revive` は `TEST_MODE = true` かつ `PLAYING` 中のみ有効です。サーバーコンソールやコマンドブロックからの `scriptevent` は管理タグなしで受け付けます。

`weapon` は特殊武器の実機テスト用です。`all` の代わりに `ember`、`gale`、`frost`、`venom`、`vampire`、`thunder`、`gravity`、`void`、`solar`、`storm` を指定すると1種類だけ付与します。通常モードでは参加者が生存中に命中させた場合だけ発動します。TEST_MODEでは`br_admin`管理者なら試合開始前でもMobに命中させて能力を確認できます。専用外見3種は右手で持ったときに柄が手元、刃先が外側へ向きます。武器を持ってしゃがみ続けるとActionBarのゲージが進み、完了後5秒以内の次の命中が強化されます。途中で立つ、武器を持ち替える、時間切れになると解除されます。

## 街とLoot

街は11×11街区で構成され、道路、歩道、中央線、横断歩道、中央広場、公園、駐車場、小型建物、店舗、倉庫、オフィス、大型建物、タワーを組み合わせます。生成開始時に `近未来メトロ`、`工業都市`、`緑化都市`、`非常警戒都市` のどれかを抽選し、建物比率・高さ・外壁パレット・街灯の差し色が変わります。さらに救急病院、消防署、建設現場、通信塔から3種類を別街区へ置き、物資密集地区を1方向へ設定します。建設現場は骨組みだけではなく、基礎、3つの歩行可能な床、実階段、外周安全柵、部分施工済み外壁、現場事務所、照明、タワークレーンを備えます。道路には廃車、検問、バリケードが4〜7件出現しますが、片側4ブロックの通行帯は必ず残します。直前と完全に同じ都市プロファイルは再抽選します。

すべての建物に天井照明と光る入口を設置し、住宅には間仕切りと生活設備、店舗にはレジ・商品棚・バックヤード、倉庫には荷物棚と作業区画、大型ビルには各階の部屋・机・本棚があります。高層建物は3ブロック幅の北上便と南下便を左右の別レーンへ配置し、各階の広い折り返し踊り場、両側手すり、段下の支持構造、到着位置の床照明を備えます。上下階の便を同じ座標へ重ねないため、全段で頭上に2ブロック以上の通行空間が残ります。階段室は組み立て前に一度だけまとめて空間を確保し、後から生成する階が下階の手すりや照明を消しません。実際の床高さから必要段数を計算し、1階から上階までジャンプなしでつながります。生成は80ブロック以下の小区画へ分割し、`system.runJob` で複数tickへ分散します。生成完了時のチャットとContent Logには、テーマ・ランドマーク・高Loot地区・道路イベント数を表示します。

中央広場の赤・灰・青・紫の屋根に、村人ではなく `minecraft:npc` を使った`衛生兵の補給所`、`武器・弾薬店`、`防具店`、`特殊武器商`の4NPCが出現します。試合中、生存者が話しかけると、店主の挨拶から「価格表・商品を見る」「おすすめを聞く」「店について聞く」を選ぶ会話が始まります。価格表と各商品ボタンは `エメラルド X個 → 商品` の順で表示します。商品を選ぶと「支払うもの」と「受け取るもの」を分けて表示し、購入ボタンにも実際に消費する個数を明記します。購入結果も店主の返答として表示され、そのまま買い物を続けられます。通貨は街の樽と地下報酬から出るエメラルドです。NPCを利用できない特殊ワールドだけは、生成全体を止めないため村人へフォールバックしてContent Logへ理由を記録します。

道路直下Y=50には東西4本・南北4本の地下格子網があります。入口は中央広場から約34ブロックの主要道路上にあり、緑ガラス屋根と上下2灯の発光柱が目印です。階段下には必ず本線まで開いた前室があり、各駅室は外壁生成後に東西南北を再開通するため、壁で行き止まりになりません。通路は10ブロックごとの天井灯と20ブロックごとの門型フレーム・両側壁灯を備え、シアンの東西線とオレンジの南北線は床だけでなく壁の帯でも追えます。中央コンコースには券売機風端末、駅室には待合ホーム・保守区画・物資庫・旧地下庭園の4種類の内装があります。

地下モンスターは既定では試合開始12秒後から、地下にいる生存者数に応じて最大1人3体まで出現します。出現間隔は9秒、1人なら1体ずつで、入口付近・プレイヤーから18ブロック以内・同じ地点の30秒以内の再出現を避けます。出現位置には約2秒前から煙の予兆が出るため、不意に目の前へ現れません。全員が地下を離れて10秒経つか、生存者から72ブロック以上離れた個体は整理され、無人区画のMobが上限を占有し続けないようにしています。これらの時間は管理フォームから変更できます。

Loot候補点は建物テンプレートと道路装飾から登録されます。候補の一部へ樽を配置し、次の重みで中身を抽選します。

- COMMON: 62%
- UNCOMMON: 25%
- RARE: 10%
- EPIC: 3%

補給物資は試合中にZone内の道路交差点へ即時出現し、RARE / EPICのみを抽選します。投下時は全員へタイトルと座標を表示し、チェスト上空に150秒間の紫色の炎・煙柱を描画します。

### 特殊武器

- `氷牙`（RARE / ダイヤ剣）: ほぼ毎攻撃で追加10ダメージ、鈍足IVを8秒
- `紅蓮剣`（EPIC / ネザライト剣）: ほぼ毎攻撃で追加12ダメージ、10秒炎上
- `疾風の戦斧`（EPIC / ダイヤ斧）: ほぼ毎攻撃で追加14ダメージ、超ノックバック
- `毒蝕の短剣`（UNCOMMON / 鉄剣）: ほぼ毎攻撃で追加8ダメージ、猛毒IIIを8秒
- `吸血剣`（RARE / 金剣）: ほぼ毎攻撃で追加12ダメージ、自分を12回復
- `雷鳴槍`（EPIC / トライデント）: ほぼ毎攻撃で追加14ダメージ、周囲6体へ8ダメージ連鎖
- `重力槌`（EPIC / メイス）: ほぼ毎攻撃で追加18ダメージ、高空へ打ち上げ
- `虚空刀`（RARE / `br:void_katana`）: ほぼ毎攻撃で追加14ダメージ、暗闇・弱体化、自分へ加速。1秒チャージ時は追加26ダメージ
- `日輪大剣`（EPIC / `br:solar_greatblade`）: ほぼ毎攻撃で追加18ダメージ、10秒炎上、周囲5体へ9ダメージ。1.4秒チャージ時は追加32・周囲16ダメージへ強化
- `雷鎖槍`（EPIC / `br:storm_chain_spear`）: ほぼ毎攻撃で追加13ダメージ、敵を引き寄せ、周囲4体へ7ダメージ。1.1秒チャージ時は追加24・周囲7体へ13ダメージ

特殊武器は通常の樽、補給物資、特殊武器商から入手できます。名前と説明文で能力を確認でき、能力発動時は専用の色付き粒子・効果音・ActionBar通知が出ます。追加3種はResource Packの128×128透過ピクセルアイコンに加え、64×64の発光TGA、専用Geometry、Attachable、視点別アニメーションを使う独立したカスタムアイテムです。一人称では鞘・背負い具を隠して画面を塞がず、三人称ではプレイヤーの体へ直接バインドして表示します。プレイヤー本体のClient Entityは上書きしません。管理テストでは `/give @s br:void_katana`、`/give @s br:solar_greatblade`、`/give @s br:storm_chain_spear` でも直接取得できます。

## セーフゾーンの見た目

境界は赤い炎粒子と煙の縦壁で表示します。エリア外へ出るとプレイヤーの周囲に赤いモヤが発生し、HUDへ `安全圏外 Xm` を表示します。地下にいる場合は地下の高さから境界壁を描画します。広い円の全周を常時描画せず、各プレイヤーの近くにある境界だけをクライアント別に描くため、マルチプレイ時の粒子負荷を抑えています。粒子壁は視覚表示であり、物理ブロックの壁ではありません。

## ローカル検証

Node.js がある環境では、プロジェクト直下で次を実行できます。

```text
npm ci --ignore-scripts
npm test
```

Manifest、Stable依存、全JS構文、ローカルimport、状態遷移、Zone設定に加え、公式 `@minecraft/server` 2.10.0 / `@minecraft/server-ui` 2.2.0 型定義に対するAPI互換性を検査します。Minecraft実機でのテスト手順とPhase別報告は [PHASE_REPORT.md](PHASE_REPORT.md) を参照してください。街生成の各区画・失敗ブロック・座標・再試行結果はContent Logへ記録します。

Content Logには都市プロファイル、生成区画、端末検証、参加/観戦切替、確定した参加者・観戦者一覧、各参加者のスポーン座標、観戦/クリエイティブ移行、カメラの各移動区間、爆発保護、全ゲーム状態遷移、死亡・勝敗、リセット、例外を記録します。HUDと体力ネームタグの定期更新だけはログが埋まるため記録しません。

## 設計上の拡張点

- 新しい建物: `MapGenerator._buildBuilding` または専用テンプレート関数を追加
- 新しいLoot: `LootManager.js` の `LOOT_TABLES` を変更
- 売店商品: `ShopManager.js` の `PRODUCTS_BY_VENDOR` を変更
- 地下道・地下報酬: `MapGenerator._buildUnderground`、`UndergroundManager.js`、`UNDERGROUND`を変更
- Zoneルール: `ZoneManager` と `config.js` のphase配列を変更
- Zone演出: `ZoneVisualManager.js` と `ZONE.visuals` を変更
- 特殊武器: `SpecialWeaponManager.js` の定義、`BattleRoyale_RP/attachables`、`models/entity`、`animations`を追加し、`LOOT_TABLES`へ登録
- 追加イベント: `events/` にManagerを追加し、`GameManager.tick()` から呼び出す
- マップ方式の差し替え: `getSpawnPoints/getLootPoints/getSupplyPoints` を維持すれば他Managerは変更不要
- 都市抽選: `map/GenerationProfile.js` のテーマ・ランドマーク定義を変更
- 開始演出: `camera/StartCinematicManager.js` と `START_CINEMATIC` を変更

## 現時点の制約

- 補給物資は紫の煙柱と通知を備えますが、チェスト自体は空から落下せず道路上へ即時出現します。
- 大型都市のため、初回生成には端末性能に応じて数分かかる場合があります。進捗はActionBarへ表示します。
- v1.1.0以前ですでに上書きされた地形は復元元が存在しないため、最初の地形リセットは平坦な草地への復旧になります。
- キルは直接攻撃または死亡10秒以内の最後のプレイヤーダメージを記録します。環境死だけの場合はキルになりません。
- 実機性能や既存の ticking area 上限により、低性能端末では生成時間が長くなる可能性があります。
- カメラツアーは参加者全員へ同じ連続曲線ルートを見せます。端末ごとに別ルートを生成する方式ではありません。
- 鞘・背負い具は安全性優先で、対象武器を選択している間だけ三人称に表示します。未選択スロットの武器を常時背中へ残すためのプレイヤー定義上書きや追従Entityは使用していません。
- 3DモデルのJSON・参照・UV・発光テクスチャは静的検査しますが、一人称の画面占有率、腕との接触、三人称の背中位置はMinecraft実機での最終確認が必要です。
- 4つのNPC売店は中央広場の固定位置です。建物内店舗へランダム移動する仕組みは未実装です。
- Zone粒子はプレイヤーから72ブロック以内の境界だけ表示します。遠距離ではHUDを目安に移動してください。

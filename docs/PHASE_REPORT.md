# Phase別 実装・テスト報告

## Phase 1 — 状態管理と基本進行

### 実装した内容

- `WAITING / GENERATING / COUNTDOWN / PLAYING / FINISHED` の状態機械
- 天窓・照明・ベンチ・植栽・色付き導線を備えたガラス張り待機ラウンジ
- 青い生成端末、緑の開始端末、紫の管理端末と南向き説明看板の自動設置
- 各端末は正面ボタン1個だけのコンソール型デザイン
- 街生成と試合開始の完全分離
- ボタン連打防止ロック
- 開始時点のオンラインプレイヤー登録
- 5 → 1 → START のタイトル表示
- 入力権限によるカウントダウン中の移動停止
- 死亡・退出による生存者除外
- 通常モードの最後の1人判定
- `TEST_MODE` の1人開始・自動終了停止と管理UIからの実行時切替
- 試合開始後30秒間の近接・飛び道具PvP保護

### 変更したファイル

- `scripts/game/GameState.js`
- `scripts/game/GameManager.js`
- `scripts/lobby/LobbyManager.js`
- `scripts/player/PlayerManager.js`
- `scripts/config.js`
- `scripts/main.js`

### テスト方法

1. 青い看板の生成ボタンを連打し、生成が1回だけ開始することを確認します。
2. 生成前に緑の開始ボタンを押し、拒否されることを確認します。
3. 生成完了後に緑ボタンを押し、カウントダウン中に移動できないことを確認します。
4. 紫の管理ボタンからTEST_MODEを切り替え、ONでは1人開始、OFFでは最低2人が必要なことを確認します。
5. 開始30秒以内は剣と矢の両方で対人ダメージが入らず、HUDの秒数終了後に解禁されることを確認します。

### 既知の問題

- 開始ボタンのブロックstate仕様が将来変更された場合、ボタン自動配置が失敗する可能性があります。その場合も `/scriptevent br:admin start` で開始できます。

## Phase 2 — 配置、HUD、キル、観戦

### 実装した内容

- 生成済みスポーン候補のシャッフルと重複回避
- ActionBarの残り人数、キル、Phase、縮小時間
- 直接攻撃と直近10秒のダメージ履歴によるキル加算
- 死亡・途中退出者の脱落
- リスポーン後のSpectator化
- 途中参加者の観戦化

### 変更したファイル

- `scripts/player/PlayerManager.js`
- `scripts/hud/HudManager.js`
- `scripts/game/GameManager.js`

### テスト方法

1. 2人以上で開始し、各プレイヤーが別の交差点へ配置されることを確認します。
2. プレイヤーAがBを倒し、Aのキルが1増えることを確認します。
3. Bがリスポーン後にSpectatorとなり、ブロック・アイテム・生存者へ干渉できないことを確認します。
4. 試合途中に別プレイヤーが参加し、参加者へ追加されず観戦になることを確認します。

### 既知の問題

- 10秒以上前の攻撃後に環境死した場合はキルとして扱いません。
- 一部の特殊な間接ダメージは攻撃者情報を返さず、キルが付かない場合があります。

## Phase 3 — 街生成

### 実装した内容

- 約321×321ブロック、11×11街区の専用アリーナ
- 道路、歩道、中央線、横断歩道、広場、公園、駐車場
- 小型・店舗・倉庫・オフィス・大型・タワー建物
- 最大46ブロック高の高層建物、中間階、実際に歩ける階段室、屋上設備
- 全建物の天井照明と照明付き入口
- 住宅の間仕切り・生活設備、店舗のレジ・商品棚、倉庫の作業区画
- 大型ビル各階の部屋・机・本棚
- 道路直下Y=50の東西4本・南北4本の地下格子網、12の戦闘駅室、中央大コンコース
- 中央広場周辺に移設した4つの緑ガラス屋根入口と、本線まで必ず開く階段下前室
- 地上から最下部まで向きを合わせた実階段ブロックと平坦な踊り場で接続
- 前室が最後から2段目を削っていた処理を修正し、2ブロック落差を解消
- 地下通路10ブロック間隔の天井灯、20ブロック間隔の両側壁灯
- 各駅室5灯と中央コンコース3×3灯による地下照明強化
- 駅室の外壁配置後に東西南北を再開通し、生成順による行き止まりを防ぐ処理
- 地下駅室・コンコースのLoot候補点と地下モンスター候補点
- 建物の種類、高さ、素材のランダム化
- Spawn / Loot / Supply候補点の生成時登録
- `system.runJob` による複数tick分散
- 80ブロック以下の区画単位でticking areaを移動する大規模生成
- fillBlocks失敗時の3回再試行と、区画・ブロック・座標を含むContent Log診断
- BedrockのfillBlocks上限32,768ブロックを超える処理の自動分割
- 書見台の署名済み本を再確認するときに無効なItemStackを参照しない修正
- ロビー全体を街の再生成範囲外へ移設し、生成開始前に全プレイヤーを安全ロビーへ退避
- TEST_MODE中の管理者は試合開始前でも特殊武器を実機テスト可能
- 特殊武器の発動・拒否・例外をContent Logへ記録し、Lore欠落時は専用名から復旧認識
- 街・地形リセット時に地下道空間を石で埋め戻し、地下Mobも撤去
- 階段の向きstateが利用不能な場合の既定向きフォールバック

### 変更したファイル

- `scripts/map/MapGenerator.js`
- `scripts/config.js`

### テスト方法

1. `/scriptevent br:admin generate` を実行します。
2. 道路が連結し、中央広場と複数種類の建物があることを確認します。
3. `clear` → `generate` を数回実行し、建物構成が変わることを確認します。
4. 生成中にTPS低下やwatchdog停止が起きないかPC・モバイルの両方で確認します。
5. 夜に各建物へ入り、入口・各階・奥の部屋が明るいことを確認します。
6. オフィスとタワーで、足場を使わず階段だけで各階へ上がれることを確認します。
7. 中央広場周辺の緑ガラス屋根4か所から地下へ入り、前室・駅室・中央コンコースを通って全方向へ抜けられることを確認します。

### 既知の問題

- 固定範囲の地形を上書きします。専用ワールドが必須です。
- 大型化と内装追加により、低性能端末では初回生成に数分かかる場合があります。
- 既存のticking area数が上限に達しているワールドでは、区画生成に失敗する可能性があります。

## Phase 4 — Loot生成

### 実装した内容

- 建物内・道路脇のLoot候補点
- 樽のランダム配置
- COMMON / UNCOMMON / RARE / EPIC の重み付き抽選
- 武器、防具、食料、回復、矢、特殊アイテム
- 管理コマンドによるLoot再配置
- UNCOMMONの毒蝕の短剣、RAREの氷牙・吸血剣、EPICの紅蓮剣・疾風の戦斧・雷鳴槍・重力槌
- 命中時の追加ダメージ、炎上・移動低下・毒・吸血・連鎖・ノックバック・打ち上げとクールダウン

### 変更したファイル

- `scripts/loot/LootManager.js`
- `scripts/map/MapGenerator.js`
- `scripts/config.js`

### テスト方法

1. 街生成後に `/scriptevent br:admin loot` を実行します。
2. 建物内と道路脇に樽があり、2〜4枠以上のアイテムが入ることを確認します。
3. 複数回再配置し、強い装備の頻度が低いことを確認します。
4. 特殊武器を手に持って攻撃し、説明どおりの効果・粒子・効果音が出ることを確認します。

### 既知の問題

- レア度はコンテナ単位ではなく、各抽選枠単位です。
- 特殊武器のベース外見はバニラ武器です。独自3Dモデルを使うResource Packは含みません。

## Phase 5 — セーフゾーン

### 実装した内容

- 235 → 180 → 125 → 70 → 25 の5Phase
- Phaseごとの待ち時間・連続縮小時間・外部ダメージ設定
- 最終円まで15分25秒の進行
- 60〜70秒の滑らかな半径・中心補間
- 次の円が現在の円内へ収まる中心移動制限
- Zone外プレイヤーへの定期ダメージ
- HUDへのPhaseと次回縮小時間
- 管理コマンドによる開始・強制縮小
- 赤い炎粒子と煙による縦方向のZone境界
- Zone外でプレイヤーを包む赤いモヤ
- HUDのZone外距離表示
- プレイヤー付近だけを描く距離制限による負荷対策
- 地下プレイヤーの高さへ合わせたZone境界描画

### 変更したファイル

- `scripts/zone/ZoneManager.js`
- `scripts/hud/HudManager.js`
- `scripts/config.js`

### テスト方法

1. `TEST_MODE = true` で試合を開始します。
2. `/scriptevent br:admin zone-shrink` で段階を進めます。
3. `state` とHUDで「次の縮小」「縮小中」「最終区域」が切り替わることを確認します。
4. 表示半径の外へ移動し、1秒間隔で設定ダメージを受けることを確認します。
5. 境界へ近づくと赤い縦壁が見え、外へ出ると周囲の赤いモヤとHUD距離が出ることを確認します。

### 既知の問題

- Zone境界は視覚用の粒子で、通過を妨げる物理壁ではありません。
- 72ブロックより遠い境界は描画せず、HUDで位置関係を判断します。
- 最終円到達後はタイマーが停止し、半径25のZone外ダメージが継続します。

## Phase 6 — 終了と完全リセット

### 実装した内容

- 初回街生成前の元地形を、旧版互換の地上36区画と追加の地下36区画へ分割してワールド保存
- `/scriptevent br:admin terrain-reset` による元地形復元
- 旧バージョンで元地形がない場合の平坦な草地フォールバック
- 地形リセット後の自動街生成停止と、開始ボタンによる再生成
- `WINNER / プレイヤー名` のタイトル
- 10秒後のロビー帰還
- インベントリ、装備、体力、効果、キル、生存状態、タグ、Zone、補給タイマーのリセット
- Loot、ドロップアイテム、街、地下道、地下Mobの削除
- NPC売店と購入UI状態の撤去
- 入力権限とゲームモードの復元
- 再読み込みなしの2試合目開始

### 変更したファイル

- `scripts/game/GameManager.js`
- `scripts/player/PlayerManager.js`
- `scripts/map/MapGenerator.js`
- `scripts/map/TerrainManager.js`
- `scripts/loot/LootManager.js`

### テスト方法

1. 通常モードで1人になるまで試合を進めます。
2. 勝者表示後、10秒で全員がロビーへ戻ることを確認します。
3. インベントリ、装備、タグ、体力、HUD、街がリセットされたことを確認します。
4. ゲームを再読み込みせず、生成ボタン→開始ボタンの順で2試合目を開始します。

### 既知の問題

- プレイヤー経験値と実績は変更しません。
- リセット中の大規模削除も複数tickに分散されるため、完了まで開始ボタンはロックされます。

## Phase 7 — 補給物資と管理機能

### 実装した内容

- Zone内の未使用交差点へ補給チェストを出現
- 補給物資の初回時刻、間隔、最大数の設定
- RARE / EPIC限定Loot
- 投下時の全員向けタイトル・座標通知と150秒間の紫色の炎・煙柱
- 強制開始、終了、リセット、街生成・削除、Loot再配置、Zone操作、補給、状態、生存者、テスト復活
- `weapon all` または武器名による特殊武器のテスト付与
- `br_admin` タグによるプレイヤー側の管理コマンド制限
- 看板付き紫色の物理管理端末と、日本語のボタン式管理UI
- 最初のプレイヤーへの管理タグ自動付与と、携帯管理用ヤギの角
- タグ付与・解除、管理ボタン、TEST_MODEを説明する署名済み本を書見台へ固定設置
- 中央広場の色分けされた4専門 `minecraft:npc` 売店、エメラルド通貨、食料・武器弾薬・防具・特殊武器の購入
- 旧版の村人店員を再生成時に撤去し、NPCへ自動移行
- 特殊武器商から7種類すべての特殊武器を購入可能
- NPCの挨拶、用件選択、おすすめ、店の説明、商品一覧、商品詳細、購入結果を分けた会話式売店UI
- 商品詳細画面での必要エメラルド数・所持数・不足数・効果・購入確認
- 会話本文の全商品価格表と、`エメラルド X個 → 商品`形式のボタン先頭価格表示
- 購入確認画面の「支払うもの／受け取るもの」分離表示と、購入ボタンへの消費数明記
- NPC連打による会話画面の重複防止と、会話開始・購入成功のContent Log記録
- 地下へ入った生存者の近くにだけ出現する専用モンスター
- 地下モンスターへの攻撃者記録とエメラルド1〜3個のドロップ報酬
- 地下通路の壁面路線帯、20ブロック間隔の門型フレーム、中央券売機風端末
- 待合ホーム・保守区画・物資庫・旧地下庭園の4種類の駅室内装
- 高層建物の階段を、実床高から段数を求める2ブロック幅U字折り返し式へ刷新
- 建物階段へ中央・上階踊り場、両側手すり、床照明、頭上2ブロック以上の空間を追加
- 管理画面へ基本時間、Zone時間、補給・地下イベント時間の編集フォームを追加
- 短め・標準・長めの時間プリセットと、初期値へ戻す操作を追加
- 時間設定をワールドDynamic Propertyへ保存し、再起動後も維持
- WAITING中だけ時間変更を許可し、進行中タイマーの破損を防止
- 地下Mobの入口安全圏、最短・最長出現距離、地点別30秒クールダウン
- 既定約2秒の煙予兆を挟む遅延出現と、プレイヤー接近時の安全キャンセル
- 地下人数に応じた最大数・1ウェーブ数の調整と、遠方・無人区画Mobの自動整理

### 変更したファイル

- `scripts/events/SupplyDropManager.js`
- `scripts/admin/DebugCommandManager.js`
- `scripts/admin/AdminControlManager.js`
- `scripts/shop/ShopManager.js`
- `scripts/underground/UndergroundManager.js`
- `scripts/lobby/LobbyManager.js`
- `scripts/game/GameManager.js`
- `scripts/config.js`

### テスト方法

1. ワールド最初のプレイヤーへ `br_admin` と管理用ヤギの角だけが配布されることを確認します。
2. ロビー右奥の書見台に本があり、`/tag @s add br_admin` と解除方法が書かれていることを確認します。
3. 紫端末とヤギの角の両方から同じ管理画面が開くことを確認します。
4. 管理画面からTEST_MODE、街、Loot、Zone、補給、特殊武器を操作します。
5. 街生成後、中央広場の4NPCへ話しかけ、挨拶→商品一覧→商品詳細→購入結果の順に会話が進むことを確認します。
6. エメラルド不足時は不足数が表示され、購入ボタンから先へ進まないことを確認します。
7. NPCを連打しても会話UIが重複しないことを確認します。
8. 地形リセット後にNPCが残らず、再生成後に各専門店1体ずつ、合計4体だけ復活することを確認します。
9. 管理タグのないプレイヤーから紫端末と管理コマンドが拒否されることを確認します。
10. 補給物資を投下し、タイトル・座標・紫色の縦マーカーが表示されることを確認します。
11. 試合中に地下へ入り、`地下略奪者`を倒してエメラルドがドロップすることを確認します。
12. 地下入口付近やプレイヤーの目前にはMobが出ず、駅室の離れた地点へ煙が出てから出現することを確認します。
13. 地下から全員退出して10秒後、残った地下Mobが整理されることを確認します。

### 既知の問題

- 補給物資は落下アニメーションなしで即時出現します。
- サーバーコンソール・コマンドブロック由来のscripteventは管理者操作として許可します。
- 売店NPCは中央広場の固定位置で、各専門店の商品構成は試合中に変化しません。

## 検証境界

ローカルではManifest、JavaScript構文、import解決、状態遷移、設定整合性を自動検証しています。Minecraft本体をこの作業環境から起動していないため、実機のマルチプレイヤー、チャンク読込、端末別性能、Bedrockランタイム固有挙動は上記手順での確認が必要です。

## v1.7.0 — ランダム都市と開始時カメラ演出

### 実装した内容

- 近未来メトロ・工業都市・緑化都市・非常警戒都市の4テーマ抽選
- テーマごとの建物比率、高さ補正、外壁パレット、街灯アクセント
- 救急病院・消防署・建設現場・通信塔から毎回3ランドマークを配置
- 北西・北東・南西・南東から高Loot地区を抽選し、追加Loot候補を登録
- 廃車・検問・バリケードを4〜7件配置し、道路片側4ブロックを常時開放
- 地下駅室4テーマの開始順を毎回変更
- 直前と完全に同じ都市プロファイルの再抽選
- 生成結果をチャットとContent Logへ表示
- 参加者固定後、街上空2カットと中央広場1カットをつなぐ開始時カメラツアー
- 演出の中断・失敗・リセット時に通常視点へ戻す安全処理

### 変更したファイル

- `scripts/map/GenerationProfile.js`
- `scripts/map/MapGenerator.js`
- `scripts/camera/StartCinematicManager.js`
- `scripts/game/GameManager.js`
- `scripts/main.js`
- `scripts/config.js`
- `manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. 青い生成ボタンを押し、完了チャットへ都市テーマ・ランドマーク・高Loot地区・道路イベント数が出ることを確認します。
2. 街で3つのランドマークと、通り抜け可能な廃車・検問・バリケードを確認します。
3. 街を削除して再生成し、建物構成・テーマ・ランドマーク位置・地下駅室の内装順が変わることを確認します。
4. 緑の開始ボタンを押し、プレイヤーが動かない状態で街上空→反対側上空→中央広場の演出が流れることを確認します。
5. 演出後に通常視点へ戻り、5秒カウントダウンから試合が始まることを確認します。
6. 演出中に管理者から強制終了し、カメラが通常視点へ戻ることを確認します。
7. Content Logで `city generation profile selected` と `start cinematic started/completed` を確認します。

### 既知の問題

- ランダム生成は同一シード方式ではないため、都市プロファイルを指定して完全再現する管理UIはありません。
- カメラツアーは全参加者共通の3カットです。
- Minecraft実機をこの作業環境から起動していないため、画面酔い・描画距離・低性能端末での見え方は実機確認が必要です。

## v1.7.1 — 参加登録・観戦・監査ログ

### 実装した内容

- ロビー入口にボタン1個の水色 `ENTRY / 参加・観戦` 端末を追加
- 初期状態は参加、押すたび次試合の参加・観戦を切替
- START時点の参加登録者だけを試合参加者として確定
- 不参加の一般プレイヤーを街上空のSpectatorへ移動
- 不参加または敗退した `br_admin` をCreativeでロビーへ移動
- 試合終了時は全員をAdventureへ戻し、次試合の参加・観戦希望は維持
- 参加者・観戦者一覧、各スポーン座標、役割変更、全状態遷移をContent Logへ記録
- ロビーの固定説明本へENTRYと観戦ルールを追記

### 変更したファイル

- `scripts/player/PlayerManager.js`
- `scripts/player/ParticipationManager.js`
- `scripts/lobby/LobbyManager.js`
- `scripts/game/GameManager.js`
- `scripts/config.js`
- `scripts/main.js`
- `manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. 2人以上で入り、片方だけ水色ENTRYを押して「観戦登録」にします。
2. STARTし、参加登録者だけがランダムスポーンとカメラ演出へ入ることを確認します。
3. 一般の観戦登録者がSpectatorで街上空へ、`br_admin`の観戦登録者がCreativeでロビーへ残ることを確認します。
4. 管理者が敗退した場合もCreativeへ移行し、管理メニューを操作できることを確認します。
5. 試合終了後、全員がAdventureでロビーへ戻り、ActionBarへ次試合の登録状態が表示されることを確認します。
6. Content Logで `match roster locked`、`unique spawn assigned`、`observer mode applied`、`game state changed` を確認します。

### 既知の問題

- 参加・観戦設定はプレイヤータグで維持されるため、自動的に毎試合参加へ戻りません。ENTRYで切り替えてください。
- Creativeの管理者はゲームへ干渉できるため、運営目的以外のブロック破壊・アイテム付与は避けてください。
- HUDの毎tick更新はContent Logの可読性と容量を守るため記録しません。

## v1.7.2 — 爆発保護・移動カメラ・日本語表示・体力ネームタグ

### 実装した内容

- クリーパー、TNT、その他の爆発から、生成した街・地下・ロビーのブロックを保護
- 爆発ダメージは残しつつ、生成範囲内のブロックだけを爆発の破壊対象から除外
- クリーパー対策を `mobGriefing=false` でも二重化
- 爆発元、保護ブロック数、範囲外の破壊対象数をContent Logへ記録
- 開始カメラを静止カット中心から、北西→北東→南東→低空接近→中央広場の連続移動へ変更
- 各カメラ移動区間と所要tickをContent Logへ記録
- 全プレイヤーのネームタグを「プレイヤー名」と「現在体力／最大体力」の2行表示へ変更
- ネームタグ更新を0.5秒間隔に抑え、体力変化そのものはログへ大量出力しない設計
- ロビー看板、管理画面、HUD、安全エリア、勝敗表示、特殊武器説明などの英語表示を可能な範囲で日本語化
- Manifestの表示名と説明を日本語化

### 変更したファイル

- `scripts/protection/ExplosionProtectionManager.js`
- `scripts/hud/NameTagManager.js`
- `scripts/camera/StartCinematicManager.js`
- `scripts/admin/AdminControlManager.js`
- `scripts/admin/DebugCommandManager.js`
- `scripts/game/GameManager.js`
- `scripts/hud/HudManager.js`
- `scripts/zone/ZoneManager.js`
- `scripts/lobby/LobbyManager.js`
- `scripts/player/PlayerManager.js`
- `scripts/player/ParticipationManager.js`
- `scripts/combat/SpecialWeaponManager.js`
- `scripts/loot/LootManager.js`
- `scripts/map/GenerationProfile.js`
- `scripts/underground/UndergroundManager.js`
- `scripts/shop/ShopManager.js`
- `scripts/main.js`
- `manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. 街を生成し、クリーパーを建物・地下・ロビー付近で爆発させます。
2. プレイヤーやMobには爆発ダメージが入り、街・地下・ロビーのブロックは欠けないことを確認します。
3. Content Logで `creeper terrain damage disabled` と `explosion blocks protected` を確認します。
4. 2人以上で開始し、各参加者の頭上が「名前」と「体力: 現在値/最大体力」の2行表示になることを確認します。
5. ダメージと回復の後、最大0.5秒ほどで頭上の体力が更新されることを確認します。
6. 試合開始時、視点が5地点を止まらずに移動し、最後に通常視点へ戻ることを確認します。
7. ロビー、管理画面、HUD、カウントダウン、勝敗、安全エリアの表示が日本語になっていることを確認します。
8. `npm test` を実行し、25ファイルの構文・型・Stable API検査が通ることを確認します。

### 既知の問題

- `br_admin`、`/scriptevent br:admin ...`、内部ゲーム状態名など、互換性に必要な識別子は英語のままです。
- `mobGriefing=false` により、クリーパー以外のMobによる地形変更もワールド全体で無効になります。
- ネームタグはMinecraft本体の表示距離や、しゃがみ状態などの標準表示規則に従います。
- 静的検査は完了していますが、クリーパー爆発、複数人のネームタグ、カメラ酔いはMinecraft実機で最終確認が必要です。

## v1.7.3 — 建設現場の生成修正・完全連続カメラ

### 実装した内容

- 画像で骨組みだけに見えていた建設現場ランドマークを全面改修
- 平坦な基礎、9本の構造柱、3つの歩行可能な実床、床下照明を追加
- 通常ビルと同じU字折り返し階段を使い、地上から最上階まで接続
- 各階へ外周安全柵、搬入口、部分施工済み外壁を追加
- 地上階へ現場事務所、窓、入口、資材箱、敷地柵を追加
- タワークレーンを床・階段と重ならない建物外周へ移動
- カメラを複数の長い移動命令から、1本のCatmull-Rom曲線へ変更
- 曲線を2tick間隔でサンプリングし、短い線形補間を連続発行して途中停止を排除
- カメラ経路を建物上端より高くし、終盤だけ中央広場へ滑らかに降下
- カメラ進行率を25%単位でContent Logへ記録

### 変更したファイル

- `scripts/map/MapGenerator.js`
- `scripts/camera/StartCinematicManager.js`
- `scripts/config.js`
- `scripts/game/GameManager.js`
- `scripts/main.js`
- `manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.7.3をインポートし、管理画面から既存の街を削除して再生成します。
2. 生成結果に「建設現場」が含まれるまで再生成し、骨組みだけでなく3階分の床があることを確認します。
3. 南側入口から入り、U字階段で最上階までジャンプなしで移動できることを確認します。
4. 外周安全柵、部分外壁、青い現場事務所、資材箱、照明、黄色いクレーンを確認します。
5. 試合開始時、カメラが最初から最後まで止まらず、方向転換も急に折れないことを確認します。
6. Content Logで `start cinematic seamless route started` と25%刻みの `seamless camera route checkpoint` を確認します。

### 既知の問題

- 既に生成済みの旧建設現場は自動で差し替わらないため、街削除または地形リセット後の再生成が必要です。
- 連続カメラは参加者ごとに約68回の短いカメラ更新を行います。非常に低性能な端末での滑らかさは実機確認が必要です。
- Minecraft本体はこの作業環境から操作していないため、画像で示された実ワールド上の見え方は再生成後に確認が必要です。

## v1.8.0 — 建物階段の再設計・専用外見の追加武器

### 実装した内容

- 高層建物と建設現場の階段を、3ブロック幅の直線階段を階ごとに反転させる構成へ再設計
- 各階へ広い踊り場、両側手すり、段下の支持構造、到着位置の床照明を追加
- 階段室を最初に一度だけ確保し、後から作る階が下階の手すり・照明・踊り場を消す生成順序の問題を修正
- `br:void_katana`、`br:solar_greatblade`、`br:storm_chain_spear` のカスタムアイテム3種を追加
- 虚空刀、日輪大剣、雷鎖槍へ個別のダメージ・耐久値・能力・クールダウンを設定
- 追加3種を街Loot、補給物資、特殊武器商、管理コマンドから入手可能に変更
- 追加3種専用の透過ピクセルアイコンを持つResource Packを追加
- Behavior PackからResource PackへのUUID依存関係を設定し、`.mcaddon`で一括導入できる構成へ変更

### 変更したファイル

- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_BP/items/void_katana.json`
- `BattleRoyale_BP/items/solar_greatblade.json`
- `BattleRoyale_BP/items/storm_chain_spear.json`
- `BattleRoyale_BP/scripts/map/MapGenerator.js`
- `BattleRoyale_BP/scripts/combat/SpecialWeaponManager.js`
- `BattleRoyale_BP/scripts/loot/LootManager.js`
- `BattleRoyale_BP/scripts/shop/ShopManager.js`
- `BattleRoyale_BP/scripts/admin/DebugCommandManager.js`
- `BattleRoyale_BP/scripts/admin/AdminControlManager.js`
- `BattleRoyale_BP/scripts/config.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_RP/manifest.json`
- `BattleRoyale_RP/textures/item_texture.json`
- `BattleRoyale_RP/textures/items/*.png`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. `BattleRoyale_Addon.mcaddon`をインポートし、ワールドでBehavior Packを有効にします。
2. 管理画面から街を削除して再生成し、高層建物の階段を1階から最上階まで歩きます。
3. 踊り場が床と連続し、両側手すり・段下支持・床照明が途中で欠けていないことを確認します。
4. TEST_MODEで `/scriptevent br:admin weapon void`、`solar`、`storm` を実行します。
5. または `/give @s br:void_katana`、`/give @s br:solar_greatblade`、`/give @s br:storm_chain_spear` を実行し、3種類の専用アイコンを確認します。
6. 各武器でMobを直接攻撃し、ActionBar通知、固有能力、クールダウン、Content Logの発動記録を確認します。
7. `npm test`を実行し、Manifest依存、カスタムアイテム定義、128×128 RGBA画像、階段構造、全JS構文・型検査が通ることを確認します。

### 既知の問題

- 追加3種は専用の2Dアイコンを持ちますが、独自3Dモデルや一人称アニメーションはまだありません。
- 既に生成済みの建物は自動更新されないため、街削除または地形リセット後の再生成が必要です。
- 静的検査とパッケージ検査は実施しますが、Minecraft実機での階段通行、マルチプレイヤー同期、各武器能力の最終確認が必要です。

## v1.8.1 — 階段通行修正・追加武器登録修正・管理画面拡張

### 実装した内容

- 実機画像で確認した、上階の逆向き階段が下階の頭上を塞ぐ問題を修正
- 北上便と南下便を左右の独立した3ブロック幅レーンへ分離
- 各階の踊り場だけで左右レーンを接続し、全段に2ブロック以上の頭上空間を確保
- Content Logの `menu_category.group` 名前空間エラーに対応し、3カスタム武器から問題の任意項目を削除
- 管理メニューの特殊武器ボタンを専用選択画面へ変更
- 全10種、新3種まとめ、虚空刀・日輪大剣・雷鎖槍を含む各10種の個別付与ボタンを追加
- 武器ごとに例外とインベントリ満杯を判定し、1種の失敗で残りすべてが止まらないよう修正
- 管理者による各武器の付与成功・失敗・集計をContent Logへ記録

### 変更したファイル

- `BattleRoyale_BP/items/void_katana.json`
- `BattleRoyale_BP/items/solar_greatblade.json`
- `BattleRoyale_BP/items/storm_chain_spear.json`
- `BattleRoyale_BP/scripts/map/MapGenerator.js`
- `BattleRoyale_BP/scripts/admin/AdminControlManager.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.8.1の`.mcaddon`を再インポートして、Content Log先頭が `main.js loaded / version 1.8.1` になっていることを確認します。
2. 起動直後のContent Logに `Error Parsing Item` と `Missing icon for data-driven item` が出ないことを確認します。
3. 管理メニューの「特殊武器を選んで入手」を開き、「専用外見の新3種を入手」を押します。
4. 虚空刀・日輪大剣・雷鎖槍が専用アイコン付きでインベントリへ入ることを確認します。
5. 街を削除して再生成し、高層建物の左右2レーン階段を1階から最上階まで歩いて確認します。
6. `npm test`を実行し、アイテム定義、管理武器UI、左右レーン分離、全JS構文・型検査を確認します。

### 既知の問題

- 既に生成済みの街の階段は変わらないため、v1.8.1導入後に街削除または地形リセットから再生成が必要です。
- この作業環境ではMinecraft内の再インポート後ログと実際の徒歩通行までは自動確認できません。

## v1.8.2 — 特殊武器の持ち向き・開始タイトル表示修正

### 実装した内容

- 虚空刀・日輪大剣・雷鎖槍の専用画像を、右手で持った際に柄がプレイヤー側、刃先が外側へ向く左右方向へ修正
- 3画像をResource Pack用の128×128 RGBA PNGとして再出力
- カメラツアー中の長い都市概要をタイトルから除外
- カメラタイトルを「都市テーマ」「物資密集地区」の短い2行へ分割
- 目印施設をActionBarへ移し、完全な都市概要は従来どおりチャットとContent Logへ保存
- カウントダウン後を「試合開始」「最後まで生き残れ！」「対人戦保護 XX秒」の改行表示へ変更
- Behavior PackとResource Packのバージョンを1.8.2へ更新

### 変更したファイル

- `BattleRoyale_BP/scripts/camera/StartCinematicManager.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `BattleRoyale_RP/textures/items/br_void_katana.png`
- `BattleRoyale_RP/textures/items/br_solar_greatblade.png`
- `BattleRoyale_RP/textures/items/br_storm_chain_spear.png`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.8.2の`.mcaddon`を再インポートし、Behavior PackとResource Packの両方が1.8.2になったことを確認します。
2. 管理メニューの特殊武器画面から「専用外見の新3種を入手」を押します。
3. 一人称と三人称で各武器を持ち、柄が手元、刃先が体の外側へ向くことを確認します。
4. 街を生成して試合を開始し、カメラ中のテーマと物資密集地区が2行で切れずに表示されることを確認します。
5. カウントダウン後に「試合開始」、次の2行に生存目標と対人戦保護時間が表示されることを確認します。
6. Content Logで `main.js loaded / version 1.8.2` と完全な都市概要が残ることを確認します。
7. `npm test`を実行し、Manifest、PNG、改行タイトル、全JS構文・型検査が通ることを確認します。

### 既知の問題

- 追加3種は専用2Dアイコンを手持ち装備として描画します。独自3Dモデルと専用一人称アニメーションは未実装です。
- 静的検査では表示文字列と画像形式を確認できますが、機種・GUI倍率ごとの見切れと実際の手持ち角度はMinecraft実機で最終確認が必要です。

## v1.9.0 — 特殊武器3種の完全3D化・構え・実動チャージ

### 実装した内容

- 虚空刀・日輪大剣・雷鎖槍それぞれに独立したBedrock Geometryを追加
- `minecraft:attachable`で手持ちスロットへモデルをバインドし、プレイヤー本体定義の上書きを回避
- 一人称と三人称で、位置・角度・縮尺を別々に設定
- `variable.attack_time`へ同期する斬撃・大振り・突きアニメーションを武器別に追加
- しゃがみ中のチャージ構え、発光部の脈動、雷鎖槍の鎖振動を追加
- Vanillaの`entity_emissive`と64×64 BGRA TGAのアルファ強度を使い、刃・炉心・雷芯を部分発光
- 三人称で虚空刀の鞘、日輪大剣の背負い具、雷鎖槍の背面ラックを`body`骨へ直接バインド
- 日輪大剣は両手寄り、虚空刀は抜刀寄り、雷鎖槍は突き寄りの腕構えを追加
- しゃがみチャージをScriptへ実装し、1.2秒・1.7秒・1.4秒でそれぞれ準備完了
- チャージ完了後5秒間、次の命中の威力・状態異常・範囲・引力・連鎖数を武器別に強化
- 開始、完了、キャンセル、時間切れ、消費、強化命中をContent Logへ記録
- 管理メニューと既存コマンドから入手した武器だけでなく、`/give`した専用IDも特殊武器として認識
- 既知の安定版v1.8.2を`BattleRoyale_Addon_v1.8.2_rollback.mcaddon`として保存

### 変更したファイル

- `BattleRoyale_BP/scripts/combat/SpecialWeaponManager.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `BattleRoyale_RP/attachables/br_void_katana.attachable.json`
- `BattleRoyale_RP/attachables/br_solar_greatblade.attachable.json`
- `BattleRoyale_RP/attachables/br_storm_chain_spear.attachable.json`
- `BattleRoyale_RP/models/entity/br_void_katana.geo.json`
- `BattleRoyale_RP/models/entity/br_solar_greatblade.geo.json`
- `BattleRoyale_RP/models/entity/br_storm_chain_spear.geo.json`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- `BattleRoyale_RP/textures/entity/br_void_katana_3d.tga`
- `BattleRoyale_RP/textures/entity/br_solar_greatblade_3d.tga`
- `BattleRoyale_RP/textures/entity/br_storm_chain_spear_3d.tga`
- `tools/generate_weapon_3d_textures.mjs`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.0の`.mcaddon`を再インポートし、Behavior PackとResource Packの両方を更新します。
2. Content Log先頭の`main.js loaded / version 1.9.0`を確認し、Attachable・Geometry・Animation・Textureの読み込みエラーがないことを確認します。
3. TEST_MODEをONにし、管理メニューの「専用外見の新3種を入手」で3武器を取得します。
4. 各武器を一人称で持ち、画面を過度に塞がず、柄が手元、刃先が外側にあることを確認します。
5. 三人称へ切り替え、武器別の腕構えと、鞘・背負い具・背面ラックが体へ追従することを確認します。
6. 通常攻撃を行い、虚空刀は斬撃、日輪大剣は大振り、雷鎖槍は突きと鎖振動になることを確認します。
7. しゃがみ続けてActionBarゲージを満タンにし、発光脈動、粒子、準備完了音を確認します。
8. 準備完了後5秒以内にMobへ命中させ、強化メッセージ、強化ダメージ・範囲・引力を確認します。
9. 武器を持ち替える、途中で立つ、5秒待つ操作でチャージが解除され、Content Logへ理由が残ることを確認します。
10. `npm test`を実行し、Manifest、Attachable参照、全Animation ID、Geometry骨、64×64 UV範囲、TGAヘッダーと発光アルファ、Script構文・型検査を確認します。

### 既知の問題

- 安全性優先のためプレイヤーClient Entityは上書きしていません。鞘・背負い具は対象武器を選択中の三人称だけ表示され、別スロットへ切り替えると消えます。
- 静的検査ではResource Pack内の参照整合性まで確認できますが、端末ごとの一人称FOV、腕スキン、三人称カメラ距離による微調整はMinecraft実機画像が必要です。
- Resource Packを更新せずBehavior Packだけをv1.9.0へすると3D表示されません。`.mcaddon`を使って両方を同時更新してください。

## v1.9.1 — 3Dモデル読込とチャージ表示の実機ログ修正

### 実装した内容

- 実機Content Logで3武器すべてに出ていた`binding | body | unknown token`を修正
- 背面装備BoneのBindingをMolang文字列`'body'`へ変更し、Geometry検証失敗と`geometry not found?`の連鎖を解消
- Attachableでは未定義になる場合がある`variable.attack_time`を、Molangのnull合体演算子で安全に参照
- チャージゲージの`■`・`□`をASCIIの`|`・`.`へ変更し、進捗率も数字で表示
- Behavior Pack、Resource Pack、依存関係、起動ログ、ロビー管理本をv1.9.1へ統一
- 修正前のv1.9.0を`BattleRoyale_Addon_v1.9.0_rollback.mcaddon`へ保存

### 変更したファイル

- `BattleRoyale_RP/models/entity/br_void_katana.geo.json`
- `BattleRoyale_RP/models/entity/br_solar_greatblade.geo.json`
- `BattleRoyale_RP/models/entity/br_storm_chain_spear.geo.json`
- `BattleRoyale_RP/attachables/*.attachable.json`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- `BattleRoyale_BP/scripts/combat/SpecialWeaponManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- Behavior/Resource両方の`manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.1の`.mcaddon`をインポートし、Behavior PackとResource Packの表示が両方1.9.1であることを確認します。
2. ワールドへ入り、起動ログの`main.js loaded / version 1.9.1`を確認します。
3. 管理メニューから3D特殊武器3種を入手し、一人称と三人称でモデルが表示されることを確認します。
4. 武器を持ってしゃがみ、`[||||......] 40%`形式の表示と、完了後の強化攻撃を確認します。
5. 新しいContent Logに`geometry file didn't validate`、`geometry not found?`、`unknown variable 'variable.attack_time'`がないことを確認します。

### 既知の問題

- Minecraftの実レンダラーによる手の位置・視野角・スキンとの干渉は、静的検査では完全再現できません。
- `variable.attack_time`がAttachableへ渡らない環境では専用の追加スイング補正は0になりますが、モデル、構え、チャージ、武器能力と通常の腕振りは動作します。

## v1.9.2 — 病院標章と三人称武器位置の修正

### 実装した内容

- 病院正面の赤い十字形ブロック装飾を完全に撤去
- 病院の外壁配色を白・水色へ変更し、正面表示を青いブロック文字「H」に変更
- 添付画像で確認した、虚空刀が手から左下へ離れて浮く三人称オフセットを修正
- 日輪大剣・雷鎖槍にも同じItem Slot Bone基準の補正を適用
- 修正前のv1.9.1をロールバック用に保存

### 変更したファイル

- `BattleRoyale_BP/scripts/map/MapGenerator.js`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.2をインポートし、街を再生成します。既に生成済みの旧病院は自動では書き換わりません。
2. 病院正面が青い「H」で、赤い十字形が存在しないことを確認します。
3. 3種類の武器を順番に持って三人称へ切り替え、柄が右手の位置から離れていないことを確認します。
4. Content LogにGeometry・Attachable・Animationエラーがないことを確認します。

### 既知の問題

- 三人称の最終位置はMinecraft本体のスキン腕幅やカメラ角度で数ピクセル変わるため、実機画像での最終確認が必要です。

## v1.9.3 — 一人称の保持位置修正

### 実装した内容

- 一人称で3D武器が手から離れて見える独自オフセットを撤去
- 公式の手持ちAttachableで使われる配置方向を基準に、3武器それぞれの長さへ合わせた位置・角度・縮尺へ調整
- 虚空刀と雷鎖槍は`[-7, -3, -2]`、日輪大剣は`[-7.5, -4, -1]`を一人称の保持基準に設定
- 三人称のItem Slot Bone中心補正と、病院の青いH表示を維持
- 修正前のv1.9.2をロールバック用に保存

### 変更したファイル

- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.3をインポートして一人称へ切り替えます。
2. 3武器を順番に選び、右手側から柄が伸び、刃先が画面外方向を向くことを確認します。
3. しゃがみチャージ中にも武器が画面中央から分離しないことを確認します。
4. 三人称でも柄が右手から離れていないことを確認します。

### 既知の問題

- 実機の画面比率・FOV・スキン腕幅による最終的な数ピクセルの差は、導入後の一人称画像で追加調整します。

## v1.9.4 — 武器の手元アンカー再構築

### 実装した内容

- 添付画像で確認した、一人称で武器全体が右上へ浮き、三人称で身体を横切る問題を修正
- 各3DモデルへItem Slot Boneと結合する`hand_anchor`を追加
- `hand_anchor`を武器先端側、攻撃回転用の`weapon_root`を柄側に分離し、保持と攻撃で同じ不適切なピボットを共有しない構造へ変更
- 一人称と三人称の保持座標を、Mojang公式トライデントのモデル原点・保持アニメーションと同じ座標系へ統一
- 攻撃、チャージ、発光、鞘・背負い具は子ボーン側へ維持
- 修正前のv1.9.3をロールバック用に保存

### 変更したファイル

- `BattleRoyale_RP/models/entity/br_void_katana.geo.json`
- `BattleRoyale_RP/models/entity/br_solar_greatblade.geo.json`
- `BattleRoyale_RP/models/entity/br_storm_chain_spear.geo.json`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.4の`.mcaddon`をインポートし、Behavior PackとResource Packの両方が1.9.4であることを確認します。
2. 管理メニューから3種類の特殊武器を入手します。
3. 一人称で、柄側が画面右下の手元へ入り、刀身だけが右上へ浮いていないことを確認します。
4. 三人称の正面・背面で、武器が胴体を貫かず右手の動きへ追従することを確認します。
5. 通常攻撃としゃがみチャージを行い、保持アンカーから武器が分離しないことを確認します。
6. Content LogにGeometry、Attachable、Animationのエラーがないことを確認します。

### 既知の問題

- Minecraft本体の実レンダラーは静的テストでは再現できないため、手と柄の最終的な数ピクセルの一致は実機画像で確認します。

## v1.9.5 — 実機画像からの保持位置再計算

### 実装した内容

- v1.9.4の実機画像を基準に、画面上の右手中心と柄中心の差をピクセル計測
- 画面上のプレイヤー身長約312pxをMinecraftモデル高32単位で割り、約9.75pxを1モデル単位として換算
- 柄中心のずれ約110px右・約180px上を、約11単位左・約18.5単位下への補正として算出
- 三人称の位置を`[-9.5, 16, -10.5]`へ変更し、右手中心へ移動
- 一人称は独自Attachableのバインド補正を含む`[0, 14.5, 2.4]`へ変更
- v1.9.4で追加した保持用`hand_anchor`と攻撃用`weapon_root`の分離構造は維持
- 修正前のv1.9.4をロールバック用に保存

### 変更したファイル

- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.5をインポートし、Behavior PackとResource Packが両方1.9.5であることを確認します。
2. 虚空刀を持ち、三人称正面で柄が右手へ重なることを確認します。
3. 三人称背面、斜め、歩行中でも武器が頭上へ浮かないことを確認します。
4. 一人称で柄が右下の手元へ収まり、武器だけが画面中央へ浮かないことを確認します。
5. 日輪大剣と雷鎖槍でも同じ確認を行います。

### 既知の問題

- 今回は実機画像から計測した値なので、FOVを既定値から大きく変更している場合は見かけ上の数ピクセル差が残る可能性があります。

## v1.9.6 — Behavior Pack・Resource Pack自動連携修正

### 実装した内容

- Minecraftのインストール済みパックを確認し、BP/RPは両方v1.9.5だが対象ワールドの`world_resource_packs.json`が空であることを特定
- Behavior PackからResource Packへの依存に加え、Resource PackからBehavior Packへの相互依存を追加
- Resource Packへ`pack_scope: "world"`を追加し、ワールド単位のコンパニオンパックとして扱う構成へ変更
- v1.9.5の武器保持座標を維持
- Content Logで発見した署名本の16バイト上限エラーを、短いタイトル`BR本 1.9.6`へ変更して修正
- 修正前のv1.9.5をロールバック用に保存

### 変更したファイル

- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.6の`.mcaddon`をインポートします。
2. 既存ワールドではBehavior Packを一度無効化し、再び有効化して依存関係を再解決します。
3. Resource Packの「使用中」に`スクリプト・バトルロイヤル リソース 1.9.6`が自動追加されたことを確認します。
4. ワールドを開き、Content Logに`main.js loaded / version 1.9.6`が記録されることを確認します。
5. 管理本が書見台へ置かれ、タイトル長エラーが出ないことを確認します。

### 既知の問題

- v1.6.1から継続して有効化されている既存ワールドは、依存関係を再評価させるためBehavior Packの無効化・再有効化が1回必要です。

## v1.9.7 — 武器の柄中心直接バインド

### 実装した内容

- v1.9.6の実機画像で、保持アニメーションの正のY補正が武器をさらに上へ移動させていたことを確認
- 一人称・三人称の画面座標による位置補正をすべて廃止し、保持位置を`[0, 0, 0]`へ統一
- 各モデルの実際の柄キューブから握り中心を算出し、Item Slot Boneへ直接結合
  - 虚空刀: 柄のY範囲`7～17`から中心`12`、アンカー`[0, 12, -6]`
  - 日輪大剣: 柄のY範囲`4～16`から中心`10`、アンカー`[0, 10, -6]`
  - 雷鎖槍: 柄のY範囲`5～17`から中心`11`、アンカー`[0, 11, -6]`
- カメラ方向に依存しない構造へ変更し、一人称・三人称では回転と縮尺だけを個別調整
- 自動テストへ「アンカー座標が柄キューブの幾何学的中心と一致する」検査を追加
- v1.9.6で追加したBehavior Pack・Resource Packの相互依存と`pack_scope: world`を維持
- 修正前のv1.9.6をロールバック用に保存

### 変更したファイル

- `BattleRoyale_RP/models/entity/br_void_katana.geo.json`
- `BattleRoyale_RP/models/entity/br_solar_greatblade.geo.json`
- `BattleRoyale_RP/models/entity/br_storm_chain_spear.geo.json`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.7の`.mcaddon`をインポートし、Behavior PackとResource Packが両方1.9.7になっていることを確認します。
2. 既存ワールドではBehavior Packを一度無効化してから再有効化し、v1.9.7のResource Packも使用中になったことを確認します。
3. 管理本から3種類の特殊武器を入手します。
4. 三人称の正面・背面・斜めで、柄の中央が右手に追従し、武器が頭上へ浮かないことを確認します。
5. 一人称で、柄が手元から分離せず、視点移動中にも武器だけが空中へ残らないことを確認します。
6. 通常攻撃としゃがみチャージを行い、保持アンカーから武器が外れないことを確認します。
7. Content LogにGeometry、Attachable、Animation、依存関係のエラーがないことを確認します。

### 既知の問題

- JSON構造、モデル座標、依存関係、パッケージ内容は自動検証できますが、Minecraft本体での最終的な描画位置だけは実機導入後の確認が必要です。

## v1.9.8 — 一人称の手元位置・三人称の保持角度調整

### 実装した内容

- v1.9.7の実機画像3枚を基準に、位置と角度の問題を分離して再調整
- 柄中心アンカーと三人称の右手位置は変更せず維持
- 一人称だけを`[0.75, -2.5, 0.5]`へ小さく移動し、手元より浮いて見える状態を右下方向へ補正
- 三人称の刀身が直立しすぎていたため、Z回転だけを外側方向へ追加
  - 虚空刀: `-20° → -42°`
  - 日輪大剣: `-22° → -40°`
  - 雷鎖槍: `-10° → -32°`
- 攻撃、チャージ、発光、背中装備の構造とアニメーションは維持
- 修正前のv1.9.7をロールバック用に保存

### 変更したファイル

- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.8の`.mcaddon`をインポートし、Behavior PackとResource Packを両方v1.9.8へ更新します。
2. 一人称で3武器を持ち替え、柄が画面中央で浮かず右下の手元へ寄っていることを確認します。
3. 三人称の正面では、刀身が右手から画面外側へ斜め上に伸びることを確認します。
4. 三人称の背面でも、刀身が右手から反対側へ折れず外側へ伸びることを確認します。
5. しゃがみチャージと通常攻撃で、武器が握り中心から外れないことを確認します。
6. Content LogにAttachable、Animation、依存関係のエラーがないことを確認します。

### 既知の問題

- 今回の角度は提供された正面・背面画像を基準にしています。歩行、ダッシュ、細い腕スキンでの最終的な見え方はMinecraft上での追加確認が必要です。

## v1.9.9 — 公式Attachable基準への再構築・依存停止回避

### 実装した内容

- v1.9.8導入後のContent Logとワールド設定を確認し、BP/RPファイルは両方コピー済みでも、BPがRP依存関係エラーで起動前に停止していたことを特定
- BPからRP、RPからBPへのパック依存を取り除き、どちらかの認識に失敗してもワールドとScript APIを起動できる構成へ変更
- BP/RPは引き続き1つの`.mcaddon`へ同梱し、ワールド設定で両方を個別に有効化する方式へ変更
- 画面画像から補正値を追加する方式を廃止
- Microsoft公式Custom ItemsのWrenchモデルと同じ、Item Slot Boneへ固定`[125, 0, 0]`回転を持たせる方式へ変更
- 一人称・三人称の保持アニメーションから追加位置・追加回転を撤去し、バインド姿勢の上へスケールだけを適用
- 柄中心アンカー、攻撃用子ボーン、チャージ、発光、背中装備は維持
- 修正前のv1.9.8をロールバック用に保存

### 変更したファイル

- `BattleRoyale_RP/models/entity/br_void_katana.geo.json`
- `BattleRoyale_RP/models/entity/br_solar_greatblade.geo.json`
- `BattleRoyale_RP/models/entity/br_storm_chain_spear.geo.json`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.9の`.mcaddon`をインポートします。
2. ワールドのビヘイビアーパックとリソースパックから、v1.9.9の両方を個別に有効化します。
3. どちらを先に有効化しても「依存関係が失われています」が出ないことを確認します。
4. ワールド開始後、Content Logに`main.js loaded / version 1.9.9`があることを確認します。
5. 一人称、三人称正面、三人称背面、インベントリ画面で3武器の柄が手元へ接続されることを確認します。
6. 通常攻撃としゃがみチャージで、武器がバインド位置から外れないことを確認します。

### 既知の問題

- RPを有効にしなかった場合でもゲームは起動しますが、専用3Dモデルと専用アイコンは表示されません。
- Microsoft公式の固定姿勢を採用した最初の版であり、武器ごとの最終的な微調整はv1.9.9を実機表示した画像を基準に行います。

## v1.9.10 — 右手の握り接触表現

### 実装した内容

- v1.9.9で武器本体の位置が許容範囲になったため、柄中心と武器位置は変更せず維持
- Microsoft公式Custom Itemsサンプルの一人称右腕ガイドを3武器へ追加
  - `rightArm`回転: `[95, -45, 115]`
  - `rightArm`位置: `[13.5, -10, 12]`
- 一人称・三人称の`rightItem`を`[0, 0, -1]`へ移動し、柄を手の内側へ1モデル単位だけ差し込む接触補正を追加
- 保持位置、125度の固定バインド、武器サイズ、攻撃・チャージ・発光・背中装備は変更なし
- BP/RPの独立有効化方式を維持
- 修正前のv1.9.9をロールバック用に保存

### 変更したファイル

- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- Behavior/Resource両方の`manifest.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.9.10の`.mcaddon`をインポートし、BP/RPの両方を個別に有効化します。
2. 一人称で武器の柄と右手が重なり、武器だけが空中に浮いて見えないことを確認します。
3. 三人称の正面・背面で、右手が柄へ接触しつつv1.9.9の武器位置が維持されていることを確認します。
4. インベントリ画面でも右手と柄の間に明確な空間がないことを確認します。
5. 通常攻撃としゃがみチャージで、右腕と武器の接触が崩れないことを確認します。

### 既知の問題

- プレイヤーのクラシックスキンと細い腕スキンでは腕幅が異なるため、手と柄の重なり量に小さな差が出る可能性があります。

## v1.9.10 表示品質調整 — 視点別の縮尺・構え

### 実装した内容

- 実機画像で確認できた、三人称の刃先が地面へ伸びすぎる問題と、一人称で武器が画面中央を占有する問題を補正
- 柄中心のItem Slot Boneと公式125度バインドは維持し、保持アニメーションだけを視点別に調整
- 一人称では3武器を縮小して右下へ移動し、手元から画面中央へ自然に伸びる構図へ変更
- 三人称とインベントリプレビューでは、柄の接触点を大きく動かさず武器を縮小・上方補正
- 虚空刀の片手構えを強め、日輪大剣と雷鎖槍は左右の腕を使う支持姿勢へ変更
- 固定開発パックへ反映し、`.mcaddon`再インポートなしで確認できる状態に更新

### 変更したファイル

- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- `tests/validate.mjs`
- `README.md`
- `docs/PHASE_REPORT.md`

### テスト方法

1. Minecraftを起動して「バトロワ」を開きます。
2. 管理者フォームから特殊武器3種を取得します。
3. 一人称で武器が画面中央を隠しすぎず、右下の手元側に収まることを確認します。
4. 三人称正面・背面とインベントリ画面で、柄が手元にあり刃先が地面へ大きく突き抜けないことを確認します。
5. 日輪大剣と雷鎖槍で両腕の構えを確認します。

### 既知の問題

- 静的検証と開発用パックへの反映は完了していますが、最終的な画面上の位置はMinecraft実機での再確認が必要です。

## v1.9.10 接点再計算 — 手と武器の隙間修正

### 実装した内容

- 一人称・三人称・インベントリで共通して残っていた、手と柄の間の隙間を再調査
- 保持アニメーションのプレイヤーボーン名を、Stable版公式プレイヤーアニメーションと同じ小文字の`rightarm`・`rightitem`・`leftarm`へ統一
- 武器だけを手から離していた`hand_anchor`の追加位置を全視点で`[0, 0, 0]`へ戻し、モデル内で計算済みの柄中心をItem Slot Boneへ直接固定
- 一人称の`rightitem`位置を固定値ではなく、公式一人称と同じ右腕・右手スロットの既定ピボット差から計算
- 三人称とインベントリは`rightitem`を`[0, 0, 0]`とし、接点を動かさず回転と縮尺だけを維持
- 攻撃・チャージ時の腕ボーンも同じ命名へ統一

### 変更したファイル

- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- `tests/validate.mjs`
- `README.md`
- `docs/PHASE_REPORT.md`

### テスト方法

1. Minecraftを完全終了した状態で`アドオン更新.bat`を実行します。
2. ワールドを開き、管理者フォームから特殊武器3種を取得します。
3. 一人称で柄と右手が離れず、視点を上下左右へ動かしても接点が追従することを確認します。
4. 三人称の正面・背面・斜めとインベントリ画面で、柄中心が右手に重なることを確認します。
5. 通常攻撃としゃがみチャージでも接点が外れないことを確認します。

### 既知の問題

- JSON・参照・接点計算は静的検証済みですが、クラシック腕と細い腕の見た目の差を含む最終確認はMinecraft実機が必要です。

## v1.9.11 骨格方式変更 — 実機で変化しなかった保持修正の置換

### 実装した内容

- 19:54の実機画像9枚とContent Logを確認し、最新版は読み込まれているのに手と柄の分離が残ることを確認
- `rightarm`などをAttachableアニメーションから操作しても、表示中のプレイヤー腕と武器が同じ変換にならない設計を撤去
- Microsoft公式Attachable資料の「holder骨格をモデルへ複製する方式」へ変更
  - `root → waist → body → rightArm → rightItem`
  - 左腕側も`leftArm → leftItem`を複製
- `hand_anchor`を複製した`rightItem`の直接の子へ変更し、従来の`binding`との混在を廃止
- 各武器の物理的な柄中心から`rightItem`の公式ピボット`[-6, 15, 1]`までの差を計算
  - 虚空刀: `[-6, 3, 7]`
  - 日輪大剣: `[-6, 5, 7]`
  - 雷鎖槍: `[-6, 4, 7]`
- 鞘・背負い具・背面ラックも複製した`body`の子へ変更
- 武器側から腕やアイテムスロットを独自に動かす処理を削除し、プレイヤー本体の実際の手の動きへ追従させる構造へ変更

### 変更したファイル

- `BattleRoyale_RP/models/entity/br_void_katana.geo.json`
- `BattleRoyale_RP/models/entity/br_solar_greatblade.geo.json`
- `BattleRoyale_RP/models/entity/br_storm_chain_spear.geo.json`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- `tests/validate.mjs`
- `README.md`
- `docs/PHASE_REPORT.md`

### テスト方法

1. Minecraftを完全終了します。
2. `アドオン更新.bat`を実行して固定開発パックを更新します。
3. Minecraftを起動し、3武器を一人称・三人称・インベントリで順番に確認します。
4. 柄中心が右手に追従し、視点やプレビュー回転で武器だけが空中へ残らないことを確認します。
5. 通常攻撃としゃがみチャージでも接点が外れないことを確認します。

### 既知の問題

- 静的検査では複製骨格、親子関係、柄中心から右手ピボットまでの座標一致を確認済みです。最終的な描画結果はMinecraft再起動後の実機確認が必要です。

## v1.10.0 — 3D特殊飛び道具

### 実装した内容

- Stable Script APIのItem Custom Componentから実体弾を発射する`ProjectileWeaponManager`を追加
- 弾薬不要の3D飛び道具を3種類追加
  - 蒼雷連弩: 高速雷弾、直撃5、近くの敵2体へ2ダメージ、再発射1.2秒
  - 炎星砲: 低速火球、直撃8、半径4.5へ5ダメージと炎上、再発射4秒
  - 霜晶杖: 氷弾、直撃4、半径3.25へ2ダメージと鈍足、直撃対象は弱体化、再発射2.5秒
- 投射物の所有者を記録し、プレイヤーが倒した場合は既存のキル数へ加算できるダメージ原因に統一
- 対人戦保護時間・観戦者・敗退者・試合状態を発射時と着弾時の両方で判定
- 炎星砲は爆発APIを使わず、範囲ダメージと炎上だけを適用して街・地下・ロビーを破壊しない方式に変更
- 3武器それぞれへ専用アイコン、発光3Dモデル、保持モデル、発射アニメーション、軌跡パーティクルを追加
- 既存の柄接触を維持する複製プレイヤー骨格方式で、右手ピボットとグリップ中心を武器ごとに計算
- Loot、遺物商人、管理者フォームへ統合し、管理者は`3D飛び道具3種を入手`から一括取得可能
- BP/RPをv1.10.0へ更新し、v1.9.11をロールバック用に保存
- 配布物を一括再生成する`Build-BattleRoyalePackages.ps1`を追加

### 変更したファイル

- `BattleRoyale_BP/scripts/combat/ProjectileWeaponManager.js`
- `BattleRoyale_BP/scripts/combat/SpecialWeaponManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/admin/AdminControlManager.js`
- `BattleRoyale_BP/scripts/shop/ShopManager.js`
- `BattleRoyale_BP/scripts/loot/LootManager.js`
- `BattleRoyale_BP/items/storm_repeater.json`
- `BattleRoyale_BP/items/ember_cannon.json`
- `BattleRoyale_BP/items/frost_wand.json`
- `BattleRoyale_RP/attachables/br_*`
- `BattleRoyale_RP/models/entity/br_*`
- `BattleRoyale_RP/textures/entity/br_*`
- `BattleRoyale_RP/textures/items/br_*`
- `BattleRoyale_RP/animations/br_special_weapons.animation.json`
- `BattleRoyale_RP/textures/item_texture.json`
- `tools/generate_projectile_weapon_assets.mjs`
- `tools/Build-BattleRoyalePackages.ps1`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. Minecraftを完全終了して`アドオン更新.bat`を実行します。
2. Minecraftを起動し、管理者フォームの`特殊武器を選んで入手`から`3D飛び道具3種を入手`を選びます。
3. テストモードを有効にするか試合を開始し、各武器を手に持って使用します。
4. 蒼雷連弩の高速弾と連鎖、炎星砲の範囲炎上、霜晶杖の鈍足・弱体化を確認します。
5. 対人戦保護時間中は他プレイヤーがダメージを受けず、解除後はダメージとキル数が記録されることを確認します。
6. 炎星砲を建物・道路・地下で着弾させ、ブロックが壊れないことを確認します。

### 既知の問題

- JavaScript構文、参照、パック内容、発射・着弾・対人戦保護・キル加算・地形非破壊の静的検査は完了しています。
- 実際の弾道、マルチプレイヤーでの命中同期、3視点の発射姿勢はMinecraft再起動後の実機確認が必要です。

### 更新BAT修正

- 初回のv1.10.0更新では、開発用BP/RP自体は更新されても、ワールド「バトロワ」の参照JSONがv1.9.11のまま残る問題がありました。
- `Deploy-BattleRoyaleDev.ps1`へワールドのBP/RP参照と履歴を同期する処理を追加しました。
- 修正版を実行し、開発用BP/RP、ワールド参照、ワールド履歴がすべてv1.10.0であることを確認しました。
- ソースと配置先の全ファイルSHA-256比較で、BP/RPとも完全一致を確認しました。

## v1.10.1 — 全特殊武器の実戦強化

### 実装した内容

- 全13種の固有ダメージ・状態異常・回復・吹き飛ばし・連鎖性能を強化
- 近接10種の数秒単位クールダウンを0.6〜1秒へ短縮し、通常の攻撃間隔ならほぼ毎攻撃で固有効果が出る方式へ変更
- 3D近接3種のチャージ攻撃は通常間隔を無視して必ず発動する必殺技へ変更
- 飛び道具3種へ最大42〜48ブロックの扇形照準補正を追加
- 飛び道具ごとに1.35〜1.8ブロックの近接信管を追加し、弾が敵の近くを通過した場合も着弾扱いに変更
- 高速化した弾の軌跡が点線にならないよう、前tick位置との間へ粒子を補間
- 蒼雷連弩を0.4秒間隔の超高速連射武器、炎星砲を直撃18・範囲12の重火器、霜晶杖を1秒間隔の広範囲制圧武器へ変更
- 照準補正成功時はActionBarへ`[照準補正]`を表示し、Content Logへ補正対象を記録
- 売店NPCは自動照準・近接信管の対象から除外

### 変更したファイル

- `BattleRoyale_BP/scripts/combat/SpecialWeaponManager.js`
- `BattleRoyale_BP/scripts/combat/ProjectileWeaponManager.js`
- `BattleRoyale_BP/items/storm_repeater.json`
- `BattleRoyale_BP/items/ember_cannon.json`
- `BattleRoyale_BP/items/frost_wand.json`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. Minecraftを完全終了して`アドオン更新.bat`を実行します。
2. Content Logで`main.js loaded / version 1.10.1`を確認します。
3. テストモードをONにし、管理者フォームから全13種を取得します。
4. 近接武器を通常間隔で連続命中させ、ほぼ毎攻撃で粒子・音・ActionBar・固有効果が出ることを確認します。
5. 敵から照準を少しずらして飛び道具を使用し、ActionBarの`[照準補正]`と着弾を確認します。
6. 炎星砲を複数Mobの近くへ撃ち、範囲攻撃後も街のブロックが壊れないことを確認します。

### 既知の問題

- 数値・照準角・信管半径・全参照は静的検査済みです。実際のマルチプレイヤー戦で強すぎる場合は、武器ごとの威力か効果間隔を個別調整できます。

## v1.10.2 — 範囲飛び道具とモブ試験闘技場

### 実装した内容

- 飛び道具3種の着弾を、中心点から半径5〜6.5ブロックへ広がる明確な範囲攻撃として整理
- 蒼雷連弩は最大12体、炎星砲は最大16体、霜晶杖は最大12体を距離順に巻き込むよう変更
- 実際のダメージ半径まで4重の粒子リングを描画し、ActionBarへ半径と命中数を表示
- 炎星砲の範囲内に地形非破壊の爆風ノックバックを追加
- ロビーとは別座標へ29×29ブロックのモブ試験闘技場を自動生成
- 管理メニューと場内の紫端末から、近接Mob、遠距離Mob、混成ウェーブ、100体力の耐久Mobを召喚可能
- 全訓練Mobへ名前と現在/最大体力を表示し、全回復、自分の回復、Mobとドロップの全削除を実装
- 闘技場を専用Ticking Areaで常時読込し、試合開始・リセット・地形リセット時に訓練Mobを自動整理
- 召喚、撃破、回復、削除、移動をContent Logへ記録

### 変更したファイル

- `BattleRoyale_BP/scripts/test/MobBattleArenaManager.js`
- `BattleRoyale_BP/scripts/combat/ProjectileWeaponManager.js`
- `BattleRoyale_BP/scripts/admin/AdminControlManager.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/scripts/config.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. Minecraftを完全終了して`アドオン更新.bat`を実行します。
2. Content Logで`main.js loaded / version 1.10.2`と`mob test arena generated`を確認します。
3. 管理メニューから`モブ試験闘技場`を開き、`闘技場へ移動`を押します。
4. 紫端末で`混成ウェーブ 8体`を召喚し、各Mobの頭上に体力が表示されることを確認します。
5. 3種の飛び道具をMob群の中央または足元へ撃ち、着弾時の光の輪、ActionBarの半径と命中数、複数Mobの体力低下を確認します。
6. `全訓練Mobを全回復`と`訓練Mobとドロップを全削除`を確認します。
7. 炎星砲を床や壁へ着弾させ、範囲ノックバック後も闘技場のブロックが壊れないことを確認します。

### 既知の問題

- JavaScript構文、Stable API型、Entity/Block ID、範囲半径、召喚・回復・削除経路は自動検査します。
- 実際の粒子密度、Mob AIの混雑、マルチプレイヤー時の体感火力はMinecraft再起動後の実機確認が必要です。

## v1.10.3 — 範囲実ダメージの実機ログ修正

### 実装した内容

- 実機Content Logから、Script APIの`EntityDamageCause.projectile`が`UnsupportedFunctionalityError`で拒否されていたことを特定
- プレイヤーへの撃破帰属を維持したまま、実機で有効な`EntityDamageCause.entityAttack`へ変更
- 直撃対象のダメージ処理が失敗しても、周囲の範囲対象を続けて処理するよう分離
- `applyDamage()`が実際に`true`を返したMobだけをActionBarの命中数へ加算
- 訓練Mob死亡後の無効Entityへ`hasTag()`を呼んでいたログエラーを、生成時ID追跡方式へ変更
- 蒼雷連弩の方向変数を要求する雷粒子を、安全な煙＋色付き炎の軌跡へ変更

### 変更したファイル

- `BattleRoyale_BP/scripts/combat/ProjectileWeaponManager.js`
- `BattleRoyale_BP/scripts/test/MobBattleArenaManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. Minecraftを完全終了して`アドオン更新.bat`を実行します。
2. 起動後、Content Logで`main.js loaded / version 1.10.3`を確認します。
3. 試験闘技場で混成ウェーブを召喚し、Mob群の中央へ各飛び道具を撃ちます。
4. 複数Mobの頭上体力が同時に減り、ActionBarの命中数が実際に減ったMob数と一致することを確認します。
5. Content Logへ`projectile weapon area impact ... affected=2以上`が残り、`Cause 'projectile' is not valid`が出ないことを確認します。

### 既知の問題

- v1.10.2では範囲リングだけ表示され、実ダメージが例外で止まっていました。v1.10.3で修正しています。
- 静的テストでは実行環境固有のDamageCause拒否を再現できないため、今後は実機Content Logの`affected`値も確認対象にします。

## v1.10.4 — 試験闘技場の回復セット補給

### 実装した内容

- 試験闘技場へ移動した時、金のリンゴ16個、エンチャントされた金のリンゴ2個、焼き牛肉32個、ミルク1個を自動補給
- すでに持っている個数を数え、基準数に足りない分だけ追加するため、入退場を繰り返しても不要な重複を防止
- 闘技場の管理メニューへ`回復アイテム補給`を追加し、戦闘中でも手動再補給可能
- 補給した合計数とプレイヤー名をContent Logへ記録

### 変更したファイル

- `BattleRoyale_BP/scripts/test/MobBattleArenaManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. Minecraftを完全終了して`アドオン更新.bat`を実行します。
2. 起動後、Content Logで`main.js loaded / version 1.10.4`を確認します。
3. 管理メニューから`モブ試験闘技場`→`闘技場へ移動`を選び、回復セットが自動支給されることを確認します。
4. 金のリンゴを1個消費して`回復アイテム補給`を押し、1個だけ戻ることを確認します。
5. 所持数が基準数以上の状態でもう一度補給し、個数が増えず`必要数を所持済み`と表示されることを確認します。

### 既知の問題

- インベントリに空きがない場合は入る分だけ補給され、残りは次回補給へ持ち越します。
- アイテム支給経路とIDは自動検査しますが、実際のインベントリ挙動はMinecraft再起動後の実機確認が必要です。

## v1.10.5 — 特殊武器の決戦兵器化と広域実ダメージ

### 実装した内容

- 最新Content Logで`affected=1`になっていた霜晶杖と、着弾ログ自体が欠落する弾を確認
- 飛び道具3種を、直撃だけでなく着弾地点を中心に周囲の全対象へ実ダメージを与える広域攻撃へ強化
- 蒼雷連弩を直撃14・半径9へ10ダメージ・最大24体・0.3秒間隔へ変更
- 炎星砲を直撃32・半径12へ24ダメージ・最大32体・2秒間隔へ変更
- 霜晶杖を直撃20・半径10へ14ダメージ・最大24体・0.8秒間隔へ変更
- Bedrock側で着弾イベントより先に弾Entityが無効化された場合も、最後の有効座標で必ず範囲爆発する補完処理を追加
- 近接特殊武器10種の追加ダメージ、状態異常、連鎖数、吸血量、吹き飛ばしを大幅強化
- 近接命中演出を3重の拡大リングに変更し、固有効果の発動を見分けやすく改善
- 管理画面、NPC売店、Lore、READMEの威力・半径表記を実装値へ同期

### 変更したファイル

- `BattleRoyale_BP/scripts/combat/ProjectileWeaponManager.js`
- `BattleRoyale_BP/scripts/combat/SpecialWeaponManager.js`
- `BattleRoyale_BP/scripts/admin/AdminControlManager.js`
- `BattleRoyale_BP/scripts/shop/ShopManager.js`
- `BattleRoyale_BP/items/storm_repeater.json`
- `BattleRoyale_BP/items/ember_cannon.json`
- `BattleRoyale_BP/items/frost_wand.json`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. Minecraftを完全終了してv1.10.5を反映し、Content Logで`main.js loaded / version 1.10.5`を確認します。
2. 試験闘技場で`混成ウェーブ 8体`を召喚し、Mob群の中央または足元へ各飛び道具を撃ちます。
3. 1発で複数Mobの頭上体力が同時に減り、ActionBarへ`範囲実ダメージ・半径・命中数`が表示されることを確認します。
4. Content Logの`projectile weapon area impact`で`affected=2以上`と、武器ごとの`splashDamage`・`radius`を確認します。
5. 近接特殊武器を通常攻撃とチャージ攻撃で試し、追加ダメージと3重リング演出を確認します。

### 既知の問題

- Mob同士が半径より離れていれば命中数は1になります。闘技場では混成ウェーブの中央へ撃つと範囲攻撃を確認しやすくなります。
- 静的テストは範囲処理、数値、弾消失時の補完経路を検査します。Minecraft実機での同時体力減少と最新Content Logは再起動後に確認が必要です。

## v1.10.6 — Mob・プレイヤー命中数の個別集計

### 実装した内容

- 飛び道具の範囲攻撃について、合計命中数だけでなくMobとプレイヤーを別々に集計
- ActionBarへ`合計 / Mob / 対人`を色分けして表示
- テストモードでは同じActionBarへ試験闘技場の残存訓練Mob数を表示
- Content Logへ`affectedMobs`、`affectedPlayers`、`remainingTrainingMobs`を追加
- 保護NPC、無敵対象、PvP禁止中のプレイヤーなど、実ダメージを受理しなかった対象は従来どおり命中数へ含めない

### 変更したファイル

- `BattleRoyale_BP/scripts/combat/ProjectileWeaponManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.10.6で試験闘技場へ移動し、混成ウェーブを召喚します。
2. Mob群へ飛び道具を撃ち、ActionBarの`Mob`が2以上、`闘技場残り`が現在数として表示されることを確認します。
3. 対人戦禁止時間後に別プレイヤーを巻き込み、`対人`だけが加算されることを確認します。
4. Content Logで`affected`が`affectedMobs + affectedPlayers`と一致することを確認します。

### 既知の問題

- 闘技場残数は着弾処理時点のEntity数です。致死ダメージと死亡削除が同tickの場合、一瞬だけ撃破前の数を表示する可能性があります。
- 実際のマルチプレイヤー命中数は複数端末での実機確認が必要です。

## v1.10.7 — 試験闘技場のMobキル集計

### 実装した内容

- 試験闘技場で倒したMobをプレイヤー別に集計し、場内ActionBarへ`生存Mob / 自分のキル / 全体撃破`を常時表示
- 直接攻撃だけでなく、独自飛び道具の範囲攻撃も発射したプレイヤーのキルとして記録
- 炎上や継続ダメージで少し遅れて死亡した場合は、最後に攻撃したプレイヤーへキルを加算
- 無効化済みEntityや体力0のMobを生存数から除外し、死亡処理のタイミング差による数え間違いを抑制
- 闘技場内ではロビー案内のActionBarを停止し、キル表示が上書きされないように調整
- 召喚、撃破、撃破者、個人キル、全体撃破、生存数の変化をContent Logへ記録

### 変更したファイル

- `BattleRoyale_BP/scripts/test/MobBattleArenaManager.js`
- `BattleRoyale_BP/scripts/combat/ProjectileWeaponManager.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. v1.10.7で管理メニューから`モブ試験闘技場`へ移動し、混成ウェーブを召喚します。
2. 場内ActionBarに`生存Mob / 自分のキル / 全体撃破`が表示されることを確認します。
3. 近接武器で1体を倒し、自分のキルと全体撃破が1増え、生存Mobが1減ることを確認します。
4. 飛び道具の範囲攻撃で複数体を倒し、倒した数だけ各カウントが変化することを確認します。
5. 別プレイヤーでも同様に倒し、各自の`自分のキル`は個別、`全体撃破`は共通になることを確認します。
6. Content Logで`mob test target defeated`の`killer`、`playerKills`、`totalDefeated`を確認します。

### 既知の問題

- 最後の攻撃者方式のため、複数人で同じMobを攻撃した場合は死亡直前に最後の有効攻撃を与えたプレイヤーへ加算されます。
- 構文・型・静的挙動テストは通していますが、Minecraft実機でのマルチプレイヤー同時撃破と最新Content Logは再起動後に確認が必要です。

## v1.10.8 — 総点検修正

### 実装した内容

- 無効化済みの死亡Entityに`hasTag()`を呼び出さず、保存済みID・種類・座標から地下Mob報酬を処理
- TEST_MODEを通常OFFにし、管理画面での切替をワールドDynamic Propertyへ保存
- 勝者判定を次tickに一度だけ行い、同tickの相打ち・複数死亡をまとめて反映
- 参加者による死後の炎・飛び道具・相打ちでもキルを加算し、管理者など参加者外はキル表示から除外
- 初期化中・リセット中に入室したプレイヤーを安全なロビーへ最終配置
- 試験闘技場の遅延キル履歴を10秒で失効させ、消滅済み発射体の参照エラーを防止
- 試合後に体力・所持品・装備・状態異常に加え、満腹度・飽和度・経験値も初期化
- 試験闘技場をTNT等のブロック破壊保護に追加
- 通常のContent Logをwarningからinfoへ変更
- 自動生成するrollbackパックを最新3件に制限

### 変更したファイル

- `BattleRoyale_BP/scripts/config.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/player/PlayerManager.js`
- `BattleRoyale_BP/scripts/underground/UndergroundManager.js`
- `BattleRoyale_BP/scripts/test/MobBattleArenaManager.js`
- `BattleRoyale_BP/scripts/protection/ExplosionProtectionManager.js`
- `BattleRoyale_BP/scripts/utils.js`
- `tools/Build-BattleRoyalePackages.ps1`
- `tests/validate.mjs`
- BP/RPマニフェスト、ロビー本、README

### テスト方法

1. 2人以上でTEST_MODEをOFFにし、勝者表示と自動リセットを確認します。
2. 相打ち、炎上死、飛び道具の遅延死を発生させ、勝者とキル数を確認します。
3. 地下Mobを倒し、死亡地点へエメラルドが落ち、Content Logに`InvalidEntityError`が出ないことを確認します。
4. リセット中に別プレイヤーを入室させ、ロビーで通常の待機状態になることを確認します。
5. リセット後に満腹度・経験値が初期化されることを確認します。

### 既知の問題

- 静的・型・パッケージ検査と配置一致検査は自動化できますが、同tickの多人死亡、途中入室、地下Mob報酬はMinecraft実機での最終確認が必要です。

## v1.10.9 — 試験闘技場のネザライト装備

### 実装した内容

- モブ試験闘技場へ移動した管理者へ、ネザライトのヘルメット・チェストプレート・レギンス・ブーツを自動装備
- 紫の試験端末へ`ネザライト装備`ボタンを追加し、場内で手動再装備可能
- 既に着ている別の防具は消去せずインベントリへ戻し、満杯または取得不能の場合はプレイヤーの足元へドロップ
- 既に同じネザライト部位を着ている場合は再生成せず、装備複製を防止
- 装備数、返却数、ドロップ数、失敗数をContent Logへ記録

### 変更したファイル

- `BattleRoyale_BP/scripts/test/MobBattleArenaManager.js`
- `BattleRoyale_BP/scripts/main.js`
- `BattleRoyale_BP/scripts/game/GameManager.js`
- `BattleRoyale_BP/scripts/lobby/LobbyManager.js`
- `BattleRoyale_BP/manifest.json`
- `BattleRoyale_RP/manifest.json`
- `tests/validate.mjs`
- `README.md`

### テスト方法

1. 管理タグ`br_admin`を付け、管理画面から`モブ試験闘技場`を開きます。
2. `闘技場へ移動`を押し、ネザライト防具4部位が自動装備されることを確認します。
3. 別の防具を1部位装備して紫端末の`ネザライト装備`を押し、元の防具がインベントリへ戻ることを確認します。
4. インベントリを満杯にして同じ操作を行い、元の防具が足元へ落ちることを確認します。
5. Content Logの`mob test netherite armor`で`equipped / returned / dropped / failed`を確認します。

### 既知の問題

- 自動テストではStable APIの型、アイテムID、メニュー選択、退避経路を検査します。実際の装備表示と満杯時の足元ドロップはMinecraft再起動後の実機確認が必要です。

## v1.11.0 — 地下の封鎖倉庫

### 実装した内容

- 地下外周路線の4候補から1か所を生成し、同じセッションの連戦では前回の場所を避ける。
- 試合開始60秒後に方角と入口座標を告知する。生存参加者が黄黒の入口へ近づくと扉が開き、警備Mobが出現する。
- 警備Mob3体の撃破で共有の報酬樽を1個設置する。報酬は3D近接特殊武器1本、ダイヤのチェストプレート、金のリンゴ2個、エメラルド8個。
- 試合終了・リセットで警備Mobを除去する。未ロード中だった警備Mobの再ロードと、地形リセット・再生成での倉庫の除去にも対応する。
- 生成、解禁予定、開門、撃破数、報酬箱の設置をContent Logへ記録する。

### 変更したファイル

- `BattleRoyale_BP/scripts/underground/VaultLayout.js` と `UndergroundVaultManager.js`
- `MapGenerator.js`、`GameManager.js`、`LobbyManager.js`、`main.js`、`config.js`
- BP/RPマニフェスト、`tests/vault.mjs`、`tests/validate.mjs`、`package.json`、`README.md`

### テスト方法

1. 敵が出現する難易度に設定する。ソロの場合は管理メニューでTEST_MODEをオンにする。
2. 街を生成して開始する。60秒後のチャット表示に従い、中央広場の地下入口から外周路線の黄黒の入口へ向かう。
3. 扉が開き、警備Mob3体が現れることを確認する。1体残した時点では報酬樽が出ず、全滅後に奥の黄色い床へ1個出ることを確認する。
4. 管理メニューで試合を終了し、街を再生成する。前回の場所が埋まり、別の方角に倉庫が生成されることを確認する。

### 既知の問題

- 警備Mobを使うため、難易度がピースフルの場合は攻略できない。
- 自動検証では4方角の床・頭上の空間と、開門、失敗時の再試行、報酬、連戦時の警備Mobの片付けを確認する。視認性と実機のMob挙動はゲーム内で確認する。

## v1.11.1 — 地下倉庫の案内と演出

### 実装した内容

- 対象の地上入口を金色の屋根と発光する柱に変更。階段の下から倉庫まで、発光ブロック入りの金のラインを敷設する。
- HUDに解禁タイマー、地上入口までの距離と向く方向、警備兵の残数、報酬の案内を表示する。
- 入口とゲートの看板は状態に応じて変化する。解禁はタイトルと金色の光、開門は青い光、制圧時は音と金色の光で知らせる。
- 報酬が空になったら案内と地上の光を止め、看板を「回収済み」にする。状態と看板更新をContent Logへ記録する。

### 変更したファイル

- `VaultLayout.js`、`VaultGuide.js`、`UndergroundVaultManager.js`、`HudManager.js`
- `main.js`、`GameManager.js`、`LobbyManager.js`、BP/RPマニフェスト、`README.md`
- `tests/vault.mjs`、`tests/validate.mjs`

### テスト方法

- `npm test` で4方角の経路と看板の支持・向き、HUDの方角と警備残数、報酬解放と回収後の表示、連戦時のリセット、Stable APIとの型整合を検証する。
- 実機では街を新しく生成し、ソロTEST_MODEで解禁後の案内だけを見て金色の階段から倉庫まで徒歩で向かう。制圧後に樽の中身を取り、表示が「回収済み」に変わることを確認する。

### 既知の問題

- 光の見え方、HUDの改行、徒歩での視認性はMinecraft実機での確認が必要。

## v1.11.2 — 通常試合の画面とロビーの開始案内

### 実装した内容

- ロビーで参加・観戦、登録人数、開始に必要な人数、次の操作を案内。中央の開始台に、条件に連動する看板と琥珀色／緑色の照明を追加。
- 対戦HUDに生存人数、対人撃破、対人戦の残り保護時間、安全圏の段階、縮小タイマーを表示。安全圏外では距離と戻る方向を優先する。観戦者には観戦と表示する。
- 試合終了時に優勝者、自分の撃破数、試合時間を表示し、帰還カウントを出す。管理者が即時リセットした場合は古い帰還タイマーを無効にする。

### 変更したファイル

- `hud/HudManager.js`、`hud/MatchDisplay.js`、`game/GameManager.js`、`lobby/LobbyManager.js`
- `utils.js`、`zone/ZoneManager.js`、`underground/VaultGuide.js`、`main.js`、BP/RPマニフェスト
- `tests/hud.mjs`、`tests/vault.mjs`、`tests/validate.mjs`、`package.json`、`README.md`

### テスト方法

- `npm test` で生成前・人数不足・開始可能の表示、方角、観戦、結果、古い帰還タイマーの無効化を確認する。
- 実機ではロビーで参加を切り替え、通常ルールとテストモードの人数条件を確認する。試合中に安全圏を出て左右へ向きを変え、帰還方向の表示を確認する。

### 既知の問題

- 画面サイズとGUIスケールによる折り返し、照明の見え方、実際の複数人試合での結果画面は実機確認が必要。

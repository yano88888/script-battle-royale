# スクリプト・バトルロイヤル｜プレイガイド

[ダウンロードと導入手順に戻る](../README.md)

## 遊び方の詳細

- **ロビー**：各自が「参加・観戦切替」で役割を選びます。ホストは「街を生成」を押し、生成完了後に「試合開始」を押します。初回の街生成には数分かかる場合があります。
- **街の探索**：建物の樽から武器・防具・エメラルドを探せます。中央広場には回復、武器・弾薬、防具、特殊武器の4つの売店があり、エメラルドで購入できます。
- **地下道**：緑のガラス屋根と光る柱が入口の目印です。地下には敵や物資があり、試合が進むと封鎖倉庫も解禁されます。
- **安全圏と補給**：画面下に縮小までの時間と残り人数が出ます。赤い粒子が安全圏の境界で、圏外ではダメージを受けます。補給物資は通知に出る座標と紫の煙が目印です。
- **特殊武器**：効果はアイテムの説明で確認できます。チャージ対応の近接武器は、持ったまましゃがんでゲージが満ちると、5秒以内の次の一撃が強化されます。特殊飛び道具3種は矢などの弾薬が不要です。
- **試合終了**：最後の1人が勝利です。試合後はロビーに戻り、次の試合を始められます。

## ホスト向けの操作

ロビー右奥の書見台で説明本が読めます。ロビー奥の紫の「管理メニュー」ボタン、または管理用のヤギの角から、試合や街の管理、試合時間・安全圏・補給の設定ができます。通常プレイはボタン操作で進められます。

## 管理コマンド一覧

ゲーム内のチャットに入力します。プレイヤーが使うにはアドオンの管理タグ `br_admin` と、Minecraft側でコマンドを実行できる権限が必要です。招待制の専用ワールドにホストが先に入ると、アドオンの管理タグが自動で付きます。

| コマンド | 内容 |
| --- | --- |
| `/scriptevent br:admin help` | コマンド一覧を表示 |
| `/scriptevent br:admin state` | 試合や街の状態を表示 |
| `/scriptevent br:admin alive` | 生存者を表示 |
| `/scriptevent br:admin terrain-status` | 元地形の保存・復元状態を表示 |
| `/scriptevent br:admin generate` | 街を生成 |
| `/scriptevent br:admin start` | 試合開始を要求 |
| `/scriptevent br:admin stop` | 試合を終了 |
| `/scriptevent br:admin reset` | 試合をリセット |
| `/scriptevent br:admin clear` | 生成した街を削除 |
| `/scriptevent br:admin terrain-reset` | 保存した元地形へ復元。保存がなければ平坦な草地へリセット |
| `/scriptevent br:admin loot` | 街の物資を再配置 |
| `/scriptevent br:admin zone-start` | 安全圏を開始 |
| `/scriptevent br:admin zone-shrink` | 安全圏を1段階縮小 |
| `/scriptevent br:admin drop` | 補給物資を配置 |
| `/scriptevent br:admin weapon all` | 実行者に特殊武器を付与（試し撃ち用） |
| `/scriptevent br:admin test` | テストモードの有効・無効を切り替え |
| `/scriptevent br:admin revive PlayerName` | 指定したプレイヤーを復活。テストモード有効かつ試合中のみ |

`weapon` の個別指定：`ember`、`gale`、`frost`、`venom`、`vampire`、`thunder`、`gravity`、`void`、`solar`、`storm`。

`clear` と `terrain-reset` は地形を書き換えます。建築済みのワールドでは使わず、このアドオン専用のワールドで実行してください。

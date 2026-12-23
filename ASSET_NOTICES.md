# 素材・依存ライブラリの出典

## 同梱画像
- `pack_icon.png` と `br_void_katana.png`、`br_solar_greatblade.png`、`br_storm_chain_spear.png`：本作のためにCodexでAI生成した画像。パックアイコンは日輪大剣の初期画像、3点の武器アイコンはそれぞれの調整版です。制作記録と元の画像を確認し、128×128への縮小で透明度が一致し、合成後の色差が各チャンネルで最大2/255以内であることを確認しました。
- その他の9画像：3種のアイテムPNGと6種の発光TGA。 `tools/generate_projectile_weapon_assets.mjs` と `tools/generate_weapon_3d_textures.mjs` から同梱画像をバイト一致で再現しました。
- AI生成物の扱いについては [OpenAI利用規約](https://openai.com/policies/terms-of-use/) を参照。生成元の確認は、第三者の権利不存在や独占的な権利を保証するものではありません。

## 3Dモデル・Minecraftのデータ
- 武器モデル6点の形状は本作向けに作成。手持ち表示の補助骨格は [Microsoft Learn: Using Attachables](https://learn.microsoft.com/en-us/minecraft/creator/documents/attachables#attaching-by-copying-bones) の方式を使っています。腕・手の接続名、親子関係、基準座標など、資料のJSON例と一致する記述については、[公式資料のコード用MIT許諾文](https://github.com/MicrosoftDocs/minecraft-creator/blob/67bfd04e123e2b55213520e7e255ebde67053067/LICENSE-CODE) を [MICROSOFT-DOCS-LICENSE.txt](MICROSOFT-DOCS-LICENSE.txt) に同梱しています。この表示は確認できた資料の例に対するもので、補助骨格7本すべてが同一の資料から来たことや、Minecraft本体・バニラ素材がMITであることを示すものではありません。プレイヤー本体のメッシュは含めていません。
- 既存ブロックや効果音はゲーム内の識別子で利用しています。検査した配布候補はBP/RPの66ファイルで、Minecraft本体、既存ワールド、バニラパック一式、開発用の依存パッケージは同梱しません。
- Mojangの [Bedrock公式サンプル](https://github.com/Mojang/bedrock-samples/blob/main/LICENSE.md) と [Microsoftのサンプル](https://github.com/microsoft/minecraft-samples/blob/main/LICENSE) は同一条件ではありません。将来サンプル本体を取り込む場合は、対象ファイルの出典と条件を記録してください。

## 開発・テスト専用の依存
- `@minecraft/server` 2.10.0、`@minecraft/server-ui` 2.2.0、`@minecraft/vanilla-data` 1.26.52：導入済みパッケージのメタデータは MIT。
- `typescript` 7.0.2：導入済みパッケージのメタデータは Apache-2.0。
- `node_modules/` はGitと配布用 `.mcaddon` の対象外。依存元のライセンスが本作に付与されるわけではありません。

## この作品の利用条件
本作の自作コードはMIT（ルートの LICENSE）です。画像・3D素材・公式データや第三者素材にはMITを一括適用しません。本作はMojangまたはMicrosoftの公式作品ではなく、両社の承認・提携を受けたものではありません。[Minecraft利用ガイドライン](https://www.minecraft.net/ja-jp/usage-guidelines)

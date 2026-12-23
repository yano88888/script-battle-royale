import { BlockComponentTypes, BlockPermutation, BlockVolume, ItemStack, world } from "@minecraft/server";
import { contentError, contentLog, sleepTicks } from "../utils.js";

export class LobbyManager {
  constructor(config) {
    this.config = config;
    this.tickingAreaName = "br_lobby";
    this.usingCommandTickingArea = false;
    this.reportedPlacementErrors = new Set();
    this.startReadiness = undefined;
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  async build(testMode = this.config.TEST_MODE) {
    await this.ensureLoaded();
    this.startReadiness = undefined;
    const { platformCenter } = this.config.LOBBY;
    const dimension = this.dimension;

    // 旧ロビーのボタンや壁を残さず、25×21の近未来的な待機ラウンジを毎回再構築する。
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 13, y: platformCenter.y - 1, z: platformCenter.z - 11 },
        { x: platformCenter.x + 13, y: platformCenter.y + 9, z: platformCenter.z + 11 },
      ),
      "minecraft:air",
    );
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 12, y: platformCenter.y - 1, z: platformCenter.z - 10 },
        { x: platformCenter.x + 12, y: platformCenter.y, z: platformCenter.z + 10 },
      ),
      "minecraft:smooth_quartz",
    );
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 11, y: platformCenter.y, z: platformCenter.z - 9 },
        { x: platformCenter.x + 11, y: platformCenter.y, z: platformCenter.z + 9 },
      ),
      "minecraft:white_concrete",
    );

    // 各操作卓へ続く色付きの床ライン。ボタンを増やさず役割を一目で判別できる。
    for (const [x, block] of [
      [this.config.LOBBY.generateButton.x, "minecraft:light_blue_concrete"],
      [this.config.LOBBY.startButton.x, "minecraft:lime_concrete"],
      [this.config.LOBBY.adminButton.x, "minecraft:purple_concrete"],
    ]) {
      dimension.fillBlocks(
        new BlockVolume(
          { x: x - 1, y: platformCenter.y, z: platformCenter.z - 6 },
          { x: x + 1, y: platformCenter.y, z: platformCenter.z + 7 },
        ),
        block,
      );
    }
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 2, y: platformCenter.y, z: platformCenter.z + 5 },
        { x: platformCenter.x + 2, y: platformCenter.y, z: platformCenter.z + 8 },
      ),
      "minecraft:sea_lantern",
    );
    // 出入口側には参加/観戦を切り替える小型コンソールを1つだけ置く。
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 2, y: platformCenter.y, z: platformCenter.z + 5 },
        { x: platformCenter.x + 2, y: platformCenter.y, z: platformCenter.z + 8 },
      ),
      "minecraft:cyan_concrete",
    );

    // ガラス壁、暗色フレーム、天窓で閉鎖感を抑えつつ落下を完全に防ぐ。
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 12, y: platformCenter.y + 1, z: platformCenter.z - 10 },
        { x: platformCenter.x - 12, y: platformCenter.y + 6, z: platformCenter.z + 10 },
      ),
      "minecraft:light_blue_stained_glass",
    );
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x + 12, y: platformCenter.y + 1, z: platformCenter.z - 10 },
        { x: platformCenter.x + 12, y: platformCenter.y + 6, z: platformCenter.z + 10 },
      ),
      "minecraft:light_blue_stained_glass",
    );
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 11, y: platformCenter.y + 1, z: platformCenter.z + 10 },
        { x: platformCenter.x + 11, y: platformCenter.y + 6, z: platformCenter.z + 10 },
      ),
      "minecraft:light_blue_stained_glass",
    );
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 11, y: platformCenter.y + 1, z: platformCenter.z - 10 },
        { x: platformCenter.x + 11, y: platformCenter.y + 6, z: platformCenter.z - 10 },
      ),
      "minecraft:black_stained_glass",
    );
    dimension.fillBlocks(
      new BlockVolume(
        { x: platformCenter.x - 12, y: platformCenter.y + 7, z: platformCenter.z - 10 },
        { x: platformCenter.x + 12, y: platformCenter.y + 7, z: platformCenter.z + 10 },
      ),
      "minecraft:light_blue_stained_glass",
    );
    for (const beamX of [-12, -6, 0, 6, 12]) {
      dimension.fillBlocks(
        new BlockVolume(
          { x: platformCenter.x + beamX, y: platformCenter.y + 7, z: platformCenter.z - 10 },
          { x: platformCenter.x + beamX, y: platformCenter.y + 7, z: platformCenter.z + 10 },
        ),
        "minecraft:smooth_quartz",
      );
      dimension.setBlockType(
        { x: platformCenter.x + beamX, y: platformCenter.y + 6, z: platformCenter.z },
        "minecraft:sea_lantern",
      );
    }
    for (const [x, z] of [[-12, -10], [12, -10], [-12, 10], [12, 10]]) {
      dimension.fillBlocks(
        new BlockVolume(
          { x: platformCenter.x + x, y: platformCenter.y + 1, z: platformCenter.z + z },
          { x: platformCenter.x + x, y: platformCenter.y + 7, z: platformCenter.z + z },
        ),
        "minecraft:polished_blackstone",
      );
    }

    // 両側の待機ベンチと植栽。中央の操作動線は空ける。
    for (const side of [-1, 1]) {
      const benchX = platformCenter.x + side * 9;
      dimension.fillBlocks(
        new BlockVolume(
          { x: benchX - 1, y: platformCenter.y + 1, z: platformCenter.z + 2 },
          { x: benchX + 1, y: platformCenter.y + 1, z: platformCenter.z + 6 },
        ),
        "minecraft:spruce_planks",
      );
      dimension.fillBlocks(
        new BlockVolume(
          { x: benchX - 1, y: platformCenter.y + 2, z: platformCenter.z + 6 },
          { x: benchX + 1, y: platformCenter.y + 2, z: platformCenter.z + 6 },
        ),
        "minecraft:spruce_planks",
      );
      dimension.fillBlocks(
        new BlockVolume(
          { x: benchX - 1, y: platformCenter.y + 1, z: platformCenter.z - 1 },
          { x: benchX + 1, y: platformCenter.y + 2, z: platformCenter.z },
        ),
        "minecraft:oak_leaves",
      );
    }

    this.repairTerminals(testMode);
    await sleepTicks(2);
    for (const terminal of [
      this._generateTerminal(),
      this._startTerminal(),
      this._adminTerminal(testMode),
      this._participationTerminal(),
    ]) {
      let buttonCount = this.getPlacedButtonCount(terminal.top);
      if (buttonCount === 0) {
        contentLog(`${terminal.name} buttons did not remain; trying stone-button fallback`);
        const fallback = this._buttonControls(terminal.top)[0];
        this._placeButton(fallback.location, fallback.facingDirection, "minecraft:stone_button");
        await sleepTicks(2);
        buttonCount = this.getPlacedButtonCount(terminal.top);
      }
      contentLog(`${terminal.name} terminal verified / buttons=${buttonCount}/1`);
      if (buttonCount === 0) {
        world.sendMessage(`§c[BR] ${terminal.name}ボタンを設置できませんでした。色付き台座本体を押してください。`);
      }
    }
  }

  repairTerminals(testMode = this.config.TEST_MODE) {
    this.repairGenerateTerminal();
    this.repairStartTerminal();
    this.repairAdminTerminal(testMode);
    this.repairParticipationTerminal();
    this._placeAdminGuide();
  }

  repairStartTerminal() {
    this._repairTerminal(this._startTerminal());
  }

  updateStartReadiness(readiness) {
    if (this.startReadiness?.sign === readiness.sign && this.startReadiness?.ready === readiness.ready) return;
    const terminal = this._startTerminal(readiness);
    this._placeTerminalLamps(terminal);
    this._placeTerminalSign(terminal);
    this.startReadiness = readiness;
    contentLog(`lobby start display updated / ready=${readiness.ready} / text=${readiness.sign}`);
  }

  repairGenerateTerminal() {
    this._repairTerminal(this._generateTerminal());
  }

  repairAdminTerminal(testMode = this.config.TEST_MODE) {
    this._repairTerminal(this._adminTerminal(testMode));
  }

  repairParticipationTerminal() {
    this._repairTerminal(this._participationTerminal());
  }

  _repairTerminal(terminal) {
    const { top, coreBlock, baseBlock, buttonType } = terminal;
    const core = { x: top.x, y: top.y - 1, z: top.z };

    // 横長のコンソールと背面パネル。操作ボタンは正面の1個だけにする。
    this.dimension.fillBlocks(
      new BlockVolume(
        { x: core.x - 2, y: core.y - 1, z: core.z - 1 },
        { x: core.x + 2, y: core.y - 1, z: core.z + 1 },
      ),
      baseBlock,
    );
    this.dimension.fillBlocks(
      new BlockVolume(
        { x: core.x - 2, y: core.y, z: core.z - 2 },
        { x: core.x + 2, y: core.y + 3, z: core.z - 2 },
      ),
      "minecraft:polished_blackstone",
    );
    this.dimension.fillBlocks(
      new BlockVolume(
        { x: core.x - 1, y: core.y + 1, z: core.z - 1 },
        { x: core.x + 1, y: core.y + 3, z: core.z - 1 },
      ),
      "minecraft:black_stained_glass",
    );
    this.dimension.setBlockType(core, coreBlock);
    this._placeTerminalLamps(terminal);

    for (const control of this._buttonControls(top)) {
      this._placeButton(control.location, control.facingDirection, buttonType);
    }
    this._placeTerminalSign(terminal);
  }

  _placeTerminalLamps(terminal) {
    const { x, y, z } = terminal.top;
    for (const side of [-2, 2]) {
      this.dimension.setBlockType({ x: x + side, y: y + 1, z: z - 1 }, terminal.lampBlock ?? "minecraft:sea_lantern");
    }
  }

  _placeTerminalSign(terminal) {
    const core = { x: terminal.top.x, y: terminal.top.y - 1, z: terminal.top.z };
    const location = {
      x: core.x,
      y: core.y + 2,
      z: core.z,
    };
    const key = `sign:${location.x},${location.y},${location.z}`;
    try {
      const block = this.dimension.getBlock(location);
      if (!block) throw new Error("Sign location is unavailable.");
      // プレイヤーは南側（+Z）から見るため、壁看板を南向きへ固定する。
      block.setPermutation(BlockPermutation.resolve("minecraft:wall_sign", { facing_direction: 3 }));
      const sign = block.getComponent(BlockComponentTypes.Sign);
      if (!sign) throw new Error("Sign component is unavailable.");
      sign.setText(terminal.signText);
      sign.setWaxed(true);
    } catch (error) {
      if (!this.reportedPlacementErrors.has(key)) {
        this.reportedPlacementErrors.add(key);
        contentError(`terminal sign placement failed at ${key}`, error);
      }
    }
  }

  _placeButton(location, facingDirection, buttonType = "minecraft:polished_blackstone_button") {
    const key = `${location.x},${location.y},${location.z}`;
    try {
      const target = this.dimension.getBlock(location);
      if (!target) throw new Error("Target block is unavailable.");
      // 公式buttonPushサンプルと同じ数値state + Block.setPermutationを使う。
      const button = BlockPermutation.resolve(buttonType).withState("facing_direction", facingDirection);
      target.setPermutation(button);
      return true;
    } catch (error) {
      if (!this.reportedPlacementErrors.has(key)) {
        this.reportedPlacementErrors.add(key);
        contentError(`button placement failed at ${key} (${buttonType}, facing=${facingDirection})`, error);
      }
      return false;
    }
  }

  getPlacedButtonCount(top = this.config.LOBBY.startButton) {
    let count = 0;
    for (const { location } of this._buttonControls(top)) {
      try {
        if (this.dimension.getBlock(location)?.typeId.endsWith("_button")) count += 1;
      } catch {
        // チャンク切替中は次の自己修復周期で再確認する。
      }
    }
    return count;
  }

  _buttonControls(top) {
    const core = { x: top.x, y: top.y - 1, z: top.z };
    return [
      { location: { x: core.x, y: core.y, z: core.z + 1 }, facingDirection: 3 },
    ];
  }

  _placeAdminGuide() {
    const { platformCenter } = this.config.LOBBY;
    const location = {
      x: platformCenter.x + 10,
      y: platformCenter.y + 1,
      z: platformCenter.z - 6,
    };
    try {
      const block = this.dimension.getBlock(location);
      if (!block) throw new Error("Guide lectern location is unavailable.");
      if (block.typeId !== "minecraft:lectern") {
        block.setPermutation(BlockPermutation.resolve("minecraft:lectern", {
          "minecraft:cardinal_direction": "south",
          powered_bit: false,
        }));
      }
      const container = block.getComponent(BlockComponentTypes.Inventory)?.container;
      if (!container) throw new Error("Lectern inventory component is unavailable.");
      // 既存の最新版は保持し、古い管理本だけ安全に差し替える。
      const existingGuide = container.getItem(0);
      const existingBook = existingGuide?.getComponent("minecraft:book");
      const guideTitle = "BR本 1.11.2";
      if (existingBook?.title === guideTitle) return;

      const guide = new ItemStack("minecraft:writable_book", 1);
      const book = guide.getComponent("minecraft:book");
      if (!book) throw new Error("Writable book component is unavailable.");
      book.setContents([
        "§lBR 管理者タグ§r\n\nbr_admin\n\n付与:\n/tag @s add br_admin\n\n解除:\n/tag @s remove br_admin",
        "§lロビー操作§r\n\n入口の水色: 参加/観戦切替\n青: 街を生成\n緑: 試合開始\n紫: 管理メニュー\n\n画面下に参加人数と開始条件が表示されます。",
        "§l参加と観戦§r\n\n初期状態は参加です。水色の参加登録を押すたび参加/観戦が切り替わります。\n\n不参加: 観戦モード\nbr_admin不参加: クリエイティブ",
        "§lテストモード§r\n\n有効: 1人開始可。最後の1人でも自動終了しません。\n\n無効: 通常ルールです。\n\n紫の管理画面から変更します。",
        "§l携帯管理§r\n\nbr_adminには管理用のヤギの角だけを配布します。使用すると街の中からでも管理画面を開けます。",
        "§l時間設定§r\n\n紫の管理画面→時間設定。\n\nカウント、対人戦禁止、安全エリア、補給、地下の敵、終了後待機を変更できます。設定はワールドへ保存されます。",
        "§l地下道と補給§r\n\n中央広場周辺の緑ガラス屋根から地下格子網へ。交差点を使って別ルートへ進めます。地下略奪者はエメラルドを落とし、補給物資は紫の煙柱が目印です。",
        "§l地下の封鎖倉庫§r\n\n解禁後は画面下の案内を見て、金色に光る屋根の階段へ。地下の金のラインをたどり、警備兵を倒すと、奥の金の台に報酬が出ます。",
        "§l3D特殊武器§r\n\n近接武器の固有効果はほぼ毎攻撃で発動します。虚空刀・日輪大剣・雷鎖槍は、しゃがみチャージ後の次の命中が必殺技へ強化されます。",
        "§l特殊飛び道具§r\n\n3種すべて着弾地点を中心とする範囲攻撃です。実際の半径まで光の輪が広がり、複数Mobを巻き込みます。弾薬不要・地形非破壊です。",
        "§lモブ試験闘技場§r\n\n紫の管理メニューから移動。場内の紫端末で近接・遠距離・混成・耐久Mobを召喚できます。体力表示、全回復、全削除に対応します。",
      ]);
      book.signBook(guideTitle, "BR");
      container.setItem(0, guide);
      contentLog("admin guide placed on lobby lectern");
    } catch (error) {
      const key = "admin-guide-lectern";
      if (!this.reportedPlacementErrors.has(key)) {
        this.reportedPlacementErrors.add(key);
        contentError("admin guide lectern placement failed", error);
      }
    }
  }

  _generateTerminal() {
    return {
      name: "generate",
      top: this.config.LOBBY.generateButton,
      coreBlock: "minecraft:diamond_block",
      baseBlock: "minecraft:lapis_block",
      buttonType: "minecraft:stone_button",
      signText: "§b街を生成\n§f先に押す",
    };
  }

  _startTerminal(readiness = this.startReadiness) {
    return {
      name: "start",
      top: this.config.LOBBY.startButton,
      coreBlock: "minecraft:emerald_block",
      baseBlock: "minecraft:gold_block",
      buttonType: "minecraft:polished_blackstone_button",
      lampBlock: readiness?.ready ? "minecraft:verdant_froglight" : "minecraft:ochre_froglight",
      signText: `§a試合開始\n${readiness?.ready ? "§a" : "§e"}${readiness?.sign ?? "街の生成待ち"}`,
    };
  }

  _adminTerminal(testMode = this.config.TEST_MODE) {
    return {
      name: "admin",
      top: this.config.LOBBY.adminButton,
      coreBlock: "minecraft:amethyst_block",
      baseBlock: "minecraft:purple_concrete",
      buttonType: "minecraft:polished_blackstone_button",
      signText: `§d管理\n§f管理メニュー\n§8br_admin\n§fテスト: ${testMode ? "有効" : "無効"}`,
    };
  }

  _participationTerminal() {
    return {
      name: "participation",
      top: this.config.LOBBY.participationButton,
      coreBlock: "minecraft:quartz_block",
      baseBlock: "minecraft:cyan_concrete",
      buttonType: "minecraft:stone_button",
      signText: "§b参加登録\n§f参加 / 観戦\n§7押して切替",
    };
  }

  async ensureLoaded() {
    if (this.usingCommandTickingArea) return;
    const { platformCenter } = this.config.LOBBY;
    try {
      const manager = world.tickingAreaManager;
      const existing = manager.getTickingArea(this.tickingAreaName);
      if (existing?.isFullyLoaded) return;
      if (existing) manager.removeTickingArea(existing);
      const options = {
        dimension: this.dimension,
        from: { x: platformCenter.x - 14, y: platformCenter.y - 2, z: platformCenter.z - 12 },
        to: { x: platformCenter.x + 14, y: platformCenter.y + 9, z: platformCenter.z + 12 },
      };
      if (!manager.hasCapacity(options)) throw new Error("Lobby ticking area capacity is insufficient.");
      await manager.createTickingArea(this.tickingAreaName, options);
      this.usingCommandTickingArea = false;
      return;
    } catch (apiError) {
      try {
        this.dimension.runCommand(`tickingarea remove ${this.tickingAreaName}`);
      } catch {
        // 初回は未登録。
      }
      try {
        this.dimension.runCommand(
          `tickingarea add ${platformCenter.x - 14} ${platformCenter.y} ${platformCenter.z - 12} ${platformCenter.x + 14} ${platformCenter.y} ${platformCenter.z + 12} ${this.tickingAreaName} true`,
        );
        this.usingCommandTickingArea = true;
        await sleepTicks(20);
      } catch (commandError) {
        throw new Error(`ロビーチャンク読込失敗: API=${String(apiError)} / command=${String(commandError)}`);
      }
    }
  }

  isStartControl(block) {
    return this._isTerminalControl(block, this._startTerminal());
  }

  isGenerateControl(block) {
    return this._isTerminalControl(block, this._generateTerminal());
  }

  isAdminControl(block) {
    return this._isTerminalControl(block, this._adminTerminal());
  }

  isParticipationControl(block) {
    return this._isTerminalControl(block, this._participationTerminal());
  }

  _isTerminalControl(block, terminal) {
    const { top, coreBlock, baseBlock } = terminal;
    const core = { x: top.x, y: top.y - 1, z: top.z };
    const atButton = block.typeId.endsWith("_button") && this._buttonControls(top).some(({ location }) => (
      block.location.x === location.x
      && block.location.y === location.y
      && block.location.z === location.z
    ));
    const atCore = block.location.x === core.x
      && block.location.y === core.y
      && block.location.z === core.z
      && block.typeId === coreBlock;
    const atBase = block.location.y === core.y - 1
      && Math.abs(block.location.x - core.x) <= 2
      && Math.abs(block.location.z - core.z) <= 1
      && block.typeId === baseBlock;
    return atButton || atCore || atBase;
  }
}

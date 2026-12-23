import { ItemStack, system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { createSpecialWeapon } from "../combat/SpecialWeaponManager.js";
import { contentError, contentLog } from "../utils.js";

const PRODUCTS_BY_VENDOR = Object.freeze({
  medic: Object.freeze([
    Object.freeze({ label: "§fパン ×4", detail: "移動中の基本食料", cost: 1, typeId: "minecraft:bread", amount: 4 }),
    Object.freeze({ label: "§6焼き牛肉 ×4", detail: "満腹度を大きく回復", cost: 2, typeId: "minecraft:cooked_beef", amount: 4 }),
    Object.freeze({ label: "§e金のリンゴ ×1", detail: "戦闘前の回復と耐久補助", cost: 4, typeId: "minecraft:golden_apple", amount: 1 }),
    Object.freeze({ label: "§5エンダーパール ×2", detail: "緊急離脱や高所への移動", cost: 6, typeId: "minecraft:ender_pearl", amount: 2 }),
  ]),
  armory: Object.freeze([
    Object.freeze({ label: "§f矢 ×32", detail: "弓・クロスボウ用", cost: 3, typeId: "minecraft:arrow", amount: 32 }),
    Object.freeze({ label: "§6弓 ×1", detail: "中距離戦向け", cost: 5, typeId: "minecraft:bow", amount: 1 }),
    Object.freeze({ label: "§8クロスボウ ×1", detail: "高威力の射撃武器", cost: 7, typeId: "minecraft:crossbow", amount: 1 }),
    Object.freeze({ label: "§7鉄の剣 ×1", detail: "安定した近接武器", cost: 6, typeId: "minecraft:iron_sword", amount: 1 }),
    Object.freeze({ label: "§7盾 ×1", detail: "正面攻撃を防ぐ", cost: 5, typeId: "minecraft:shield", amount: 1 }),
  ]),
  armor: Object.freeze([
    Object.freeze({ label: "§7鉄のヘルメット ×1", detail: "頭部防具", cost: 4, typeId: "minecraft:iron_helmet", amount: 1 }),
    Object.freeze({ label: "§7鉄のチェストプレート ×1", detail: "防御力の高い胴防具", cost: 7, typeId: "minecraft:iron_chestplate", amount: 1 }),
    Object.freeze({ label: "§7鉄のレギンス ×1", detail: "脚部防具", cost: 6, typeId: "minecraft:iron_leggings", amount: 1 }),
    Object.freeze({ label: "§7鉄のブーツ ×1", detail: "足部防具", cost: 4, typeId: "minecraft:iron_boots", amount: 1 }),
    Object.freeze({ label: "§bダイヤのチェストプレート ×1", detail: "高価だが強力な胴防具", cost: 18, typeId: "minecraft:diamond_chestplate", amount: 1 }),
  ]),
  relic: Object.freeze([
    Object.freeze({ label: "§2毒蝕の短剣 ×1", detail: "命中時に毒を付与", cost: 11, specialId: "VENOM_EDGE" }),
    Object.freeze({ label: "§3氷牙 ×1", detail: "命中時に相手を鈍足化", cost: 12, specialId: "FROST_FANG" }),
    Object.freeze({ label: "§4吸血剣 ×1", detail: "命中時に自分を回復", cost: 14, specialId: "VAMPIRE_BLADE" }),
    Object.freeze({ label: "§c紅蓮剣 ×1", detail: "追加ダメージと炎上", cost: 15, specialId: "EMBER_BLADE" }),
    Object.freeze({ label: "§b疾風の戦斧 ×1", detail: "追加ダメージと強ノックバック", cost: 16, specialId: "GALE_BREAKER" }),
    Object.freeze({ label: "§e雷鳴槍 ×1", detail: "周囲の敵へ連鎖ダメージ", cost: 18, specialId: "THUNDER_SPEAR" }),
    Object.freeze({ label: "§5重力槌 ×1", detail: "大ダメージと打ち上げ", cost: 20, specialId: "GRAVITY_MACE" }),
    Object.freeze({ label: "§3霜晶杖 ×1", detail: "半径10の氷範囲・最大24体へ実ダメージ", cost: 21, specialId: "FROST_WAND" }),
    Object.freeze({ label: "§5虚空刀 ×1", detail: "暗闇・弱体化と自己加速", cost: 22, specialId: "VOID_KATANA" }),
    Object.freeze({ label: "§b蒼雷連弩 ×1", detail: "半径9の高速雷範囲・最大24体", cost: 23, specialId: "STORM_REPEATER" }),
    Object.freeze({ label: "§b雷鎖槍 ×1", detail: "敵を引き寄せて周囲へ連鎖", cost: 24, specialId: "STORM_CHAIN_SPEAR" }),
    Object.freeze({ label: "§6日輪大剣 ×1", detail: "強烈な炎上と周囲への炎拡散", cost: 26, specialId: "SOLAR_GREATSWORD" }),
    Object.freeze({ label: "§6炎星砲 ×1", detail: "半径12の爆炎・最大32体・地形非破壊", cost: 28, specialId: "EMBER_CANNON" }),
  ]),
});

export class ShopManager {
  constructor(config, playerManager, mapGenerator) {
    this.config = config;
    this.playerManager = playerManager;
    this.mapGenerator = mapGenerator;
    this.lastAnchorTick = -1;
    this.activeConversations = new Set();
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  subscribe() {
    world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
      if (!event.target.hasTag(this.config.SHOP.entityTag)) return;
      event.cancel = true;
      const player = event.player;
      const vendor = this._getVendorForEntity(event.target);
      system.run(() => this.show(player, vendor?.id));
    });

    world.beforeEvents.entityHurt.subscribe((event) => {
      if (event.hurtEntity.hasTag(this.config.SHOP.entityTag)) event.cancel = true;
    });
  }

  async spawn() {
    const firstLocation = this.config.SHOP.vendors[0]?.location;
    if (firstLocation) await this.mapGenerator.ensureLocationLoaded(firstLocation);
    const validTags = new Set(this.config.SHOP.vendors.map((vendor) => vendor.tag));
    for (const keeper of this._getAllShopkeepers()) {
      if (!this.config.SHOP.vendors.some((vendor) => keeper.hasTag(vendor.tag))) keeper.remove();
    }

    for (const vendor of this.config.SHOP.vendors) {
      await this.mapGenerator.ensureLocationLoaded(vendor.location);
      const existing = this._getShopkeepers(vendor);
      let keeper = existing.find((entity) => entity.typeId === "minecraft:npc");
      for (const oldKeeper of existing) {
        if (oldKeeper !== keeper) oldKeeper.remove();
      }
      keeper ??= this._spawnNpc(vendor);

      if (!keeper.hasTag(this.config.SHOP.entityTag)) keeper.addTag(this.config.SHOP.entityTag);
      for (const tag of validTags) {
        if (tag !== vendor.tag && keeper.hasTag(tag)) keeper.removeTag(tag);
      }
      if (!keeper.hasTag(vendor.tag)) keeper.addTag(vendor.tag);
      keeper.nameTag = vendor.name;
      if (keeper.typeId !== "minecraft:npc") {
        keeper.addEffect("minecraft:slowness", 2_000_000, { amplifier: 255, showParticles: false });
        keeper.addEffect("minecraft:resistance", 2_000_000, { amplifier: 255, showParticles: false });
      }
      keeper.teleport(vendor.location, { dimension: this.dimension, keepVelocity: false });
      contentLog(`city shop spawned / vendor=${vendor.id} entity=${keeper.typeId}`);
    }
  }

  async remove() {
    const firstLocation = this.config.SHOP.vendors[0]?.location;
    if (firstLocation) await this.mapGenerator.ensureLocationLoaded(firstLocation);
    for (const keeper of this._getAllShopkeepers()) keeper.remove();
  }

  tick() {
    if (!this.mapGenerator.generated || system.currentTick - this.lastAnchorTick < 20) return;
    this.lastAnchorTick = system.currentTick;
    for (const vendor of this.config.SHOP.vendors) {
      for (const keeper of this._getShopkeepers(vendor)) {
        try {
          keeper.teleport(vendor.location, { dimension: this.dimension, keepVelocity: false });
        } catch {
          // 街のチャンク切替中は次の1秒周期で固定し直す。
        }
      }
    }
  }

  async show(player, vendorId) {
    const vendor = this.config.SHOP.vendors.find((candidate) => candidate.id === vendorId);
    const products = PRODUCTS_BY_VENDOR[vendor?.id];
    if (!vendor || !products) {
      player.sendMessage("§c[BR売店] 店員情報を取得できませんでした。街を再生成してください。");
      return;
    }

    const data = this.playerManager.getData(player.name);
    if (!data?.alive) {
      player.sendMessage("§6[BR売店]§r 生存中の参加者だけが購入できます。");
      return;
    }

    const conversationKey = player.id ?? player.name;
    if (this.activeConversations.has(conversationKey)) {
      player.onScreenDisplay.setActionBar("§e売店との会話画面を確認してください");
      return;
    }

    this.activeConversations.add(conversationKey);
    contentLog(`shop conversation opened / player=${player.name} vendor=${vendor.id}`);
    try {
      await this._runConversation(player, vendor, products);
    } catch (error) {
      contentError(`shop UI failed for ${player.name} / vendor=${vendor.id}`, error);
      player.sendMessage("§c[BR売店] メニューを開けませんでした。チャットや他の画面を閉じて再度話しかけてください。");
    } finally {
      this.activeConversations.delete(conversationKey);
    }
  }

  async _runConversation(player, vendor, products) {
    let screen = { type: "home" };
    while (screen) {
      if (!this._isEligible(player)) {
        player.sendMessage("§6[BR売店]§r 生存中の参加者だけが購入できます。");
        return;
      }

      if (screen.type === "home") {
        screen = await this._showHome(player, vendor, products);
      } else if (screen.type === "catalog") {
        screen = await this._showCatalog(player, vendor, products);
      } else if (screen.type === "detail") {
        screen = await this._showProductDetail(player, vendor, products, screen.productIndex);
      } else if (screen.type === "recommend") {
        screen = await this._showRecommendation(player, vendor, products);
      } else if (screen.type === "about") {
        screen = await this._showAbout(player, vendor);
      } else if (screen.type === "result") {
        screen = await this._showPurchaseResult(player, vendor, screen.result);
      } else {
        return;
      }
    }
  }

  async _showHome(player, vendor, products) {
    const emeralds = this._countCurrency(player);
    const form = new ActionFormData()
      .title(`§l${vendor.title}§r`)
      .body(
        `§6${vendor.speaker}§r\n` +
        `「${vendor.greeting}」\n\n` +
        `§fあなたの所持金: §aエメラルド ${emeralds}個§r\n\n` +
        "§7どうする？",
      )
      .button("§a価格表・商品を見る\n§7交換に必要な個数を確認する")
      .button("§eおすすめは？\n§7店主に相談する")
      .button("§bこの店について聞く\n§7扱っている品を確認する")
      .button("§8また今度\n§7会話を終える");
    const response = await form.show(player);
    if (response.canceled || response.selection === undefined || response.selection === 3) return undefined;
    if (response.selection === 0) return { type: "catalog" };
    if (response.selection === 2) return { type: "about" };

    return { type: "recommend" };
  }

  async _showCatalog(player, vendor, products) {
    const emeralds = this._countCurrency(player);
    const form = new ActionFormData()
      .title(`§l${vendor.title}§r | 商品一覧`)
      .body(
        `§6${vendor.speaker}§r\n` +
        "「交換に必要なエメラルド数はこれだ。商品を選べば詳しく確認できるよ。」\n\n" +
        `§fあなたの所持: §aエメラルド ${emeralds}個§r\n\n` +
        `§l§e交換価格表§r\n${this._buildPriceTable(products)}`,
      );

    for (const product of products) {
      const affordable = emeralds >= product.cost;
      const status = affordable ? "§a交換できます" : `§cあと ${product.cost - emeralds}個`;
      form.button(`§l§eエメラルド ${product.cost}個§r → ${product.label}\n${status}`);
    }
    form.button("§8◀ 店主との会話に戻る");

    const response = await form.show(player);
    if (response.canceled || response.selection === undefined) return undefined;
    if (response.selection === products.length) return { type: "home" };
    return { type: "detail", productIndex: response.selection };
  }

  async _showProductDetail(player, vendor, products, productIndex) {
    const product = products[productIndex];
    if (!product) return { type: "catalog" };
    const emeralds = this._countCurrency(player);
    const shortfall = Math.max(0, product.cost - emeralds);
    const verdict = shortfall === 0
      ? "§a今すぐ購入できます。"
      : `§cエメラルドがあと ${shortfall}個 必要です。`;
    const form = new ActionFormData()
      .title(`§l交換価格: エメラルド ${product.cost}個§r`)
      .body(
        `§6${vendor.speaker}§r\n` +
        `「${product.detail}。これでどうだい？」\n\n` +
        `§l§e支払うもの§r\n§aエメラルド ${product.cost}個§r\n\n` +
        `§l§b受け取るもの§r\n${product.label}§r\n\n` +
        `§f現在の所持: §aエメラルド ${emeralds}個§r\n` +
        `${verdict}`,
      )
      .button(shortfall === 0
        ? `§aエメラルド ${product.cost}個を支払う\n§f${this._plainLabel(product.label)}と交換`
        : `§c交換できない\n§7エメラルドがあと ${shortfall}個必要`)
      .button("§e◀ 商品一覧に戻る")
      .button("§b◀ 店主との会話に戻る")
      .button("§8会話を終える");

    const response = await form.show(player);
    if (response.canceled || response.selection === undefined || response.selection === 3) return undefined;
    if (response.selection === 1) return { type: "catalog" };
    if (response.selection === 2) return { type: "home" };
    if (shortfall > 0) return { type: "detail", productIndex };

    const result = await this._purchase(player, product, vendor);
    return { type: "result", result };
  }

  async _showAbout(player, vendor) {
    const form = new ActionFormData()
      .title(`§l${vendor.title}§r | 店主の話`)
      .body(
        `§6${vendor.speaker}§r\n` +
        `「${vendor.about}」\n\n` +
        `§eおすすめ\n§f「${vendor.recommendation}」`,
      )
      .button("§a商品を見せて")
      .button("§b◀ 店主との会話に戻る")
      .button("§8会話を終える");
    const response = await form.show(player);
    if (response.canceled || response.selection === undefined || response.selection === 2) return undefined;
    return response.selection === 0 ? { type: "catalog" } : { type: "home" };
  }

  async _showRecommendation(player, vendor, products) {
    const emeralds = this._countCurrency(player);
    const productIndex = this._findRecommendedProductIndex(products, emeralds);
    const product = products[productIndex];
    const affordable = emeralds >= product.cost;
    const affordability = affordable
      ? `§a今の所持金なら、エメラルド ${product.cost}個で「${product.label}§r」と交換できるよ。`
      : `§c「${product.label}§r」はエメラルド ${product.cost}個。あと ${product.cost - emeralds}個 必要だよ。`;
    const form = new ActionFormData()
      .title(`§l${vendor.title}§r | おすすめ`)
      .body(
        `§6${vendor.speaker}§r\n` +
        `「${vendor.recommendation}」\n\n` +
        `${affordability}\n` +
        `§f所持: §aエメラルド ${emeralds}個§r`,
      )
      .button(`§l§eエメラルド ${product.cost}個§r → ${product.label}\n§7詳しい説明を見る`)
      .button("§aほかの商品を見る")
      .button("§b◀ 店主との会話に戻る")
      .button("§8会話を終える");
    const response = await form.show(player);
    if (response.canceled || response.selection === undefined || response.selection === 3) return undefined;
    if (response.selection === 0) return { type: "detail", productIndex };
    if (response.selection === 1) return { type: "catalog" };
    return { type: "home" };
  }

  async _showPurchaseResult(player, vendor, result) {
    const color = result.success ? "§a" : "§c";
    const form = new ActionFormData()
      .title(result.success ? "§a取引成立" : "§c取引できませんでした")
      .body(
        `§6${vendor.speaker}§r\n` +
        `「${result.dialogue}」\n\n` +
        `${color}${result.message}§r\n` +
        `§f現在の所持金: §aエメラルド ${this._countCurrency(player)}個`,
      )
      .button("§a買い物を続ける")
      .button("§b店主との会話に戻る")
      .button("§8会話を終える");
    const response = await form.show(player);
    if (response.canceled || response.selection === undefined || response.selection === 2) return undefined;
    return response.selection === 0 ? { type: "catalog" } : { type: "home" };
  }

  async _purchase(player, product, vendor) {
    if (!this._isEligible(player)) {
      return {
        success: false,
        dialogue: "今は取引できないみたいだ。",
        message: "生存中の参加者だけが購入できます。",
      };
    }
    const inventory = player.getComponent("minecraft:inventory")?.container;
    if (!inventory) {
      return { success: false, dialogue: "荷物を確認できないね。", message: "インベントリを取得できませんでした。" };
    }
    if (inventory.emptySlotsCount <= 0) {
      return { success: false, dialogue: "その荷物じゃ渡せないよ。", message: "インベントリに空きを1枠作ってください。" };
    }
    const currentCurrency = this._countCurrency(player);
    if (currentCurrency < product.cost) {
      return {
        success: false,
        dialogue: "代金が足りないね。地下の敵や街の物資箱を探してきな。",
        message: `必要 ${product.cost}個 / 所持 ${currentCurrency}個 / あと ${product.cost - currentCurrency}個`,
      };
    }

    const reward = product.specialId
      ? createSpecialWeapon(product.specialId)
      : new ItemStack(product.typeId, product.amount);
    this._removeCurrency(inventory, product.cost);
    const leftover = inventory.addItem(reward);
    if (leftover) {
      inventory.addItem(new ItemStack("minecraft:emerald", product.cost));
      return {
        success: false,
        dialogue: "受け渡しに失敗したから、代金は返しておいたよ。",
        message: "アイテムを渡せなかったため、エメラルドを返却しました。",
      };
    }
    contentLog(`shop purchase success / player=${player.name} vendor=${vendor.id} product=${product.specialId ?? product.typeId} cost=${product.cost}`);
    return {
      success: true,
      dialogue: "毎度あり。うまく使って生き残りな。",
      message: `エメラルド ${product.cost}個を支払い、${product.label}§r を受け取りました。`,
    };
  }

  _buildPriceTable(products) {
    return products
      .map((product) => `§e${product.cost}個§r → §f${this._plainLabel(product.label)}§r`)
      .join("\n");
  }

  _plainLabel(label) {
    return label.replace(/§./g, "");
  }

  _findRecommendedProductIndex(products, emeralds) {
    let recommendedIndex = 0;
    let recommendedCost = -1;
    for (let index = 0; index < products.length; index += 1) {
      if (products[index].cost <= emeralds && products[index].cost > recommendedCost) {
        recommendedIndex = index;
        recommendedCost = products[index].cost;
      }
    }
    return recommendedIndex;
  }

  _isEligible(player) {
    return Boolean(this.playerManager.getData(player.name)?.alive);
  }

  _countCurrency(player) {
    const inventory = player.getComponent("minecraft:inventory")?.container;
    if (!inventory) return 0;
    let total = 0;
    for (let slot = 0; slot < inventory.size; slot += 1) {
      const stack = inventory.getItem(slot);
      if (stack?.typeId === "minecraft:emerald") total += stack.amount;
    }
    return total;
  }

  _removeCurrency(inventory, amount) {
    let remaining = amount;
    for (let slot = 0; slot < inventory.size && remaining > 0; slot += 1) {
      const stack = inventory.getItem(slot);
      if (stack?.typeId !== "minecraft:emerald") continue;
      if (stack.amount <= remaining) {
        remaining -= stack.amount;
        inventory.setItem(slot, undefined);
      } else {
        stack.amount -= remaining;
        inventory.setItem(slot, stack);
        remaining = 0;
      }
    }
    if (remaining > 0) throw new Error("Currency count changed during purchase.");
  }

  _getVendorForEntity(entity) {
    return this.config.SHOP.vendors.find((vendor) => entity.hasTag(vendor.tag));
  }

  _spawnNpc(vendor) {
    try {
      return this.dimension.spawnEntity("minecraft:npc", vendor.location);
    } catch (error) {
      // NPCエンティティを無効化した特殊ワールドでも街生成全体は止めない。
      contentError(`shop NPC spawn failed; using villager fallback / vendor=${vendor.id}`, error);
      world.sendMessage(`§e[BR売店] ${vendor.title}のNPCを生成できないため、村人表示へ切り替えました。`);
      return this.dimension.spawnEntity("minecraft:villager_v2", vendor.location);
    }
  }

  _getShopkeepers(vendor) {
    try {
      return this.dimension.getEntities({
        tags: [this.config.SHOP.entityTag, vendor.tag],
        location: vendor.location,
        maxDistance: 16,
      });
    } catch {
      return [];
    }
  }

  _getAllShopkeepers() {
    try {
      return this.dimension.getEntities({ tags: [this.config.SHOP.entityTag] });
    } catch {
      return [];
    }
  }
}

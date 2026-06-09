// ============================================================================
// cards.js — 原产品风格 Meta 卡牌数据系统（线性成长版）
// 核心公式：Stat(Level L) = BaseStat(Level 1) + (L - 1) * Growth
// 依据：card_level_1_base_stats_analysis.md 逆向文档
// ============================================================================
const CardSystem = {
  RARITY: {
    COMMON: "common",
    RARE: "rare",
    EPIC: "epic",
    LEGENDARY: "legendary",
  },

  RARITY_META: {
    common:    { name:"普通", color:"#49c96d", maxLevel:10, shardBase:4 },
    rare:      { name:"稀有", color:"#3ca7ff", maxLevel:12, shardBase:10 },
    epic:      { name:"史诗", color:"#b05cff", maxLevel:15, shardBase:20 },
    legendary: { name:"传奇", color:"#ffc247", maxLevel:20, shardBase:40 },
  },

  TRAITS: {
    destroyer: { name:"毁灭者 I", desc:"对建筑物的伤害增加 30%", unlockLevel:1, tier:"blue", icon:"◆" },
    hunter: { name:"猎人 I", desc:"对空中单位的伤害增加 30%", unlockLevel:1, tier:"blue", icon:"◈" },
    undead_hunter: { name:"亡灵猎手 I", desc:"对亡灵阵营单位的伤害增加 20%", unlockLevel:6, tier:"blue", icon:"◎" },
    fear_source: { name:"恐惧之源 I", desc:"对人类阵营单位的伤害增加 20%", unlockLevel:1, tier:"blue", icon:"☾" },
    healing: { name:"治疗术 I", desc:"对目标进行治疗（视频表中为估算效果）", unlockLevel:1, tier:"blue", icon:"✚" },
    life_crush: { name:"生命粉碎 I", desc:"每次普攻有 5% 概率造成目标当前生命值 50% 伤害", unlockLevel:6, tier:"purple", icon:"✦" },
    far_shot: { name:"远程射击 I", desc:"普攻伤害随距离提升，最高 +50%", unlockLevel:12, tier:"purple", icon:"⌖" },
    indomitable_fortress: { name:"不屈堡垒 I", desc:"自身生命低于 30% 时攻击力 +20%", unlockLevel:12, tier:"purple", icon:"▰" },
    holy_shield: { name:"神圣庇护 I", desc:"生命低于 50% 时，受击有 5% 概率免除该次伤害", unlockLevel:12, tier:"purple", icon:"◇" },
    death_focus: { name:"死亡专注 I", desc:"连续攻击同一目标时，每次命中伤害 +5%", unlockLevel:12, tier:"purple", icon:"✹" },
    hunter_dash: { name:"猎人冲刺 I", desc:"击杀敌方单位后，提高 100% 移动速度 3-5 秒", unlockLevel:6, tier:"purple", icon:"➤" },
    shadow_ambush: { name:"暗影伏击 I", desc:"布置后隐身，破隐首击造成 150% 伤害", unlockLevel:12, tier:"purple", icon:"◐" },
    neuro_shock: { name:"神经冲击 I", desc:"每次普攻有 5% 概率使目标眩晕 1 秒", unlockLevel:12, tier:"purple", icon:"✧" },
    battle_zeal: { name:"战斗狂热 I", desc:"每次攻击命中后，攻击力/攻速 +1%，最多 10 层", unlockLevel:12, tier:"purple", icon:"⚔" },
    dragonfire: { name:"龙焰 I", desc:"每 15 秒发射火球，造成 100% 范围伤害", unlockLevel:1, tier:"gold", icon:"🔥" },
    summon_bear: { name:"召唤熊 I", desc:"每 15 秒召唤一只继承 100% 属性的巨熊坦克", unlockLevel:1, tier:"gold", icon:"✥" },
    gold_flow: { name:"富矿脉", desc:"每轮产金币 +2（原型经济卡扩展）", unlockLevel:1, tier:"blue", icon:"◉" },
    tough_hide: { name:"厚皮", desc:"建筑/单位血量 +12%（原型经济卡扩展）", unlockLevel:1, tier:"blue", icon:"◇" },
  },

  TALENT_TIERS: {
    blue: { name:"蓝色天赋", color:"#28d7ff", slots:2 },
    purple: { name:"紫色天赋", color:"#b35cff", slots:2 },
    gold: { name:"金色天赋", color:"#ffc400", slots:1 },
  },

  // 被动解锁以 card_passive_skills_taxonomy.md 为准；不同卡牌同一技能可能有不同解锁门槛。
  CARD_TRAIT_UNLOCKS: {
    blacksmith: { destroyer:1, life_crush:6 },
    archer: { hunter:1, far_shot:12 },
    catapult: { hunter:1, indomitable_fortress:12 },
    infantry: { destroyer:1, holy_shield:12 },
    baby_dragon: { hunter:1, death_focus:12 },
    dragon_knight: { dragonfire:1 },
    arrow_tower: { hunter:1, indomitable_fortress:12 },
    skeleton: { destroyer:1, hunter_dash:6 },
    bear_warrior: { destroyer:1, undead_hunter:6 },
    goblin: { destroyer:1, undead_hunter:6, shadow_ambush:12 },
    panda_monk: { destroyer:1, undead_hunter:1, neuro_shock:12 },
    gargoyle: { destroyer:1, fear_source:1 },
    shaman: { healing:1, undead_hunter:1, battle_zeal:12 },
    militia: { destroyer:1, undead_hunter:6 },
    sniper: { hunter:1, far_shot:1 },
    druid: { hunter:1, summon_bear:1 },
    gold_mine: { gold_flow:1, tough_hide:1 },
    rich_mine: { gold_flow:1, tough_hide:1 },
  },

  // 说明：
  // - baseStats/growth 来自逆向文档。
  // - speed / productionTime / range 暂按固定属性处理，不随等级成长。
  // - 金矿/富矿是当前玩法需要的经济卡，文档未覆盖；金矿按截图保留，富矿为原型扩展。
  CARDS: {
    gold_mine: {
      id:"gold_mine", name:"金矿", icon:"💎", rarity:"common", role:"economy", tags:["building","economy"],
      level:1, shards:3, shardsRequired:4, upgradeCost:{ gold:5 },
      baseStats:{ buildingHp:140, productionTime:5.995, goldPerCycle:10 },
      growth:{ buildingHp:42, goldPerCycle:2 },
      traits:["gold_flow", "tough_hide"]
    },
    rich_mine: {
      id:"rich_mine", name:"富矿", icon:"💠", rarity:"rare", role:"economy", tags:["building","economy"],
      level:1, shards:3, shardsRequired:15, upgradeCost:{ gold:220, wood:15 },
      baseStats:{ buildingHp:420, productionTime:8.0, goldPerCycle:16 },
      growth:{ buildingHp:126, goldPerCycle:4 },
      traits:["gold_flow", "tough_hide"]
    },

    blacksmith: {
      id:"blacksmith", name:"铁匠", icon:"🔨", rarity:"common", role:"barracks", unitClass:"melee", tags:["human","melee"],
      level:1, shards:10, shardsRequired:25, upgradeCost:{ gold:320 },
      baseStats:{ buildingHp:390, unitHp:130, attack:10, productionTime:10.0, speed:1.0, range:1.0 },
      growth:{ buildingHp:117, unitHp:39, attack:5 },
      traits:["destroyer", "life_crush"]
    },
    infantry: {
      id:"infantry", name:"步兵", icon:"🛡️", rarity:"rare", role:"barracks", unitClass:"melee", tags:["human","melee"],
      level:1, shards:0, shardsRequired:10, upgradeCost:{ gold:180 },
      baseStats:{ buildingHp:780, unitHp:260, attack:20, productionTime:15.0, speed:1.0, range:1.0 },
      growth:{ buildingHp:234, unitHp:78, attack:10 },
      traits:["destroyer", "holy_shield"]
    },
    dragon_knight: {
      id:"dragon_knight", name:"龙骑士", icon:"⚔️", rarity:"legendary", role:"barracks", unitClass:"melee", tags:["human","beast","elite","melee"],
      level:1, shards:0, shardsRequired:4, upgradeCost:{ gold:900, crystal:8 },
      baseStats:{ buildingHp:3900, unitHp:1300, attack:100, productionTime:40.0, speed:2.0, range:1.0 },
      growth:{ buildingHp:1170, unitHp:390, attack:50 },
      traits:["dragonfire"]
    },
    catapult: {
      id:"catapult", name:"投石车", icon:"🪨", rarity:"epic", role:"barracks", unitClass:"siege", tags:["mechanical","siege","ranged"],
      level:1, shards:0, shardsRequired:10, upgradeCost:{ gold:420, wood:25 },
      baseStats:{ buildingHp:840, unitHp:280, attack:200, productionTime:33.0, speed:0.4, range:7.0 },
      growth:{ buildingHp:252, unitHp:84, attack:100 },
      traits:["hunter", "indomitable_fortress"]
    },
    arrow_tower: {
      id:"arrow_tower", name:"箭塔", icon:"🏹", rarity:"rare", role:"defense", tags:["building","tower"],
      level:1, shards:4, shardsRequired:20, upgradeCost:{ gold:160, wood:10 },
      baseStats:{ buildingHp:420, attack:120, productionTime:2.985, range:7.0, attackCooldown:1.1 },
      growth:{ buildingHp:126, attack:60 },
      traits:["hunter", "indomitable_fortress"]
    },
    skeleton: {
      id:"skeleton", name:"骷髅战士", icon:"💀", rarity:"common", role:"barracks", unitClass:"melee", tags:["undead","melee"],
      level:1, shards:18, shardsRequired:25, upgradeCost:{ gold:90 },
      baseStats:{ buildingHp:120, unitHp:40, attack:10, productionTime:4.0, speed:1.0, range:1.0 },
      growth:{ buildingHp:36, unitHp:12, attack:4 },
      traits:["destroyer", "hunter_dash"]
    },
    shaman: {
      id:"shaman", name:"萨满", icon:"🪄", rarity:"epic", role:"barracks", unitClass:"ranged", tags:["orc","support","ranged"],
      level:1, shards:0, shardsRequired:10, upgradeCost:{ gold:420, crystal:3 },
      baseStats:{ buildingHp:1200, unitHp:400, attack:80, productionTime:18.0, speed:3.0, range:2.0 },
      growth:{ buildingHp:360, unitHp:120, attack:80 },
      traits:["healing", "undead_hunter", "battle_zeal"]
    },
    sniper: {
      id:"sniper", name:"狙击手", icon:"🎯", rarity:"epic", role:"barracks", unitClass:"ranged", tags:["human","ranged"],
      level:1, shards:0, shardsRequired:10, upgradeCost:{ gold:460, wood:20 },
      baseStats:{ buildingHp:1560, unitHp:520, attack:20, productionTime:25.0, speed:1.0, range:8.0 },
      growth:{ buildingHp:468, unitHp:156, attack:20 },
      traits:["hunter", "far_shot"]
    },
    druid: {
      id:"druid", name:"德鲁伊", icon:"🌿", rarity:"legendary", role:"barracks", unitClass:"ranged", tags:["orc","beast","support","ranged"],
      level:1, shards:0, shardsRequired:4, upgradeCost:{ gold:980, crystal:8 },
      baseStats:{ buildingHp:3000, unitHp:1000, attack:65, productionTime:28.0, speed:3.0, range:3.0 },
      growth:{ buildingHp:900, unitHp:300, attack:65 },
      traits:["hunter", "summon_bear"]
    },
    bear_warrior: {
      id:"bear_warrior", name:"熊战士", icon:"🐻", rarity:"common", role:"barracks", unitClass:"melee", tags:["beast","orc","melee"],
      level:1, shards:8, shardsRequired:20, upgradeCost:{ gold:110 },
      baseStats:{ buildingHp:300, unitHp:100, attack:13, productionTime:7.0, speed:2.4, range:1.2 },
      growth:{ buildingHp:90, unitHp:30, attack:7 },
      traits:["destroyer", "undead_hunter"]
    },
    goblin: {
      id:"goblin", name:"哥布林", icon:"👺", rarity:"common", role:"barracks", unitClass:"melee", tags:["orc","melee"],
      level:1, shards:3, shardsRequired:15, upgradeCost:{ gold:80 },
      baseStats:{ buildingHp:300, unitHp:100, attack:13, productionTime:7.0, speed:3.0, range:1.0 },
      growth:{ buildingHp:90, unitHp:30, attack:7 },
      traits:["destroyer", "undead_hunter", "shadow_ambush"]
    },
    panda_monk: {
      id:"panda_monk", name:"熊猫僧人", icon:"🐼", rarity:"legendary", role:"barracks", unitClass:"melee", tags:["beast","orc","melee"],
      level:1, shards:0, shardsRequired:4, upgradeCost:{ gold:1050, crystal:10 },
      baseStats:{ buildingHp:2100, unitHp:700, attack:104, productionTime:28.0, speed:3.3, range:1.2 },
      growth:{ buildingHp:900, unitHp:300, attack:65 },
      traits:["destroyer", "undead_hunter", "neuro_shock"]
    },
    militia: {
      id:"militia", name:"民兵", icon:"🪓", rarity:"common", role:"barracks", unitClass:"melee", tags:["human","melee"],
      level:1, shards:0, shardsRequired:10, upgradeCost:{ gold:65 },
      baseStats:{ buildingHp:273, unitHp:91, attack:5, productionTime:10.0, speed:1.0, range:1.2 },
      growth:{ buildingHp:117, unitHp:39, attack:5 },
      traits:["destroyer", "undead_hunter"]
    },
    gargoyle: {
      id:"gargoyle", name:"石像鬼", icon:"🦇", rarity:"epic", role:"barracks", unitClass:"melee", tags:["undead","flying","melee"],
      level:1, shards:0, shardsRequired:10, upgradeCost:{ gold:380, crystal:3 },
      baseStats:{ buildingHp:360, unitHp:120, attack:20, productionTime:10.0, speed:1.0, range:1.0 },
      growth:{ buildingHp:120, unitHp:40, attack:15 },
      traits:["destroyer", "fear_source"]
    },
    baby_dragon: {
      id:"baby_dragon", name:"幼龙", icon:"🐉", rarity:"epic", role:"barracks", unitClass:"ranged", tags:["orc","beast","flying","ranged"],
      level:1, shards:3, shardsRequired:15, upgradeCost:{ gold:360, crystal:3 },
      baseStats:{ buildingHp:720, unitHp:240, attack:52, productionTime:18.0, speed:3.0, range:3.0 },
      growth:{ buildingHp:360, unitHp:120, attack:26 },
      traits:["hunter", "death_focus"]
    },
    archer: {
      id:"archer", name:"弓箭手", icon:"🏹", rarity:"rare", role:"barracks", unitClass:"ranged", tags:["human","ranged"],
      level:1, shards:0, shardsRequired:20, upgradeCost:{ gold:135 },
      baseStats:{ buildingHp:390, unitHp:130, attack:20, productionTime:15.0, speed:1.0, range:5.0 },
      growth:{ buildingHp:234, unitHp:78, attack:10 },
      traits:["hunter", "far_shot"]
    }
  },

  PLAYER_META: {
    resources:{ crystal:19, wood:75, gold:3463, gem:250 },
    activeDeckId:1,
    decks:[
      { id:1, name:"牌组 1", cards:["gold_mine","blacksmith","skeleton","goblin","infantry","archer","arrow_tower","catapult"] },
      { id:2, name:"牌组 2", cards:["gold_mine","militia","bear_warrior","shaman","sniper","baby_dragon","gargoyle","rich_mine"] },
      { id:3, name:"牌组 3", cards:[] },
      { id:4, name:"牌组 4", cards:[] },
      { id:5, name:"牌组 5", cards:[] },
    ]
  },

  // 价格只影响权重，不硬绑定稀有度：25也可能出高级卡，250也可能出普通卡。
  PRICE_DRAW_TABLES: {
    25:  { common:62, rare:25, epic:10, legendary:3 },
    50:  { common:55, rare:30, epic:12, legendary:3 },
    100: { common:40, rare:38, epic:17, legendary:5 },
    150: { common:32, rare:38, epic:23, legendary:7 },
    200: { common:25, rare:35, epic:30, legendary:10 },
    250: { common:20, rare:30, epic:35, legendary:15 },
  },

  getCard(id) { return this.CARDS[id]; },
  getAllCards() { return Object.values(this.CARDS); },
  getActiveDeck() { return this.PLAYER_META.decks.find(d => d.id === this.PLAYER_META.activeDeckId) || this.PLAYER_META.decks[0]; },
  getDeckCards(deckId) {
    const deck = this.PLAYER_META.decks.find(d => d.id === deckId) || this.getActiveDeck();
    return deck.cards.map(id => this.CARDS[id]).filter(Boolean);
  },

  isCardEquipped(cardId, deckId) {
    const deck = deckId ? (this.PLAYER_META.decks.find(d => d.id === deckId) || this.getActiveDeck()) : this.getActiveDeck();
    return !!(deck && deck.cards.includes(cardId));
  },

  getWarehouseCards(deckId) {
    const deck = deckId ? (this.PLAYER_META.decks.find(d => d.id === deckId) || this.getActiveDeck()) : this.getActiveDeck();
    const equipped = new Set(deck.cards || []);
    return this.getAllCards().filter(card => !equipped.has(card.id));
  },

  equipCard(cardId, slotIndex) {
    const card = this.CARDS[cardId];
    const deck = this.getActiveDeck();
    if (!card || !deck) return false;
    if (deck.cards.includes(cardId)) return false;

    let idx = Number.isInteger(slotIndex) ? slotIndex : -1;
    if (idx < 0 || idx >= 8) {
      idx = deck.cards.findIndex(id => this.CARDS[id] && this.CARDS[id].role === card.role);
      if (idx < 0) idx = deck.cards.length < 8 ? deck.cards.length : 0;
    }

    if (idx < deck.cards.length) deck.cards[idx] = cardId;
    else deck.cards.push(cardId);
    return true;
  },

  getRarityMeta(rarity) { return this.RARITY_META[rarity] || this.RARITY_META.common; },

  getComputedStats(card) {
    const out = {};
    const base = card.baseStats || card.stats || {};
    const growth = card.growth || {};
    for (const [k, v] of Object.entries(base)) {
      if (typeof v !== "number") { out[k] = v; continue; }
      const g = typeof growth[k] === "number" ? growth[k] : 0;
      const raw = v + (card.level - 1) * g;
      if (k === "speed" || k === "range" || k === "attackCooldown" || k === "productionTime") out[k] = +raw.toFixed(3);
      else out[k] = Math.round(raw);
    }

    const traitIds = this.getEnabledTraitIds(card);
    if (traitIds.includes("tough_hide")) {
      if (typeof out.buildingHp === "number") out.buildingHp = Math.round(out.buildingHp * 1.12);
      if (typeof out.unitHp === "number") out.unitHp = Math.round(out.unitHp * 1.12);
    }
    if (traitIds.includes("gold_flow") && typeof out.goldPerCycle === "number") out.goldPerCycle += 2;

    return out;
  },

  getPower(card) {
    const s = this.getComputedStats(card);
    let power = (s.buildingHp || 0) * 0.18 + (s.unitHp || 0) * 0.35 + (s.attack || 0) * 6 + (s.range || 0) * 22;
    if (card.role === "economy") power += (s.goldPerCycle || 0) * 28;
    const rarityBonus = { common:1, rare:1.18, epic:1.42, legendary:1.75 }[card.rarity] || 1;
    return Math.round(power * rarityBonus);
  },

  canUpgrade(card) {
    return card.shards >= card.shardsRequired && this.PLAYER_META.resources.gold >= (card.upgradeCost.gold || 0);
  },

  upgrade(cardId) {
    const card = this.CARDS[cardId];
    if (!card || !this.canUpgrade(card)) return false;
    this.PLAYER_META.resources.gold -= card.upgradeCost.gold || 0;
    card.shards -= card.shardsRequired;
    card.level += 1;
    const meta = this.getRarityMeta(card.rarity);
    card.shardsRequired = Math.ceil(card.shardsRequired * 1.55 + meta.shardBase);
    card.upgradeCost.gold = Math.ceil((card.upgradeCost.gold || 80) * 1.62);
    return true;
  },

  getTraitUnlockLevel(card, traitId) {
    const overrides = this.CARD_TRAIT_UNLOCKS[card.id] || {};
    return overrides[traitId] || (this.TRAITS[traitId] && this.TRAITS[traitId].unlockLevel) || 1;
  },

  getEnabledTraitIds(card) {
    return (card.traits || []).filter(id => card.level >= this.getTraitUnlockLevel(card, id));
  },

  getUnlockedTraits(card) {
    const enabledIds = new Set(this.getEnabledTraitIds(card));
    return (card.traits || []).map(id => ({ id, ...this.TRAITS[id], unlockLevel: this.getTraitUnlockLevel(card, id), enabled: enabledIds.has(id) }));
  },

  getTalentSlots(card) {
    const enabledIds = new Set(this.getEnabledTraitIds(card));
    const tierOrder = { blue: 0, purple: 1, gold: 2 };
    return (card.traits || []).map((id, index) => {
      const trait = this.TRAITS[id];
      if (!trait) return null;
      const tier = trait.tier || (trait.unlockLevel >= 12 ? "gold" : trait.unlockLevel >= 6 ? "purple" : "blue");
      const meta = this.TALENT_TIERS[tier] || this.TALENT_TIERS.blue;
      const unlockLevel = this.getTraitUnlockLevel(card, id);
      return {
        tier,
        sortIndex: index,
        color: meta.color,
        tierName: meta.name,
        slotIndex: index,
        trait: { id, ...trait, tier, unlockLevel, enabled: enabledIds.has(id) },
        enabled: enabledIds.has(id),
        locked: !enabledIds.has(id),
        unlockLevel,
      };
    }).filter(Boolean).sort((a, b) => {
      const ta = tierOrder[a.tier] ?? 99;
      const tb = tierOrder[b.tier] ?? 99;
      if (ta !== tb) return ta - tb;
      return a.sortIndex - b.sortIndex;
    });
  },

  rollRarityForPrice(price) {
    const table = this.PRICE_DRAW_TABLES[price] || this.PRICE_DRAW_TABLES[50];
    const total = Object.values(table).reduce((a,b)=>a+b,0);
    let r = Math.random() * total;
    for (const [rarity, weight] of Object.entries(table)) {
      r -= weight;
      if (r <= 0) return rarity;
    }
    return "common";
  },

  getCardsByRarity(rarity, deckOnly=false) {
    const cards = deckOnly ? this.getDeckCards(this.PLAYER_META.activeDeckId) : this.getAllCards();
    return cards.filter(c => c.rarity === rarity);
  },

  rollCardForPrice(price, deckOnly=true) {
    const rarity = this.rollRarityForPrice(price);
    let pool = this.getCardsByRarity(rarity, deckOnly);
    if (pool.length === 0) pool = deckOnly ? this.getDeckCards(this.PLAYER_META.activeDeckId) : this.getAllCards();
    return pool[Math.floor(Math.random() * pool.length)];
  }
};

if (typeof globalThis !== "undefined") globalThis.CardSystem = CardSystem;
if (typeof module !== "undefined") module.exports = CardSystem;

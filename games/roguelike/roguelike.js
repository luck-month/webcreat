/* ============================================================
   roguelike.js - 糖果屋肉鸽：以撒式地图生成 + 房间流转核心框架
   本期范围：5 关地图生成 / 房间切换 / 锁门与模拟清怪 / Boss 洞口与碎片 /
            左上角小地图 / localStorage 存档 / 角色移动与视觉子弹
   预留扩展：EnemyRegistry / ItemRegistry / DropSystem，后续填充怪物、
            道具与掉落玩法无需改动地图与流转架构。
   ============================================================ */
(function () {
  'use strict';

  const GC = window.GameCommon;

  /* ---------------- CONFIG：数值集中于此，改这里即可调整 ---------------- */
  const CONFIG = {
    ROOM: { w: 900, h: 560, wall: 10, doorW: 110, doorH: 100 },
    PLAYER: { r: 19, speed: 220, damage: 1, invuln: 0.8, knockback: 260, knockT: 0.12 },
    PUSH_STEP: 4,           // 角色挤开怪物的单帧位移上限
    CONTACT_EPS: 2,         // 接触判定容差（触碰即伤）
    FIRE: { cd: 0.286, speed: 340, life: 1.0, r: 7 },   // ≈3.5 发/秒，泡泡子弹
    CREAM: { cd: 1.5, speed: 260, range: 260, radius: 30, dmgMul: 0.6, arcH: 50, miniR: 30, miniDmg: 0.6, fallSpeed: 240 },
    BUBBLE: { pen: 3, burstR: 40, spiralAmp: 16, spiralFreq: 14, rapidMul: 0.75 },
    LASER: {
      dualOff: 10, meltR: 50, meltMul: 0.5, focusMul: 1.3,
      sweepAmp: Math.PI / 3,      // 回转扫射：±60° 扇形往复
      sweepFreq: 1.3,             // 摆动频率（峰值角速度较原 2.2 rad/s 降约 40%）
      rotaryW: 1.25               // 扫射期间光束宽度/判定体积加粗
    },
    PULSE: { cd: 0.4, speed: 460, segLen: 34, dmgMul: 1.5 },
    SHIELD: { count: 4, hits: 2, radius: 46, bubbleR: 14, regen: 8 },
    TRANSITION_CD: 0.2,     // 房间切换冷却（秒），防单次操作连穿多房
    DOOR_DEPTH: 32,         // 门触发判定深度（进出方向），对齐视觉开口，避免远距离吸附
    OBSTACLE: {
      monsterMin: 3, monsterMax: 6,
      bossMin: 3, bossMax: 5,
      minR: 26, maxR: 38,
      hitScale: 0.9,
      spacing: 90,
      wallMargin: 60,
      doorDepth: 160,
      spawnKeep: 60,
      centerKeep: 110,
      chestKeep: 80,
      gridStep: 45
    },
    MONSTER_COUNT: { 0: 3, 1: 3, 2: 4, 3: 4, 4: 5 },  // 每层怪物房基础数量（第 6 关用专属混合）
    // 关卡难度曲线：1-2 关低难度爽玩，第 3 关起阶梯式小幅加强（参数集中可调）
    FLOOR_MONSTER_TUNE: {
      0: {}, 1: {},
      2: { speedMul: 1.15, dmgMul: 1.1, extraKnight: 0.6 },   // 第 3 关：移速/伤害上调 + 远程投掷
      3: { hpMul: 1.2, countAdd: 1 },                          // 第 4 关：血量 +20%、数量 +1
      4: { eliteChance: 0.18, armor: true, dashBoost: 1.25 }, // 第 5 关：精英概率提升 + 护甲/冲刺
      5: { hpMul: 1.15, speedMul: 1.08, dmgMul: 1.1, waves: 2 } // 第 6 关：全属性上浮 + 双波次
    },
    ELITE_CHANCE: 0.1,                                  // 精英变种概率
    DROPS: {
      normalChance: 0.45,
      normalTable: [['coin', 70], ['heartHalf', 20], ['soul', 10]],
      eliteHeartChance: 0.3
    },
    // 7 种怪物图鉴：hp/接触伤害（半心单位）/速度/体型/解锁层/配色/行为参数
    MONSTERS: {
      bubble: {
        name: '泡泡虫', hp: 4, speed: 55, size: 16, contactDmg: 20, unlockFloor: 0,
        color: '#bcd9f2', eliteColor: '#7fb3e8', turnInterval: 3, weight: 3
      },
      jump: {
        name: '跳跳豆', hp: 3, speed: 0, size: 15, contactDmg: 20, unlockFloor: 0,
        color: '#b8e0b8', eliteColor: '#7fc97f',
        jumpSpeed: 260, chargeTime: 0.5, airTime: 0.45, landPause: 0.4, weight: 3
      },
      cotton: {
        name: '棉花团团', hp: 5, speed: 62, size: 20, contactDmg: 20, unlockFloor: 0,
        color: '#f3e0f5', eliteColor: '#d9a7e8', knock: 24, weight: 3
      },
      sneeze: {
        name: '打喷嚏云', hp: 7, speed: 42, size: 22, contactDmg: 30, unlockFloor: 1,
        color: '#d5e6f5', eliteColor: '#a8c8e8',
        dashCdMin: 3, dashCdMax: 5, charge: 0.3, dashSpeed: 300, dashTime: 0.5, stun: 0.5, weight: 2
      },
      lantern: {
        name: '灯笼鱼', hp: 9, speed: 0, size: 20, contactDmg: 0, unlockFloor: 2,
        color: '#f7e2b0', eliteColor: '#f0c060',
        fireCd: 4, charge: 1, laserDur: 2, laserDmg: 20, weight: 2
      },
      rolling: {
        name: '滚滚球', hp: 6, speed: 90, size: 18, contactDmg: 20, unlockFloor: 3,
        color: '#f5c9c9', eliteColor: '#e89a9a',
        trailEvery: 0.08, slowMul: 0.75, noStun: true, weight: 2
      },
      knight: {
        name: '小蛋糕骑士', hp: 12, speed: 70, size: 20, contactDmg: 0, unlockFloor: 4,
        color: '#f0d0a8', eliteColor: '#e0a878',
        meleeRange: 80, windup: 0.2, candyCd: 1.6, candySpeed: 190, candyDmg: 20,
        slashRange: 92, slashArc: 1.2, slashDmg: 30, weight: 1
      },
      sleep: {
        name: '瞌睡云', hp: 12, speed: 40, size: 22, contactDmg: 0, unlockFloor: 5,
        color: '#c9a7e8', eliteColor: '#9b59b6',
        yawnCdMin: 2, yawnCdMax: 3, yawnSlow: 20, yawnCap: 50, yawnDur: 2,
        auraR: 60, auraFireMul: 0.7, coinChance: 0.3, weight: 3
      }
    },
    BOSS: { contactDmg: 20, telegraph: 0.35, decalCap: 3 },
    // 6 关全套 Boss（减负版）：phasePct 为阶段血量阈值；cd/telegraph/fan/ring/转速等参数集中于此便于调难度
    BOSSES: [
      {
        name: '噗噗大王', hp: 90, size: 36, color: '#ffb6c1', kind: 'bounce', phasePct: [0.5],
        cd: [5, 4], telegraph: 1.0, fan: [3, 5], fanSpread: [0.9, 1.2], fanSpeed: 120,
        ring: [6, 8], ringSpeed: [110, 130]
      },
      {
        name: '双胞胎星星', hp: 70, size: 26, color: '#f2d94e', kind: 'twin', twin: true, phasePct: [0.5],
        cd: 3.0, telegraph: 0.45, ring: [8, 10], ringSpeed: 110, crossOnce: true, crossRot: 0.9,
        rageMul: 1.5, orbitSpeed: 1.3
      },
      {
        name: '哭哭冰淇淋', hp: 195, size: 34, color: '#f7e2b0', kind: 'cone', phasePct: [0.5],
        cd: 3.2, telegraph: 0.55, beamDur: 1.4, sweep: 1.2, sweepAmp: [0.45, 1.8],
        fan: [6, 10], fanSpread: [1.2, 1.8], beamDmg: [18, 16]
      },
      {
        name: '蹦蹦大蛋糕', hp: 220, size: 38, color: '#f0d0a8', kind: 'cake', phasePct: [0.66, 0.33],
        cd: [3.4, 3.0, 2.6], telegraph: 0.45, bombs: 1, fuse: 1.6, jumpMax: [1, 1, 2],
        bombRadius: 78, decalLife: 5
      },
      {
        name: '晨光守护者', hp: 300, size: 40, color: '#a8c8e8', kind: 'guardian', phasePct: [0.66, 0.33],
        cd: [2.8, 2.4, 2.0], telegraph: 0.5, dashSeq: 2, dashSpeed: 380, crossRot: 0.8,
        ring: 8, ringSpeed: 130, orb: 1, orbShock: true
      },
      {
        name: '美美的影子', hp: 440, size: 42, color: '#9b59b6', kind: 'shadow', phasePct: [0.75, 0.5, 0.25],
        cd: [2.6, 2.4, 2.2, 2.0], telegraph: 0.55, dashSeq: 3, dashSpeed: 420, handSpeed: 125,
        crossRot: 1.0, summon: 1, ring: [8, 10, 12, 14], ringSpeed: 120
      }
    ],
    FLOORS: 6,
    FLOOR_NAMES: { 5: '梦醒时分' },
    CHEST_CHANCE: 0.3,
    SAVE_KEY: 'birthday_roguelike_run',
    GRID_BOUND: 4,          // 网格坐标边界 |x|,|y| <= 4
    MIN_LEAVES: 3,          // 至少 3 个非起始死胡同（Boss + 商店 + 奖励）
    ROOMS_MIN: 8,
    ROOMS_MAX: 9
  };

  const TYPE_NAMES = {
    start: '起始房',
    monster: '怪物房',
    boss: 'Boss 房',
    shop: '商店',
    reward: '奖励房'
  };

  // 仅怪物房 / Boss 房有锁门机制
  const LOCKABLE = { monster: true, boss: true };

  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const DIR_KEYS = ['up', 'down', 'left', 'right'];

  /* ---------------- 预留扩展接口（怪物 / 道具 / 掉落） ---------------- */
  const EnemyRegistry = {
    defs: {},
    register: function (type, def) { if (type && def) this.defs[type] = def; },
    get: function (type) { return this.defs[type] || null; },
    list: function () { return Object.keys(this.defs); }
  };
  const ItemRegistry = {
    defs: {},
    register: function (type, def) { if (type && def) this.defs[type] = def; },
    get: function (type) { return this.defs[type] || null; },
    list: function () { return Object.keys(this.defs); },
    // 可出池：通用/星光/奶油（辅助）恒可出；攻击流派锁（泡泡/激光）互斥；排除已持有
    eligiblePool: function () {
      if (!state) return [];
      const p = state.player;
      const owned = {};
      p.items.forEach(function (id) { owned[id] = true; });
      return this.list().filter(function (id) {
        const d = ItemRegistry.defs[id];
        if (owned[id]) return false;
        if (d.faction === 'common' || d.faction === 'star' || d.faction === 'cream') return true;
        if (p.factionLock && d.faction !== p.factionLock) return false;
        return true;
      });
    },
    // 流派权重：攻击流派 3× > 辅助（星光/奶油）2× > 通用 1×，再乘稀有度权重
    factionMul: function (id) {
      const d = this.get(id);
      return d ? ({ common: 1, star: 2, cream: 2, bubble: 3, laser: 3 }[d.faction] || 1) : 1;
    },
    // 按稀有度权重随机取一个未持有道具
    rollItem: function () {
      const pool = this.eligiblePool();
      if (!pool.length) return null;
      const weights = { common: 5, rare: 3, epic: 2, legendary: 1 };
      const self = this;
      const total = pool.reduce(function (s, id) {
        return s + weights[ItemRegistry.defs[id].rarity] * self.factionMul(id);
      }, 0);
      let roll = Math.random() * total;
      for (let i = 0; i < pool.length; i++) {
        roll -= weights[ItemRegistry.defs[pool[i]].rarity] * this.factionMul(pool[i]);
        if (roll <= 0) return pool[i];
      }
      return pool[pool.length - 1];
    },
    priceOf: function (id) {
      const r = ItemRegistry.defs[id] ? ItemRegistry.defs[id].rarity : 'common';
      return { common: 3, rare: 5, epic: 8, legendary: 10 }[r] || 3;
    }
  };

  /* ---------------- 42 个道具图鉴（严格按图鉴数值） ---------------- */
  const ITEM_DEFS = [
    // 通用（6）：保留核心数值向，砍掉冗余泛用道具，逼迫流派 build
    { id: 'g1',  name: '糖果碎片',   faction: 'common', rarity: 'common',   desc: '伤害 +1（三种攻击生效）' },
    { id: 'g2',  name: '薄荷糖',     faction: 'common', rarity: 'common',   desc: '移速 +15，子弹速度 +10%' },
    { id: 'g8',  name: '创可贴糖',   faction: 'common', rarity: 'common',   desc: '生命上限 +20 并回复等量生命' },
    { id: 'g9',  name: '星星饼干',   faction: 'common', rarity: 'common',   desc: '移速 +8，射速提升' },
    { id: 'g11', name: '蝴蝶结',     faction: 'common', rarity: 'common',   desc: '120px 内掉落物自动吸附' },
    { id: 'g13', name: '星辰糖',     faction: 'common', rarity: 'rare',     desc: '受伤后无敌时间延长 0.3 秒' },
    // 泡泡流派（12）
    { id: 'b1',  name: '糖豆',       faction: 'bubble', rarity: 'common',   desc: '泡泡变大（半径 14）且伤害 +1' },
    { id: 'b2',  name: '弹跳糖',     faction: 'bubble', rarity: 'rare',     desc: '泡泡碰墙反弹（最多 3 次）' },
    { id: 'b3',  name: '小饼干',     faction: 'bubble', rarity: 'rare',     desc: '泡泡追踪敌人（粉色+绿尾）' },
    { id: 'b4',  name: '辣椒糖',     faction: 'bubble', rarity: 'rare',     desc: '泡泡路径留下火焰（3 秒灼烧）' },
    { id: 'b5',  name: '旋转木马',   faction: 'bubble', rarity: 'epic',     desc: '泡泡绕身一周后发射，射程 +40%' },
    { id: 'b6',  name: '星星糖',     faction: 'bubble', rarity: 'common',   desc: '泡泡命中后分裂成 2 颗小泡' },
    { id: 'b7',  name: '泡泡护盾',   faction: 'bubble', rarity: 'epic',     desc: '4 颗护盾泡抵挡敌弹，每颗挡 2 次，8s 恢复 1 颗' },
    { id: 'b8',  name: '三连糖豆',   faction: 'bubble', rarity: 'rare',     desc: '每次射击扇形射出 3 颗泡泡（±15°）' },
    { id: 'b9',  name: '穿透泡泡',   faction: 'bubble', rarity: 'rare',     desc: '泡泡穿透 3 个敌人，仅撞墙/障碍物才消失' },
    { id: 'b10', name: '爆裂泡泡',   faction: 'bubble', rarity: 'epic',     desc: '泡泡命中或到达终点爆炸，半径 40 范围伤害' },
    { id: 'b11', name: '急速气泡',   faction: 'bubble', rarity: 'common',   desc: '射击间隔缩短 25%，发射口常驻淡蓝光韵' },
    { id: 'b12', name: '泡泡涡旋',   faction: 'bubble', rarity: 'epic',     desc: '泡泡沿螺旋轨迹飞行，覆盖范围大幅提升' },
    // 激光流派（12）：持有任意一件即切换为激光武器（攻击流派，与泡泡互斥）
    { id: 'l1',  name: '蜂蜜滴',     faction: 'laser',  rarity: 'common',   desc: '激光变粗（宽 14）' },
    { id: 'l2',  name: '彩虹泡泡',   faction: 'laser',  rarity: 'rare',     desc: '激光彩虹色，命中减速 30%/1s' },
    { id: 'l3',  name: '小铃铛',     faction: 'laser',  rarity: 'common',   desc: '激光蓄力时间减半' },
    { id: 'l4',  name: '棉花糖翅膀', faction: 'laser',  rarity: 'rare',     desc: '激光路径留下火焰（2 秒）' },
    { id: 'l5',  name: '闪电糖',     faction: 'laser',  rarity: 'epic',     desc: '激光连锁弹射 2 次（60% 伤害）' },
    { id: 'l6',  name: '水晶糖',     faction: 'laser',  rarity: 'epic',     desc: '激光分裂成 3 束（扇形）' },
    { id: 'l7',  name: '棱镜折射',   faction: 'laser',  rarity: 'epic',     desc: '激光撞墙镜面折射一次，带棱镜色散' },
    { id: 'l8',  name: '脉冲激光',   faction: 'laser',  rarity: 'rare',     desc: '激光改为脉冲光弹分段推进（伤害 ×1.5）' },
    { id: 'l9',  name: '双束激光',   faction: 'laser',  rarity: 'rare',     desc: '同时发射两道平行激光，覆盖翻倍' },
    { id: 'l10', name: '消融射线',   faction: 'laser',  rarity: 'epic',     desc: '激光击杀敌人触发 50% 溅射爆炸' },
    { id: 'l11', name: '聚焦透镜',   faction: 'laser',  rarity: 'common',   desc: '激光伤害提升 30%，光束带高亮白核' },
    { id: 'l12', name: '回转扫射',   faction: 'laser',  rarity: 'epic',     desc: '激光沿朝向匀速旋转，形成扇形扫射' },
    // 星光流派（8）
    { id: 's1',  name: '星星碎片',   faction: 'star',   rarity: 'common',   desc: '解锁星光召唤（1.5s 一颗，上限 6）' },
    { id: 's2',  name: '月亮糖',     faction: 'star',   rarity: 'common',   desc: '星星伤害 +1' },
    { id: 's3',  name: '星星棒',     faction: 'star',   rarity: 'rare',     desc: '召唤间隔缩短至 0.8s' },
    { id: 's4',  name: '星星城堡',   faction: 'star',   rarity: 'epic',     desc: '星星共存上限提升至 10' },
    { id: 's5',  name: '魔法星尘',   faction: 'star',   rarity: 'rare',     desc: '星星命中减速 40%/1.5s' },
    { id: 's6',  name: '流星糖',     faction: 'star',   rarity: 'epic',     desc: '星星 3 次攻击后爆炸（范围 60px）' },
    { id: 's7',  name: '守护星',     faction: 'star',   rarity: 'rare',     desc: '星星绕身旋转，自动攻击并挡 3 发敌弹' },
    { id: 's8',  name: '银河糖',     faction: 'star',   rarity: 'legendary', desc: '间隔 0.5s、伤害+2、攻击 4 次' },
    // 奶油召唤流派（4）：辅助流派，不占用攻击位，与星光/泡泡/激光全兼容
    { id: 'c1',  name: '奶油小精灵', faction: 'cream',  rarity: 'common',   desc: '解锁奶油小精灵：自动索敌投掷迷你炸弹（半径 30）' },
    { id: 'c2',  name: '双倍奶油',   faction: 'cream',  rarity: 'rare',     desc: '小精灵炸弹范围 +50%、伤害 +0.5、特效与粒子翻倍' },
    { id: 'c3',  name: '弹跳炸弹',   faction: 'cream',  rarity: 'epic',     desc: '小精灵炸弹落地弹跳 2 次再爆炸，可越过障碍物' },
    { id: 'c4',  name: '奶油流星雨', faction: 'cream',  rarity: 'legendary', desc: '小精灵炸弹爆炸后召唤 3 颗迷你奶油炸弹坠落' }
  ];
  ITEM_DEFS.forEach(function (d) { ItemRegistry.register(d.id, d); });

  /* ---------------- 派生属性：由已持有道具计算 ---------------- */
  function computeStats() {
    const p = state.player;
    const has = function (id) { return p.items.indexOf(id) !== -1; };
    const st = {
      damage: 1, fireCd: CONFIG.FIRE.cd, speed: CONFIG.PLAYER.speed,
      bulletR: CONFIG.FIRE.r, bulletLife: CONFIG.FIRE.life,
      crit: false, bounce: 0, homing: false, trail: false, orbit: false, split: false,
      laserW: 8, laserCharge: 1.0, laserRainbow: false, laserTrail: false,
      laserChain: 0, laserSplit: 0, laserWeapon: false, laserPulse: false, laserRefract: false,
      bubbleShield: false, triple: false,
      orbit: false, orbitSpawnCd: 3,
      creamSummon: false, creamRadius: CONFIG.CREAM.radius, creamDmg: 0,
      bombBounce: 0, creamMeteor: false, attackMode: 'bubble',
      penetrate: 0, burst: false, rapid: false, spiral: false,
      dualBeam: false, melt: false, focus: false, rotary: false,
      starAbility: false, starInterval: 2.5, starCap: 4, starDmgMul: 0.7, starDmgAdd: 0, starMaxAttacks: 3,
      starSlow: false, starExplode: false, starOrbitGuard: false, starPurple: false,
      bulletSpeed: CONFIG.FIRE.speed, magnet: false, invulnExt: 0
    };
    if (has('g1')) st.damage += 1;
    if (has('g2')) { st.speed += 15; st.bulletSpeed *= 1.1; }
    if (has('g9')) { st.speed += 8; st.fireCd *= (1 - 0.5 * 0.15); }
    if (has('g11')) st.magnet = true;
    if (has('g13')) st.invulnExt = 0.3;
    if (has('b1')) { st.bulletR = 14; st.damage += 1; }
    if (has('b2')) st.bounce = 3;
    if (has('b3')) st.homing = true;
    if (has('b4')) st.trail = true;
    // 旋转木马（b5）：常驻环绕泡泡被动系统（普攻不受影响）
    if (has('b5')) st.orbit = true;
    if (has('b5') && has('b11')) st.orbitSpawnCd = 2; // 急速气泡缩短补位间隔
    if (has('b6')) st.split = true;
    if (has('b7')) st.bubbleShield = true;
    if (has('b8')) st.triple = true;
    if (has('b9')) st.penetrate = CONFIG.BUBBLE.pen;
    if (has('b10')) st.burst = true;
    if (has('b11')) st.rapid = true;
    if (has('b12')) st.spiral = true;
    if (has('l1')) st.laserW = 14;
    if (has('l2')) st.laserRainbow = true;
    if (has('l3')) st.laserCharge = 0.5;
    if (has('l4')) st.laserTrail = true;
    if (has('l5')) st.laserChain = 2;
    if (has('l6')) st.laserSplit = 3;
    if (has('l7')) st.laserRefract = true;
    if (has('l8')) st.laserPulse = true;
    if (has('l9')) st.dualBeam = true;
    if (has('l10')) st.melt = true;
    if (has('l11')) st.focus = true;
    if (has('l12')) st.rotary = true;
    // 攻击流派：持有任意激光道具或调试开启 hasLaser 即切换为激光武器
    st.laserWeapon = p.hasLaser || has('l1') || has('l2') || has('l3') ||
      has('l4') || has('l5') || has('l6') || has('l7') || has('l8') ||
      has('l9') || has('l10') || has('l11') || has('l12');
    if (has('b11')) st.fireCd *= CONFIG.BUBBLE.rapidMul;
    // 奶油召唤：辅助流派，不改变主攻击方式
    st.creamSummon = has('c1') || has('c2') || has('c3') || has('c4');
    st.creamDmg = st.damage * CONFIG.CREAM.dmgMul + (has('c2') ? 0.5 : 0);
    if (has('c2')) st.creamRadius = CONFIG.CREAM.radius * 1.5;
    if (has('c3')) st.bombBounce = 2;
    if (has('c4')) st.creamMeteor = true;
    // 攻击模式：仅攻击流派（激光 > 泡泡）
    st.attackMode = st.laserWeapon ? 'laser' : 'bubble';
    if (has('s1')) st.starAbility = true;
    if (has('s2')) st.starDmgAdd += 0.5;
    if (has('s3')) st.starInterval = 1.2;
    if (has('s4')) st.starCap = 8;
    if (has('s5')) st.starSlow = true;
    if (has('s6')) st.starExplode = true;
    if (has('s7')) st.starOrbitGuard = true;
    if (has('s8')) { st.starInterval = 0.5; st.starDmgAdd += 2; st.starMaxAttacks = 4; st.starPurple = true; }
    p._st = st;
    return st;
  }
  const DropSystem = {
    rollChest: function () { return Math.random() < CONFIG.CHEST_CHANCE; },
    spawnChest: function (room, x, y) {
      if (room.chestSpawned) return;
      room.chestSpawned = true;
      let px = x, py = y;
      if (typeof px !== 'number' || typeof py !== 'number') {
        // 随机落点需避开障碍物，最多重试 12 次
        for (let i = 0; i < 12; i++) {
          const cx = room.w / 2 + (Math.random() * 160 - 80);
          const cy = room.h / 2 + (Math.random() * 160 - 80);
          if (!ObstacleSystem.collides(room, cx, cy, 26)) { px = cx; py = cy; break; }
        }
        if (typeof px !== 'number') {
          // 兜底：沿中心十字方向扫描空闲位置
          const cx = room.w / 2, cy = room.h / 2;
          const steps = [0, 40, 80, 120, 160, 200, 240];
          outer:
          for (let i = 0; i < steps.length; i++) {
            const d = steps[i];
            const cands = [[cx + d, cy], [cx - d, cy], [cx, cy + d], [cx, cy - d]];
            for (let j = 0; j < cands.length; j++) {
              if (!ObstacleSystem.collides(room, cands[j][0], cands[j][1], 26)) {
                px = cands[j][0]; py = cands[j][1]; break outer;
              }
            }
          }
        }
      }
      px = Math.max(90, Math.min(room.w - 90, px));
      py = Math.max(90, Math.min(room.h - 90, py));
      room.chest = { x: px, y: py, opened: false };
    }
  };

  /* ---------------- 障碍物系统（岩石） ---------------- */
  function fract(v) { return v - Math.floor(v); }

  const ObstacleSystem = {
    generate: function (room, rooms) {
      const cfg = CONFIG.OBSTACLE;
      const isBoss = room.type === 'boss';
      const count = isBoss
        ? cfg.bossMin + Math.floor(Math.random() * (cfg.bossMax - cfg.bossMin + 1))
        : cfg.monsterMin + Math.floor(Math.random() * (cfg.monsterMax - cfg.monsterMin + 1));
      for (let attempt = 0; attempt < 12; attempt++) {
        const rocks = [];
        let ok = true;
        for (let i = 0; i < count; i++) {
          const rock = this.randomRock(room, rooms, rocks);
          if (!rock) { ok = false; break; }
          rocks.push(rock);
        }
        if (ok && this.checkConnectivity(room, rooms, rocks)) {
          room.obstacles = rocks;
          return rocks;
        }
      }
      // 兜底：取最后一次成功放置的集合（连通性校验极少失败）
      const rocks = [];
      for (let i = 0; i < count; i++) {
        const rock = this.randomRock(room, rooms, rocks);
        if (!rock) break;
        rocks.push(rock);
      }
      room.obstacles = rocks;
      return rocks;
    },

    randomRock: function (room, rooms, rocks) {
      const cfg = CONFIG.OBSTACLE;
      for (let t = 0; t < 40; t++) {
        const x = cfg.wallMargin + Math.random() * (room.w - cfg.wallMargin * 2);
        const y = cfg.wallMargin + Math.random() * (room.h - cfg.wallMargin * 2);
        const r = cfg.minR + Math.random() * (cfg.maxR - cfg.minR);
        if (this.freeSpot(room, rooms, x, y, r, rocks)) return { x: x, y: y, r: r };
      }
      return null;
    },

    freeSpot: function (room, rooms, x, y, r, rocks) {
      const cfg = CONFIG.OBSTACLE;
      const cx = room.w / 2, cy = room.h / 2;
      const doors = neighborsOf(room, rooms);
      const halfW = CONFIG.ROOM.doorW / 2, halfH = CONFIG.ROOM.doorH / 2;
      // 门通道净空（覆盖出生点所在轴线）
      if (doors.up && Math.abs(x - cx) < halfW && y < cfg.doorDepth) return false;
      if (doors.down && Math.abs(x - cx) < halfW && y > room.h - cfg.doorDepth) return false;
      if (doors.left && x < cfg.doorDepth && Math.abs(y - cy) < halfH) return false;
      if (doors.right && x > room.w - cfg.doorDepth && Math.abs(y - cy) < halfH) return false;
      // 四个可能出生点保护
      const spawns = [[150, cy], [room.w - 150, cy], [cx, 150], [cx, room.h - 150]];
      for (let i = 0; i < spawns.length; i++) {
        if (Math.hypot(x - spawns[i][0], y - spawns[i][1]) < r + cfg.spawnKeep) return false;
      }
      // Boss 房：中心洞口/站位与右上宝箱位
      if (room.type === 'boss') {
        if (Math.hypot(x - cx, y - cy) < cfg.centerKeep) return false;
        if (Math.hypot(x - (cx + 130), y - (cy - 90)) < cfg.chestKeep) return false;
      }
      // 障碍间距
      for (let i = 0; i < rocks.length; i++) {
        const o = rocks[i];
        if (Math.hypot(x - o.x, y - o.y) < r + o.r + cfg.spacing) return false;
      }
      return true;
    },

    hitR: function (rock) { return rock.r * CONFIG.OBSTACLE.hitScale; },

    collides: function (room, x, y, radius) {
      const obs = room.obstacles || [];
      for (let i = 0; i < obs.length; i++) {
        if (Math.hypot(x - obs[i].x, y - obs[i].y) < this.hitR(obs[i]) + radius) return true;
      }
      return false;
    },

    // 返回首个碰撞障碍物中心 {x,y}（弹跳糖反弹用），无碰撞返回 null
    hitObstacle: function (room, x, y, radius) {
      const obs = room.obstacles || [];
      for (let i = 0; i < obs.length; i++) {
        if (Math.hypot(x - obs[i].x, y - obs[i].y) < this.hitR(obs[i]) + radius) return obs[i];
      }
      return null;
    },

    checkConnectivity: function (room, rooms, rocks) {
      const cfg = CONFIG.OBSTACLE;
      rocks = rocks || room.obstacles || [];
      rooms = rooms || state.rooms;
      const step = cfg.gridStep;
      const cols = Math.max(1, Math.floor(room.w / step));
      const rows = Math.max(1, Math.floor(room.h / step));
      const self = this;
      const blocked = function (gx, gy) {
        const px = gx * step + step / 2, py = gy * step + step / 2;
        for (let i = 0; i < rocks.length; i++) {
          if (Math.hypot(px - rocks[i].x, py - rocks[i].y) < self.hitR(rocks[i]) + 30) return true;
        }
        return false;
      };
      const id = function (gx, gy) { return gy * cols + gx; };
      const sg = Math.floor((room.w / 2) / step), sr = Math.floor((room.h / 2) / step);
      if (blocked(sg, sr)) return false;
      const seen = {};
      const q = [[sg, sr]];
      seen[id(sg, sr)] = true;
      while (q.length) {
        const cur = q.shift();
        const ds = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let i = 0; i < ds.length; i++) {
          const nx = cur[0] + ds[i][0], ny = cur[1] + ds[i][1];
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          if (blocked(nx, ny) || seen[id(nx, ny)]) continue;
          seen[id(nx, ny)] = true;
          q.push([nx, ny]);
        }
      }
      const cx = room.w / 2, cy = room.h / 2;
      const anchors = [];
      if (neighborsOf(room, rooms).up) anchors.push([cx, 70]);
      if (neighborsOf(room, rooms).down) anchors.push([cx, room.h - 70]);
      if (neighborsOf(room, rooms).left) anchors.push([70, cy]);
      if (neighborsOf(room, rooms).right) anchors.push([room.w - 70, cy]);
      for (let i = 0; i < anchors.length; i++) {
        const gx = Math.floor(anchors[i][0] / step), gy = Math.floor(anchors[i][1] / step);
        if (!seen[id(gx, gy)]) return false;
      }
      return true;
    },

    checkRoomConnectivity: function (room) {
      return this.checkConnectivity(room, state.rooms, room.obstacles || []);
    }
  };

  window.ROGUE = {
    CONFIG: CONFIG,
    TYPE_NAMES: TYPE_NAMES,
    EnemyRegistry: EnemyRegistry,
    ItemRegistry: ItemRegistry,
    DropSystem: DropSystem,
    ObstacleSystem: ObstacleSystem
  };

  /* ---------------- DOM ---------------- */
  const $ = function (id) { return document.getElementById(id); };
  const canvas = $('gameCanvas');
  const ctx = canvas.getContext('2d');
  const playerWrap = $('playerWrap');
  const minimapEl = $('minimap');
  const floorEl = $('floorEl');
  const roomEl = $('roomEl');
  const heartsEl = $('heartsEl');
  const coinsEl = $('coinsEl');
  const itemBar = $('itemBar');
  const itemTip = $('itemTip');
  const restartBtn = $('restartBtn');
  const rulesBtn = $('rulesBtn');
  const touchPad = $('touchPad');

  /* ---------------- 视图状态 ---------------- */
  let W = 0, H = 0;
  let scale = 1, offX = 0, offY = 0;
  let keys = {};
  const moveJoy = { x: 0, y: 0, mag: 0, active: false };
  const aimJoy = { x: 0, y: 0, mag: 0, active: false };
  let lastT = 0;
  let running = false;
  let state = null;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // 防御：极端视口（0/负值）下至少为 1，避免 scale/offX 异常
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.min(W / CONFIG.ROOM.w, H / CONFIG.ROOM.h);
    offX = (W - CONFIG.ROOM.w * scale) / 2;
    offY = (H - CONFIG.ROOM.h * scale) / 2;
    renderMinimap();
  }

  /* ================= 地图生成（BFS 网格扩展） ================= */
  function keyOf(x, y) { return x + ',' + y; }

  function makeRoom(x, y, type) {
    return {
      id: keyOf(x, y), x: x, y: y, type: type,
      w: CONFIG.ROOM.w, h: CONFIG.ROOM.h,
      cleared: false, visited: false,
      bossDefeated: false,
      starterChosen: false,
      chestSpawned: false, chest: null,
      pit: null, seal: null,
      obstacles: [],
      items: []            // 奖励房/商店已生成的道具（入存档）
    };
  }

  function neighborsOf(room, rooms) {
    const out = {};
    DIR_KEYS.forEach(function (dir) {
      const d = DIRS[dir];
      out[dir] = rooms[keyOf(room.x + d[0], room.y + d[1])] || null;
    });
    return out;
  }

  function degreeOf(room, rooms) {
    let n = 0;
    DIR_KEYS.forEach(function (dir) {
      const d = DIRS[dir];
      if (rooms[keyOf(room.x + d[0], room.y + d[1])]) n++;
    });
    return n;
  }

  // 非起始房的死胡同数量（用于放置特殊房间）
  function countLeaves(rooms) {
    let n = 0;
    Object.keys(rooms).forEach(function (id) {
      const r = rooms[id];
      if (r.id !== '0,0' && degreeOf(r, rooms) === 1) n++;
    });
    return n;
  }

  function bfsDist(rooms) {
    const dist = {};
    const start = rooms['0,0'];
    if (!start) return dist;
    dist[start.id] = 0;
    const q = [start.id];
    while (q.length) {
      const id = q.shift();
      const r = rooms[id];
      const nb = neighborsOf(r, rooms);
      DIR_KEYS.forEach(function (dir) {
        const n = nb[dir];
        if (n && dist[n.id] === undefined) {
          dist[n.id] = dist[id] + 1;
          q.push(n.id);
        }
      });
    }
    return dist;
  }

  // 一次随机扩展尝试：从已有房间向外四邻扩展，直到目标数量
  function tryBuild(target) {
    const rooms = {};
    rooms['0,0'] = makeRoom(0, 0, 'start');
    let guard = 0;
    while (Object.keys(rooms).length < target && guard++ < 500) {
      const candidates = [];
      Object.keys(rooms).forEach(function (id) {
        const r = rooms[id];
        DIR_KEYS.forEach(function (dir) {
          const d = DIRS[dir];
          const nx = r.x + d[0], ny = r.y + d[1];
          if (Math.abs(nx) <= CONFIG.GRID_BOUND && Math.abs(ny) <= CONFIG.GRID_BOUND &&
              !rooms[keyOf(nx, ny)]) {
            // extra：新格子除父房间外还邻接几个已有房间（>1 会形成环）
            let extra = 0;
            DIR_KEYS.forEach(function (d2) {
              const dd = DIRS[d2];
              if (rooms[keyOf(nx + dd[0], ny + dd[1])]) extra++;
            });
            candidates.push({ room: r, nx: nx, ny: ny, extra: extra });
          }
        });
      });
      if (!candidates.length) return null;
      // 优先“只与父房间相邻”的格子，形成树形分支（保证充足死胡同、避免环状密集图）
      let pool = candidates.filter(function (c) { return c.extra <= 1; });
      if (!pool.length) pool = candidates;
      const freeByRoom = {};
      pool.forEach(function (c) {
        freeByRoom[c.room.id] = (freeByRoom[c.room.id] || 0) + 1;
      });
      const weighted = pool.map(function (c) {
        return { c: c, w: 1 + (freeByRoom[c.room.id] - 1) * 2 };
      });
      let total = 0;
      weighted.forEach(function (x) { total += x.w; });
      let roll = Math.random() * total;
      let pick = weighted[0].c;
      for (let i = 0; i < weighted.length; i++) {
        roll -= weighted[i].w;
        if (roll <= 0) { pick = weighted[i].c; break; }
      }
      rooms[keyOf(pick.nx, pick.ny)] = makeRoom(pick.nx, pick.ny, 'monster');
    }
    return Object.keys(rooms).length >= CONFIG.ROOMS_MIN ? rooms : null;
  }

  // 兜底：确定性 9 房“十字星”布局，保证 4 个死胡同（仅当随机多次失败时使用）
  function fallbackGrid() {
    const rooms = {};
    const coords = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]];
    coords.forEach(function (c) {
      const r = makeRoom(c[0], c[1], 'monster');
      rooms[r.id] = r;
    });
    rooms['0,0'].type = 'start';
    return rooms;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function assignTypes(rooms) {
    const list = Object.keys(rooms).map(function (id) { return rooms[id]; });
    const dist = bfsDist(rooms);
    // 死胡同按离起始房距离降序：最远者放 Boss
    const leaves = list.filter(function (r) {
      return r.id !== '0,0' && degreeOf(r, rooms) === 1;
    }).sort(function (a, b) {
      return (dist[b.id] - dist[a.id]) || (Math.random() - 0.5);
    });
    const boss = leaves.shift();
    if (boss) boss.type = 'boss';
    const rest = shuffle(leaves);
    ['shop', 'reward'].forEach(function (t) {
      const room = rest.shift();
      if (room) {
        room.type = t;
      } else {
        // 兜底：死胡同不足时取剩余最远房间
        const cands = list.filter(function (r) { return r.type === 'monster'; })
          .sort(function (a, b) {
            return (dist[b.id] - dist[a.id]) || (Math.random() - 0.5);
          });
        if (cands.length) cands[0].type = t;
      }
    });
  }

  function generateFloor() {
    const target = CONFIG.ROOMS_MIN + (Math.random() < 0.5 ? 0 : 1);
    let rooms = null;
    for (let i = 0; i < 30; i++) {
      rooms = tryBuild(target);
      if (rooms && countLeaves(rooms) >= CONFIG.MIN_LEAVES) break;
    }
    if (!rooms || countLeaves(rooms) < CONFIG.MIN_LEAVES) rooms = fallbackGrid();
    assignTypes(rooms);
    // 障碍物：仅怪物房 / Boss 房生成
    Object.keys(rooms).forEach(function (id) {
      const r = rooms[id];
      if (r.type === 'monster' || r.type === 'boss') {
        ObstacleSystem.generate(r, rooms);
      }
    });
    return rooms;
  }

  /* ================= 存档（localStorage） ================= */
  function save() {
    if (!state) return;
    try {
      const data = {
        version: 1,
        floor: state.floor,
        currentRoomId: state.currentRoomId,
        rooms: Object.keys(state.rooms).map(function (id) {
          const r = state.rooms[id];
          return {
            id: r.id, x: r.x, y: r.y, type: r.type,
            cleared: r.cleared, visited: r.visited,
            bossDefeated: r.bossDefeated,
            starterChosen: !!r.starterChosen,
            chestSpawned: r.chestSpawned, chest: r.chest,
            pit: r.pit, seal: r.seal, obstacles: r.obstacles || [],
            items: r.items || []
          };
        }),
        player: {
          hp: state.player.hp, maxHp: state.player.maxHp,
          coins: state.player.coins, items: state.player.items.slice(),
          shield: state.player.shield, factionLock: state.player.factionLock,
          hasLaser: state.player.hasLaser, wishBonus: state.player.wishBonus,
          bandaidRooms: state.player.bandaidRooms, sunRooms: state.player.sunRooms,
          yawnSlow: state.player.yawnSlow || 0, yawnT: state.player.yawnT || 0,
          god: !!state.player.god,
          starterUnlocked: !!state.player.starterUnlocked,
          x: state.player.x, y: state.player.y
        },
        explored: state.explored.slice(),
        completed: false
      };
      localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(data));
    } catch (e) { /* 隐私模式等场景静默失败 */ }
  }

  function clearSave() {
    try { localStorage.removeItem(CONFIG.SAVE_KEY); } catch (e) { /* ignore */ }
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(CONFIG.SAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || d.version !== 1 || !Array.isArray(d.rooms) || d.rooms.length < 4) return null;
      return d;
    } catch (e) { return null; }
  }

  function applySave(d) {
    const rooms = {};
    d.rooms.forEach(function (r) {
      let chest = r.chest || null;
      // 存档兼容：旧存档宝箱与洞口重叠时，自动迁移到中心右上固定位
      if (chest && r.pit && Math.hypot(chest.x - r.pit.x, chest.y - r.pit.y) < 90) {
        chest = { x: CONFIG.ROOM.w / 2 + 130, y: CONFIG.ROOM.h / 2 - 90, opened: !!chest.opened };
      }
      rooms[r.id] = {
        id: r.id, x: r.x, y: r.y, type: r.type || 'monster',
        w: CONFIG.ROOM.w, h: CONFIG.ROOM.h,
        cleared: !!r.cleared, visited: !!r.visited,
        bossDefeated: !!r.bossDefeated,
        starterChosen: !!r.starterChosen,
        chestSpawned: !!r.chestSpawned, chest: chest,
        pit: r.pit || null, seal: r.seal || null,
        obstacles: Array.isArray(r.obstacles) ? r.obstacles : [],
        items: Array.isArray(r.items) ? r.items : []
      };
    });
    // 旧存档兼容：缺失障碍物的怪物房/Boss 房自动生成
    Object.keys(rooms).forEach(function (id) {
      const r = rooms[id];
      if ((r.type === 'monster' || r.type === 'boss') && !r.obstacles.length) {
        ObstacleSystem.generate(r, rooms);
      }
    });
    state = {
      floor: d.floor || 0,
      rooms: rooms,
      currentRoomId: rooms[d.currentRoomId] ? d.currentRoomId : '0,0',
      player: {
        hp: 0, maxHp: 0,
        coins: d.player.coins || 0,
        items: Array.isArray(d.player.items) ? d.player.items.slice() : [],
        shield: Math.max(0, d.player.shield || 0),
        // 旧版星光/奶油锁语义归一：均为辅助流派，不产生攻击流派锁
        factionLock: (d.player.factionLock === 'star' || d.player.factionLock === 'cream') ?
          null : (d.player.factionLock || null),
        hasLaser: !!d.player.hasLaser,
        wishBonus: d.player.wishBonus || 0,
        bandaidRooms: d.player.bandaidRooms || 0,
        sunRooms: d.player.sunRooms || 0,
        rainbowUsed: false,
        yawnSlow: d.player.yawnSlow || 0, yawnT: d.player.yawnT || 0,
        god: !!d.player.god,
        starterUnlocked: !!d.player.starterUnlocked,
        x: d.player.x, y: d.player.y
      },
      explored: Array.isArray(d.explored) ? d.explored.slice() : [],
      bullets: [], particles: [], time: 0, shotCd: 0, transitionCd: 0, ended: false,
      heldFire: [], invuln: 0, knockX: 0, knockY: 0, slowT: 0, rt: newRuntime(),
      hurtShakeT: 0, vignetteT: 0, hurtCount: 0, bossWarnedId: null
    };
    const p = state.player;
    // 旧存档血量迁移：半心模型 {red,maxRed} → 数值 {hp,maxHp}（6 半心 = 100）
    if (typeof d.player.red === 'number') {
      p.maxHp = Math.max(1, Math.round((d.player.maxRed || 6) / 6 * 100));
      p.hp = Math.min(p.maxHp, Math.round((d.player.red || 0) / 6 * 100));
    } else {
      const oldHp = Math.max(0, Math.round(d.player.hp || 0));
      let oldMax = Math.max(1, Math.round(d.player.maxHp || 1));
      let hpNum = oldHp;
      // 旧数值型 maxHp ≤ 10 视为心数，按 ×20 换算
      if (oldMax <= 10) { hpNum = Math.round(oldHp * 20); oldMax = oldMax * 20; }
      p.maxHp = Math.max(1, oldMax);
      p.hp = Math.min(p.maxHp, hpNum);
    }
    computeStats();
    if (typeof p.x !== 'number') p.x = CONFIG.ROOM.w / 2;
    if (typeof p.y !== 'number') p.y = CONFIG.ROOM.h / 2;
  }

  /* ================= 运行状态 ================= */
  function currentRoom() {
    return state ? state.rooms[state.currentRoomId] : null;
  }

  function isExplored(id) {
    return state.explored.indexOf(id) !== -1;
  }

  function markVisited(room) {
    room.visited = true;
    if (!isExplored(room.id)) state.explored.push(room.id);
  }

  function roomDoorsLocked(room) {
    return LOCKABLE[room.type] && !room.cleared;
  }

  /* ---------------- 怪物运行时（每房间瞬态） ---------------- */
  function newRuntime() {
    return {
      monsters: [], pickups: [], enemyBullets: [], lasers: [], stains: [], trailT: 0,
      items: [], flames: [], stars: [], starBolts: [], beams: [], lightnings: [],
      laserPhase: 'idle', laserT: 0, laserAim: 0, laserBase: 0, starSummonT: 0, dmgTexts: [], halos: [],
      bombs: [], shieldBubbles: [], pulseBolts: [], creamFalls: [], creamFairy: null,
      bombCd: 0, pulseCd: 0, shieldRegenT: 0,
      bosses: [], bossFx: [], bossSpawnT: 0,
      orbitBubbles: [], orbitSpawnT: 0, wavePending: 0
    };
  }

  function unlockedMonsterTypes() {
    return Object.keys(CONFIG.MONSTERS).filter(function (t) {
      return CONFIG.MONSTERS[t].unlockFloor <= state.floor;
    });
  }

  function weightedPick(pool) {
    const total = pool.reduce(function (s, t) { return s + CONFIG.MONSTERS[t].weight; }, 0);
    let roll = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= CONFIG.MONSTERS[pool[i]].weight;
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  function nearDoorZone(room, x, y) {
    const cx = room.w / 2, cy = room.h / 2;
    const doors = neighborsOf(room, state.rooms);
    const halfW = CONFIG.ROOM.doorW / 2, halfH = CONFIG.ROOM.doorH / 2;
    if (doors.up && Math.abs(x - cx) < halfW && y < 110) return true;
    if (doors.down && Math.abs(x - cx) < halfW && y > room.h - 110) return true;
    if (doors.left && x < 110 && Math.abs(y - cy) < halfH) return true;
    if (doors.right && x > room.w - 110 && Math.abs(y - cy) < halfH) return true;
    return false;
  }

  function monsterSpawnPos(room) {
    const p = state.player;
    for (let t = 0; t < 40; t++) {
      const x = 70 + Math.random() * (room.w - 140);
      const y = 70 + Math.random() * (room.h - 140);
      if (ObstacleSystem.collides(room, x, y, 24)) continue;
      if (Math.hypot(x - p.x, y - p.y) < 180) continue;   // 远离玩家出生点
      if (nearDoorZone(room, x, y)) continue;
      return { x: x, y: y };
    }
    return { x: room.w / 2, y: room.h / 2 + 80 };
  }

  function makeMonster(type, elite, x, y) {
    const def = CONFIG.MONSTERS[type];
    const tune = CONFIG.FLOOR_MONSTER_TUNE[state.floor] || {};
    const m = {
      type: type, elite: elite, x: x, y: y,
      hp: def.hp, maxHp: def.hp, size: def.size, speed: def.speed,
      contactDmg: def.contactDmg, hitFlash: 0, burnCd: 0, t: 0,
      color: elite ? def.eliteColor : def.color,
      state: null, stateT: 0, vx: 0, vy: 0, face: 1, swingT: -1
    };
    if (elite) {
      m.hp = Math.round(def.hp * 1.8); m.maxHp = m.hp;
      m.size = Math.round(def.size * 1.12);
      m.speed = Math.round(def.speed * 1.1);
      if (type === 'sleep') {
        // 深眠云：减速翻倍、射速 -50%、HP 翻倍
        m.hp = 24; m.maxHp = 24;
        m.yawnSlow = 40; m.yawnCap = 70; m.auraFireMul = 0.5;
      }
    }
    // 关卡难度曲线：层数加成叠乘在精英倍率之上
    if (tune.hpMul) { m.hp = Math.round(m.hp * tune.hpMul); m.maxHp = m.hp; }
    if (tune.speedMul) m.speed = Math.round(m.speed * tune.speedMul);
    if (tune.dmgMul) m.contactDmg = Math.round(m.contactDmg * tune.dmgMul);
    if (tune.armor && Math.random() < 0.5) m.armor = true; // 第 5 关：部分怪护甲（首段伤害 -1）
    if (tune.dashBoost && type === 'rolling') m.speed = Math.round(m.speed * tune.dashBoost);
    if (type === 'bubble') {
      m.dir = Math.random() * Math.PI * 2;
      m.turnT = def.turnInterval * (0.6 + Math.random() * 0.8);
    } else if (type === 'jump') {
      m.phase = 'stand'; m.stateT = 0.2 + Math.random() * 0.5;
    } else if (type === 'sneeze') {
      m.phase = 'drift'; m.stateT = def.dashCdMin + Math.random() * (def.dashCdMax - def.dashCdMin);
      m.driftA = Math.random() * Math.PI * 2;
    } else if (type === 'lantern') {
      m.phase = 'idle'; m.stateT = 1 + Math.random() * 2;
    } else if (type === 'knight') {
      m.candyT = 1 + Math.random() * 1.2;
    } else if (type === 'sleep') {
      m.wob = Math.random() * 6;
      m.yawnT = 1 + Math.random() * 2;
      m.yawnSlow = def.yawnSlow;
      m.yawnCap = def.yawnCap;
      m.auraFireMul = def.auraFireMul;
    }
    return m;
  }

  function spawnMonsters(room) {
    const rt = state.rt;
    rt.monsters = [];
    if (room.type !== 'monster' || room.cleared) return;
    const tune = CONFIG.FLOOR_MONSTER_TUNE[state.floor] || {};
    const eliteChance = tune.eliteChance || CONFIG.ELITE_CHANCE;
    const addOne = function (type, elite) {
      const pos = monsterSpawnPos(room);
      if (!pos) return;
      rt.monsters.push(makeMonster(
        type,
        elite === undefined ? Math.random() < eliteChance : elite,
        pos.x, pos.y
      ));
    };
    // 第 6 关专属混合：1~2 瞌睡云 + 2~3 高级怪
    if (state.floor === CONFIG.FLOORS - 1) {
      const sleepN = 1 + Math.floor(Math.random() * 2);
      const mix = ['knight', 'rolling', 'sneeze'];
      const mixN = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < sleepN; i++) addOne('sleep');
      for (let i = 0; i < mixN; i++) addOne(mix[Math.floor(Math.random() * mix.length)]);
      if (tune.waves) rt.wavePending = tune.waves; // 第 6 关：首波清空后刷第二波合围
      return;
    }
    const pool = unlockedMonsterTypes();
    if (!pool.length) return;
    const base = (CONFIG.MONSTER_COUNT[state.floor] || 3) + (tune.countAdd || 0);
    const total = base + 1; // 额外随机混入 1 只已解锁怪物
    for (let i = 0; i < total; i++) {
      addOne(i < base ? weightedPick(pool) : pool[Math.floor(Math.random() * pool.length)]);
    }
    // 第 3 关：少量远程投掷小怪（knight 提前混入解锁池）
    if (tune.extraKnight && Math.random() < tune.extraKnight) addOne('knight');
  }

  /* ---------------- 道具：生成 / 拾取 ---------------- */
  function ensureRoomItems(room) {
    if (room.items && room.items.length) return;
    if (room.type === 'reward') {
      // 奖励房：单随机道具（开局二选一已迁移至出生起始房弹窗）
      const id = ItemRegistry.rollItem();
      if (id) {
        room.items = [{ id: id, x: room.w / 2, y: room.h / 2 - 40, price: 0, free: true }];
      }
    } else if (room.type === 'shop') {
      // 保底组合：1 普通 + 1 稀有 + 1 史诗（稀有度池耗尽时回退任意未持有）
      const list = [];
      const slots = ['common', 'rare', 'epic'];
      const pickW = function (cands) {
        if (!cands.length) return null;
        const base = { common: 5, rare: 3, epic: 2, legendary: 1 };
        const total = cands.reduce(function (s, cid) {
          return s + base[ItemRegistry.get(cid).rarity] * ItemRegistry.factionMul(cid);
        }, 0);
        let roll = Math.random() * total;
        for (let i = 0; i < cands.length; i++) {
          roll -= base[ItemRegistry.get(cands[i]).rarity] * ItemRegistry.factionMul(cands[i]);
          if (roll <= 0) return cands[i];
        }
        return cands[cands.length - 1];
      };
      slots.forEach(function (rar, i) {
        let id = null;
        const cands = ItemRegistry.eligiblePool().filter(function (cid) {
          return ItemRegistry.get(cid).rarity === rar;
        });
        id = pickW(cands);
        if (!id) {
          const fallback = ItemRegistry.eligiblePool().filter(function (cid) {
            return list.every(function (it) { return it.id !== cid; });
          });
          id = pickW(fallback);
        }
        if (id) {
          list.push({
            id: id, x: room.w / 2 - 130 + i * 130, y: room.h / 2 + 10,
            price: ItemRegistry.priceOf(id), free: false
          });
        }
      });
      room.items = list;
    }
  }

  function acquireItem(id) {
    const def = ItemRegistry.get(id);
    const p = state.player;
    if (!def || p.items.indexOf(id) !== -1) return false;
    p.items.push(id);
    // 攻击流派锁：仅泡泡/激光道具设置；星光/奶油为辅助流派永不设置锁
    if ((def.faction === 'bubble' || def.faction === 'laser') && !p.factionLock) {
      p.factionLock = def.faction;
    }
    if (id === 'g8') {
      // 创可贴糖：生命上限 +20 并回复等量生命
      p.maxHp += 20;
      p.hp = Math.min(p.maxHp, p.hp + 20);
    }
    computeStats();
    // 拾取仪式感：光晕扩散 1s
    state.rt.halos.push({ x: p.x, y: p.y, r: 28, t: 0, life: 1, color: itemColor(id) });
    GC.playWin();
    GC.toast('获得道具：' + def.name, 'good');
    updateHud();
    renderItemBar();
    updatePlayerDecor();
    save();
    return true;
  }

  function spawnWorldItem(room, id, x, y, price, free) {
    state.rt.items.push({ id: id, x: x, y: y, price: price, free: free });
  }

  // E 键：拾取/购买范围内最近的道具
  function tryPickupItem() {
    const rt = state.rt;
    const p = state.player;
    let best = null, bestD = CONFIG.PLAYER.r + 26;
    rt.items.forEach(function (it) {
      const d = Math.hypot(p.x - it.x, p.y - it.y);
      if (d < bestD) { bestD = d; best = it; }
    });
    if (!best) return;
    if (best.free) {
      if (acquireItem(best.id)) {
        rt.items.splice(rt.items.indexOf(best), 1);
        // 开局台座互斥：拾取一个后销毁另一个并锁定流派
        if (best.starter) {
          for (let i = rt.items.length - 1; i >= 0; i--) {
            if (rt.items[i].starter && rt.items[i].id !== best.id) rt.items.splice(i, 1);
          }
          recordStarterChoice(best.id);
        }
      }
    } else if (p.coins >= best.price) {
      p.coins -= best.price;
      if (acquireItem(best.id)) rt.items.splice(rt.items.indexOf(best), 1);
      updateHud();
    } else {
      GC.toast('金币不足，还差 ' + (best.price - p.coins), 'bad');
    }
  }

  /* ================= 开局流派选择（出生起始房实体台座） ================= */
  function hasAttackItem() {
    return state.player.items.some(function (id) {
      const d = ItemRegistry.get(id);
      return d && (d.faction === 'bubble' || d.faction === 'laser');
    });
  }

  function loadStarterMeta() {
    try {
      const raw = localStorage.getItem(CONFIG.SAVE_KEY + '_meta');
      if (!raw) return null;
      const m = JSON.parse(raw);
      return { starterUnlocked: !!m.starterUnlocked, lastAttackFaction: m.lastAttackFaction || null };
    } catch (e) { return null; }
  }

  function saveStarterMeta() {
    try {
      localStorage.setItem(CONFIG.SAVE_KEY + '_meta', JSON.stringify({
        starterUnlocked: !!(state && state.player.starterUnlocked),
        lastAttackFaction: state ? (state.player.factionLock || null) : null
      }));
    } catch (e) { /* ignore */ }
  }

  // 开局加载直接绑定：起始房生成两个互斥台座（自选流派模式不摆台座）
  function setupStarterPedestals() {
    if (!state || state.floor !== 0) return;
    const room = currentRoom();
    if (!room || room.type !== 'start' || room.starterChosen) return;
    if (hasAttackItem()) return;
    const meta = loadStarterMeta();
    if (meta && meta.starterUnlocked && meta.lastAttackFaction) {
      // 自选流派特权：直接锁定上次流派，不摆放台座
      const id = meta.lastAttackFaction === 'laser' ? 'l1' : 'b1';
      if (acquireItem(id)) {
        room.starterChosen = true;
        GC.toast('自选流派：已锁定' + (id === 'l1' ? '激光' : '泡泡') + '流派', 'good');
      }
      return;
    }
    const p = state.player;
    state.rt.items.push(
      { id: 'b1', x: p.x - 90, y: p.y + 70, price: 0, free: true, starter: true },
      { id: 'l1', x: p.x + 90, y: p.y + 70, price: 0, free: true, starter: true }
    );
  }

  function recordStarterChoice(id) {
    const room = currentRoom();
    if (room) room.starterChosen = true;
    saveStarterMeta();
    save();
  }

  function updateItemTip() {
    if (!state || !itemTip) return;
    const rt = state.rt;
    const p = state.player;
    let best = null, bestD = CONFIG.PLAYER.r + 26;
    rt.items.forEach(function (it) {
      const d = Math.hypot(p.x - it.x, p.y - it.y);
      if (d < bestD) { bestD = d; best = it; }
    });
    if (!best) { itemTip.hidden = true; return; }
    const def = ItemRegistry.get(best.id);
    const factionName = def.faction === 'star' || def.faction === 'cream'
      ? '辅助·' + ({ star: '星光', cream: '奶油' }[def.faction])
      : ({ common: '通用', bubble: '泡泡', laser: '激光' }[def.faction] || def.faction);
    const sx = offX + best.x * scale;
    const sy = offY + best.y * scale;
    itemTip.hidden = false;
    itemTip.style.left = (sx - 76) + 'px';
    itemTip.style.top = (sy - 54) + 'px';
    itemTip.innerHTML = '<b>' + def.name + '</b> <i>[' + factionName + ']</i><br>' + def.desc +
      (best.price ? '<br>价格 ' + best.price + ' 金币 · 按 E 购买' : '<br>按 E 拾取');
  }

  function updatePlayerDecor() {
    const p = state.player;
    // 常驻装饰：光环 / 环绕 / 头顶图标
    if (!playerWrap.querySelectorAll) return;
    const old = playerWrap.querySelectorAll('.deco');
    for (let i = 0; i < old.length; i++) old[i].remove();
    const deco = computeDeco();
    deco.rings.slice(0, 5).forEach(function (color, i) {
      const el = document.createElement('div');
      el.className = 'deco deco-ring';
      el.style.borderColor = color;
      el.style.width = (40 + i * 7) + 'px';
      el.style.height = (40 + i * 7) + 'px';
      playerWrap.appendChild(el);
    });
    deco.orbs.slice(0, 10).forEach(function (o) {
      const el = document.createElement('div');
      el.className = 'deco deco-orb ' + o.kind;
      el.style.background = o.color;
      playerWrap.appendChild(el);
    });
    deco.heads.slice(0, 3).forEach(function (h) {
      const el = document.createElement('div');
      el.className = 'deco deco-head ' + h.kind;
      el.style.background = h.color;
      playerWrap.appendChild(el);
    });
    if (deco.glow) playerWrap.classList.add('glow');
    else playerWrap.classList.remove('glow');
  }

  // 由已持有道具计算常驻装饰
  function computeDeco() {
    const p = state.player;
    const has = function (id) { return p.items.indexOf(id) !== -1; };
    const deco = { rings: [], orbs: [], heads: [], glow: false };
    // 属性光环：伤害红 / 移速绿 / 射速黄 / 生命上限绿 / 无敌银
    [['g1', '#ff6f91'], ['g2', '#6fae4f'], ['g9', '#f2d94e'],
     ['g8', '#7fc97f'], ['g13', '#d5d5d5']].forEach(function (d) {
      if (has(d[0])) deco.rings.push(d[1]);
    });
    // 泡泡流派：每件 1 颗对应色小泡泡环绕
    ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9', 'b10', 'b11', 'b12'].forEach(function (id) {
      if (has(id)) deco.orbs.push({ color: itemColor(id), kind: 'bubble' });
    });
    // 急速气泡：淡蓝常驻光环
    if (has('b11')) deco.rings.push('#b8e0ff');
    // 奶油流派：每件 1 颗奶油色环绕
    ['c1', 'c2', 'c3', 'c4'].forEach(function (id) {
      if (has(id)) deco.orbs.push({ color: itemColor(id), kind: 'bubble' });
    });
    // 星光流派：每件 1 颗星星环绕
    ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'].forEach(function (id) {
      if (has(id)) deco.orbs.push({ color: itemColor(id), kind: 'star' });
    });
    // 功能类头顶/身侧
    if (has('g11')) deco.heads.push({ kind: 'bow', color: '#ffb6c1' });
    // 激光流派光泽
    deco.glow = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10', 'l11', 'l12']
      .some(function (id) { return has(id); });
    return deco;
  }

  // 房间怪物全部清除：解锁房门 + 概率宝箱
  function onRoomCleared(room) {
    if (room.type !== 'monster' || room.cleared) return;
    room.cleared = true;
    const p = state.player;
    GC.playWin();
    GC.toast('怪物清空！门锁已开启', 'good');
    burst(room.w / 2, room.h / 2, '#4a90e2', 18);
    if (!room.chestSpawned && DropSystem.rollChest()) {
      DropSystem.spawnChest(room);
    }
    updateHud();
    updateAll();
  }

  function freshRun() {
    const meta = loadStarterMeta();
    state = {
      floor: 0,
      rooms: generateFloor(),
      currentRoomId: '0,0',
      player: {
        hp: 100, maxHp: 100,
        coins: 0, items: [],
        shield: 0, factionLock: null, hasLaser: false,
        wishBonus: 0, bandaidRooms: 0, sunRooms: 0, rainbowUsed: false,
        yawnSlow: 0, yawnT: 0,
        starterUnlocked: !!(meta && meta.starterUnlocked),
        god: false,
        x: CONFIG.ROOM.w / 2, y: CONFIG.ROOM.h / 2
      },
      explored: [],
      bullets: [], particles: [], time: 0, shotCd: 0, transitionCd: 0, ended: false,
      heldFire: [], invuln: 0, knockX: 0, knockY: 0, slowT: 0, rt: newRuntime(),
      hurtShakeT: 0, vignetteT: 0, hurtCount: 0, bossWarnedId: null
    };
    markVisited(state.rooms['0,0']);
    computeStats();
  }

  function newRun() {
    freshRun();
    setupStarterPedestals();
    updateAll();
    showRoomBanner('第 1 层 · 起始房');
    GC.toast('新的冒险开始啦！WASD 移动，方向键射击', 'good');
  }

  function enterRoom(roomId, fromDir, opts) {
    opts = opts || {};
    const room = state.rooms[roomId];
    if (!room) return;
    const prev = currentRoom();
    state.currentRoomId = roomId;
    state.bullets = [];
    state.rt = newRuntime();
    state.bossWarnedId = null; // 切房重置 Boss 警戒提示去重
    const p = state.player;
    // 出生点落在入口门内侧、向房间中心偏移 150px（门区深度 32px）
    if (fromDir === 'right') { p.x = 150; p.y = CONFIG.ROOM.h / 2; }
    else if (fromDir === 'left') { p.x = CONFIG.ROOM.w - 150; p.y = CONFIG.ROOM.h / 2; }
    else if (fromDir === 'up') { p.x = CONFIG.ROOM.w / 2; p.y = CONFIG.ROOM.h - 150; }
    else if (fromDir === 'down') { p.x = CONFIG.ROOM.w / 2; p.y = 150; }
    else { p.x = CONFIG.ROOM.w / 2; p.y = CONFIG.ROOM.h / 2; }
    if (fromDir) state.transitionCd = CONFIG.TRANSITION_CD;
    markVisited(room);
    spawnMonsters(room);
    ensureRoomItems(room);
    state.rt.items = room.items; // 世界道具与房间持久数据共享同一数组
    if (!opts.silent) {
      roomFlash();
      showRoomBanner(TYPE_NAMES[room.type]);
      if (prev && prev.id !== roomId) GC.playClick();
    }
    // 出生起始房：兜底补生成流派台座（防止中途返回丢失）
    setupStarterPedestals();
    updateAll();
  }

  function nextFloor() {
    if (state.floor >= CONFIG.FLOORS - 1) return;
    state.floor++;
    state.rooms = generateFloor();
    state.currentRoomId = '0,0';
    state.explored = [];
    state.bullets = [];
    state.rt = newRuntime();
    state.player.rainbowUsed = false; // 彩虹糖每关首次受伤保护重置
    const p = state.player;
    p.x = CONFIG.ROOM.w / 2;
    p.y = CONFIG.ROOM.h / 2;
    markVisited(state.rooms['0,0']);
    GC.toast('进入第 ' + (state.floor + 1) + ' 层！', 'good');
    roomFlash();
    showRoomBanner('第 ' + (state.floor + 1) + ' 层' +
      (CONFIG.FLOOR_NAMES[state.floor] ? ' · ' + CONFIG.FLOOR_NAMES[state.floor] : '') +
      ' · ' + TYPE_NAMES.start);
    updateAll();
  }

  function clearMonsters() {
    const room = currentRoom();
    if (!room || room.type !== 'monster' || room.cleared) return;
    state.rt.monsters = [];
    onRoomCleared(room);
  }

  function defeatBoss() {
    const room = currentRoom();
    if (!room || room.type !== 'boss' || room.bossDefeated) return;
    room.bossDefeated = true;
    room.cleared = true;
    GC.playWin();
    GC.toast('Boss 已击败！', 'good');
    burst(CONFIG.ROOM.w / 2, CONFIG.ROOM.h / 2, '#9b59b6', 26);
    // Boss 奖励：固定掉落 1 件稀有/史诗流派专属道具（攻击/辅助流派，不含通用）
    const cands = ItemRegistry.eligiblePool().filter(function (id) {
      const d = ItemRegistry.get(id);
      return d.faction !== 'common' &&
        (d.rarity === 'rare' || d.rarity === 'epic' || d.rarity === 'legendary');
    });
    const fallback = ItemRegistry.eligiblePool().filter(function (id) {
      return ItemRegistry.get(id).faction !== 'common';
    });
    const rewardId = cands.length
      ? cands[Math.floor(Math.random() * cands.length)]
      : (fallback.length ? fallback[Math.floor(Math.random() * fallback.length)] : null);
    if (rewardId) {
      spawnWorldItem(room, rewardId, CONFIG.ROOM.w / 2 + 130, CONFIG.ROOM.h / 2 - 90, 0, true);
      GC.toast('掉落流派道具：' + ItemRegistry.get(rewardId).name, 'good');
    }
    if (state.floor >= CONFIG.FLOORS - 1) {
      // 第 5 关：中心掉落封印碎片，不再生成洞口
      room.seal = { x: CONFIG.ROOM.w / 2, y: CONFIG.ROOM.h / 2 };
      // 通关最终 Boss：解锁永久自选开局流派特权
      state.player.starterUnlocked = true;
      saveStarterMeta();
      GC.toast('已通关！解锁永久自选开局流派特权', 'good');
      GC.toast('封印碎片出现了！', 'good');
    } else {
      room.pit = { x: CONFIG.ROOM.w / 2, y: CONFIG.ROOM.h / 2 };
    }
    updateAll();
  }

  function openChest(room) {
    if (!room.chest || room.chest.opened) return;
    room.chest.opened = true;
    GC.playClick();
    // 宝箱 100% 产出 1 个未持有道具（不再掉落金币/回血）
    const id = ItemRegistry.rollItem();
    if (id) {
      spawnWorldItem(room, id, room.chest.x, room.chest.y - 24, 0, true);
      GC.toast('宝箱开出了道具！', 'good');
    } else {
      GC.toast('宝箱：道具池已空', 'good');
    }
    updateAll();
  }

  function onWin() {
    if (state.ended) return;
    state.ended = true;
    running = false;
    GC.showDialogue(DIALOGUES.win, function () {
      GC.addFragment('seal_roguelike');
      clearSave();
      GC.goToPage('../../hall.html', false);
    });
  }

  /* ================= 更新 ================= */
  function fireBullet(dirCode) {
    if (!state || state.ended || !running) return;
    const dirs = {
      ArrowUp: [0, -1], ArrowDown: [0, 1],
      ArrowLeft: [-1, 0], ArrowRight: [1, 0]
    };
    const d = dirs[dirCode];
    if (!d) return;
    const p = state.player;
    const st = p._st || computeStats();
    const aim = Math.atan2(d[1], d[0]);
    // 泡泡流派配色：b4 红 > b3 粉 > b2 橙 > 默认蓝
    let bulletColor = null;
    if (p.items.indexOf('b4') !== -1) bulletColor = '#ff6f61';
    else if (p.items.indexOf('b3') !== -1) bulletColor = '#ff8fb8';
    else if (p.items.indexOf('b2') !== -1) bulletColor = '#f2a03c';
    // 三连糖豆：一次扇形射出 3 颗（±15°），全部继承泡泡修饰
    const spawn = function (aimA, dx, dy) {
      state.bullets.push({
        x: p.x, y: p.y,
        vx: dx * st.bulletSpeed, vy: dy * st.bulletSpeed,
        life: st.bulletLife, r: st.bulletR, dmg: st.damage,
        crit: st.crit && Math.random() < 0.2,
        bounces: 0, orbit: false, aim: aimA, t: 0, color: bulletColor, star: false,
        canSplit: !!st.split, trailT: 0,
        pen: st.penetrate, hitIds: null, burst: !!st.burst, spiral: !!st.spiral, burned: []
      });
    };
    spawn(aim, d[0], d[1]);
    if (st.triple) {
      spawn(aim - 0.26, Math.cos(aim - 0.26), Math.sin(aim - 0.26));
      spawn(aim + 0.26, Math.cos(aim + 0.26), Math.sin(aim + 0.26));
    }
    GC.playClick();
  }

  /* ---------------- 血量与受伤 ---------------- */
  function heartsFlash() {
    heartsEl.classList.add('flash');
    setTimeout(function () { heartsEl.classList.remove('flash'); }, 320);
  }

  /* ================= 受击反馈层（泛红遮罩 / 血量条 / 音效） ================= */
  let hurtVignetteEl = null;

  function ensureHurtLayers() {
    if (!document.body || !document.createElement) return;
    if (!hurtVignetteEl) {
      hurtVignetteEl = document.createElement('div');
      hurtVignetteEl.style.cssText =
        'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:8000;' +
        'box-shadow:inset 0 0 90px 36px rgba(255,45,45,0.55);opacity:0;';
      document.body.appendChild(hurtVignetteEl);
    }
  }

  // 泛红遮罩：受击叠加 0.25s 衰减，血量越低底色越重
  function updateHurtVignette(dt) {
    if (!hurtVignetteEl || !state) return;
    const p = state.player;
    state.vignetteT = Math.max(0, (state.vignetteT || 0) - dt);
    const lowBase = Math.max(0, (1 - p.hp / Math.max(1, p.maxHp)) * 0.22);
    const spike = state.vignetteT > 0 ? 0.55 * Math.min(1, state.vignetteT / 0.25) : 0;
    hurtVignetteEl.style.opacity = String(Math.min(0.85, lowBase + spike));
  }

  // 分层受击音效：WebAudio 合成，缺失/异常静默降级
  function playHurtSound(heavy) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const t0 = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.connect(gain);
      gain.connect(ac.destination);
      if (heavy) {
        // 重击/连续掉血：低沉警示音
        osc.type = 'square';
        osc.frequency.setValueAtTime(220, t0);
        osc.frequency.exponentialRampToValueAtTime(110, t0 + 0.18);
        gain.gain.setValueAtTime(0.18, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      } else {
        // 轻伤：短促清脆啵音
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, t0);
        osc.frequency.exponentialRampToValueAtTime(180, t0 + 0.08);
        gain.gain.setValueAtTime(0.12, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1);
      }
      osc.start(t0);
      osc.stop(t0 + (heavy ? 0.25 : 0.12));
    } catch (e) { /* 无音频环境静默 */ }
  }

  // 复用 ./audio/ 现有资源（click/whirl/hit/action/turn/win），缺失/未激活静默降级
  function sfx(name) {
    try {
      if (GC && GC.playSfx) GC.playSfx(name);
    } catch (e) { /* 静默 */ }
  }

  // 短促上滑"啵"音（击杀小怪/格挡反馈）
  function playPopSound() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const t0 = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, t0);
      osc.frequency.exponentialRampToValueAtTime(980, t0 + 0.06);
      gain.gain.setValueAtTime(0.1, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.1);
    } catch (e) { /* 无音频环境静默 */ }
  }

  function damagePlayer(amount, srcX, srcY) {
    if (!state || state.ended || (state.invuln || 0) > 0) return false;
    const p = state.player;
    if (p.god) return false; // GM_MODE：无敌模式豁免
    const st = p._st || computeStats();
    const rawDmg = Math.max(0, Math.round(amount));
    const shieldTake = Math.min(p.shield, rawDmg);    // 护盾优先消耗
    p.shield -= shieldTake;
    let dmg = rawDmg - shieldTake;
    ensureHurtLayers();
    // 护盾完全格挡：仅碎裂粒子，不执行受击动画/音效
    if (dmg <= 0) {
      burst(p.x, p.y, '#a8d8f0', 6);
      sfx('hit'); // 格挡反馈音
      updateHud();
      return true;
    }
    const heavy = dmg >= 30 || (state.hurtCount || 0) >= 2;
    state.hurtCount = (state.hurtCount || 0) + 1;
    p.hp = Math.max(0, p.hp - dmg);
    state.invuln = CONFIG.PLAYER.invuln + (st.invulnExt || 0); // 星辰糖延长无敌
    state.vignetteT = 0.25;      // 屏幕泛红叠加
    state.hurtShakeT = 0.1;      // 极轻微 0.1s 抖动（仅提醒不干扰视线）
    updateHud();                 // 血量变化即时刷新 UI
    // 受击击退：远离伤害来源
    const a = Math.atan2(p.y - srcY, p.x - srcX);
    state.knockX = Math.cos(a) * CONFIG.PLAYER.knockback;
    state.knockY = Math.sin(a) * CONFIG.PLAYER.knockback;
    heartsFlash();
    // 受击高频闪白 0.3s
    playerWrap.classList.add('hurt-white');
    setTimeout(function () { playerWrap.classList.remove('hurt-white'); }, 300);
    // 受伤红色小碎糖粒：轻伤 1~2 颗，重击/多段翻倍
    burst(p.x, p.y, '#ff6f91', heavy ? 4 : 2);
    playHurtSound(heavy);
    if (p.hp <= 0) onPlayerDeath();
    return true;
  }

  function onPlayerDeath() {
    if (state.ended) return;
    state.ended = true;
    running = false;
    GC.confirmDialog({
      title: '心都碎了……',
      desc: '红心耗尽，冒险失败。',
      confirmText: '重新开始',
      cancelText: '返回大厅',
      onConfirm: function () {
        newRun();
        running = true;
        GC.toast('已重新开始！', 'good');
      },
      onCancel: function () { GC.goToPage('../../hall.html', false); }
    });
  }

  function applyPickup(pk) {
    const p = state.player;
    if (pk.type === 'coin') {
      p.coins++;
      GC.playClick();
      GC.toast('金币 +1', 'good');
    } else if (pk.type === 'heartFull' || pk.type === 'heartHalf') {
      if (p.hp >= p.maxHp) return false; // 满血不可拾取
      p.hp = Math.min(p.maxHp, p.hp + (pk.type === 'heartFull' ? 20 : 10));
      GC.playWin();
    } else if (pk.type === 'soul') {
      // 魂心：永久增加生命上限 20，并同步回复等量生命
      p.maxHp += 20;
      p.hp = Math.min(p.maxHp, p.hp + 20);
      GC.playWin();
      GC.toast('生命上限 +20！', 'good');
    }
    heartsFlash();
    updateHud();
    return true;
  }

  /* ---------------- 怪物战斗 ---------------- */
  function collidesMonster(room, x, y, r) {
    const ms = state.rt.monsters;
    for (let i = 0; i < ms.length; i++) {
      if (Math.hypot(x - ms[i].x, y - ms[i].y) < ms[i].size + r) return true;
    }
    return false;
  }

  function damageMonster(m, dmg, dirX, dirY) {
    if (m.hp <= 0) return;
    sfx('hit'); // 命中音（离散触发，天然节流在子弹/光束 tick 上）
    // 第 5 关护甲怪：首段伤害 -1（最低 1）
    if (m.armor && !m.armorUsed) {
      m.armorUsed = true;
      dmg = Math.max(1, dmg - 1);
    }
    m.hp -= dmg;
    m.hitFlash = 0.1; // 0.1s 闪白受击反馈
    spawnHitFx(m.x, m.y, dmg, m.color);
    const def = CONFIG.MONSTERS[m.type];
    // 沿子弹方向轻微击退（仅手感增强，不打断 AI）
    const bl = Math.hypot(dirX || 0, dirY || 0) || 1;
    m.x += (dirX || 0) / bl * 8;
    m.y += (dirY || 0) / bl * 8;
    if (m.type === 'cotton' && m.hp > 0 && def.knock) {
      // 棉花团团受击后退
      const p = state.player;
      const a = Math.atan2(m.y - p.y, m.x - p.x);
      m.x += Math.cos(a) * def.knock;
      m.y += Math.sin(a) * def.knock;
    }
    if (m.type === 'sleep' && m.hp > 0) {
      // 瞌睡云受击向反方向漂移躲避
      const p = state.player;
      const a = Math.atan2(m.y - p.y, m.x - p.x);
      m.x += Math.cos(a) * 18;
      m.y += Math.sin(a) * 18;
    }
    if (m.hp <= 0) killMonster(m);
  }

  // Boss 受击（与怪物共用命中反馈，死亡由 updateBosses 结算）
  function damageBoss(b, dmg) {
    if (b.hp <= 0) return;
    sfx('hit');
    b.hp -= dmg;
    b.hitFlash = 0.1;
    spawnHitFx(b.x, b.y, dmg, b.def.color);
  }

  // 打击感：命中粒子 + 浮动伤害数字
  function spawnHitFx(x, y, dmg, color) {
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 120;
      state.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.3 + Math.random() * 0.2, t: 0,
        color: Math.random() < 0.5 ? color : '#ffffff'
      });
    }
    state.rt.dmgTexts.push({
      x: x + (Math.random() * 14 - 7), y: y - 12,
      text: String(Math.round(dmg)), color: '#e74c8b', t: 0
    });
  }

  function killMonster(m) {
    const rt = state.rt;
    playPopSound(); // 击杀啵音
    const idx = rt.monsters.indexOf(m);
    if (idx === -1) return;
    rt.monsters.splice(idx, 1);
    burst(m.x, m.y, m.color, 10);
    rollDrops(m, rt);
    if (m.type === 'cotton') {
      rt.stains.push({ x: m.x, y: m.y, r: 36, type: 'honey', t: 0, life: 0 });
    }
  }

  function rollDrops(m, rt) {
    if (m.elite) {
      spawnDrop(currentRoom(), m.x + 8, m.y, 'coin');
      spawnDrop(currentRoom(), m.x + 14, m.y, 'coin');
      if (Math.random() < CONFIG.DROPS.eliteHeartChance) {
        spawnDrop(currentRoom(), m.x - 10, m.y, 'heartHalf');
      }
      return;
    }
    if (m.type === 'sleep' && Math.random() < (CONFIG.MONSTERS.sleep.coinChance || 0.3)) {
      spawnDrop(currentRoom(), m.x, m.y, 'coin');
      return;
    }
    if (Math.random() < CONFIG.DROPS.normalChance) {
      const table = CONFIG.DROPS.normalTable;
      const total = table.reduce(function (s, r) { return s + r[1]; }, 0);
      let roll = Math.random() * total;
      for (let i = 0; i < table.length; i++) {
        roll -= table[i][1];
        if (roll <= 0) {
          if (table[i][0] === 'coin') {
            // 金币单次掉落 2 枚
            spawnDrop(currentRoom(), m.x, m.y, 'coin');
            spawnDrop(currentRoom(), m.x + 8, m.y, 'coin');
          } else {
            spawnDrop(currentRoom(), m.x, m.y, table[i][0]);
          }
          break;
        }
      }
    }
  }

  // 生成带弹起动画的掉落物（礼物袋翻倍）
  function spawnDrop(room, x, y, type) {
    const st = state.player._st || computeStats();
    const count = st.gift && (type === 'coin' || type.indexOf('heart') === 0) ? 2 : 1;
    for (let i = 0; i < count; i++) {
      state.rt.pickups.push({
        type: type, x: x, y: y, y0: y,
        vy: -130 - Math.random() * 60, t: 0, grounded: false
      });
    }
  }

  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /* ---------------- 怪物 AI ---------------- */
  function updateMonsters(dt, room) {
    const rt = state.rt;
    const p = state.player;
    for (let i = rt.monsters.length - 1; i >= 0; i--) {
      const m = rt.monsters[i];
      m.t += dt;
      m.hitFlash = Math.max(0, m.hitFlash - dt);
      m.stunT = Math.max(0, (m.stunT || 0) - dt);
      m.slowT = Math.max(0, (m.slowT || 0) - dt);
      updateMonsterAI(m, dt, room);
      // 玩家接触伤害（喷嚏云仅冲刺中判伤；灯笼鱼/骑士由激光与挥砍判伤）
      if (m.contactDmg > 0 && m.hp > 0 && (state.invuln || 0) <= 0) {
        const active = m.type !== 'sneeze' || m.phase === 'dash';
        if (active && Math.hypot(p.x - m.x, p.y - m.y) < CONFIG.PLAYER.r + m.size + CONFIG.CONTACT_EPS) {
          damagePlayer(m.contactDmg, m.x, m.y);
        }
      }
    }
  }

  // 火焰痕迹（辣椒糖）：标准 DOT——同敌每 0.5s 至多 1 次灼烧，多段火焰重叠不叠加
  function updateFlames(dt, room) {
    const rt = state.rt;
    for (let i = rt.flames.length - 1; i >= 0; i--) {
      const f = rt.flames[i];
      f.t += dt;
      if (f.t >= f.life) { rt.flames.splice(i, 1); continue; }
    }
    if (!rt.flames.length) return;
    rt.monsters.forEach(function (m) {
      if (m.hp <= 0) return;
      let wingFire = false;
      let burnSrc = null;
      for (let i = 0; i < rt.flames.length; i++) {
        const f = rt.flames[i];
        if (Math.hypot(m.x - f.x, m.y - f.y) >= m.size + 22) continue;
        if (f.kind === 'wing') wingFire = true;
        else if (f.src) burnSrc = f.src;
      }
      // 棉花糖翅膀火焰：沿用 0.5s DOT
      if (wingFire) {
        m.burnCd = Math.max(0, (m.burnCd || 0) - dt);
        if (m.burnCd <= 0) {
          m.burnCd = 0.5;
          m.hp -= 10;
          m.hitFlash = 0.1;
          if (m.hp <= 0) killMonster(m);
        }
      }
      // 辣椒糖：每颗泡泡对同一敌人至多灼烧 1 次（单次 DOT 封顶，杜绝堆叠秒杀）
      if (burnSrc && burnSrc.burned && burnSrc.burned.indexOf(m) === -1) {
        burnSrc.burned.push(m);
        m.hp -= 10;
        m.hitFlash = 0.1;
        if (m.hp <= 0) killMonster(m);
      }
    });
  }

  /* ---------------- 星光召唤 / 激光武器 ---------------- */
  function updateStars(dt, room) {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    if (!st.starAbility) { rt.stars = []; rt.starBolts = []; return; }
    rt.starSummonT = (rt.starSummonT || 0) + dt;
    if (rt.starSummonT >= st.starInterval && rt.stars.length < st.starCap) {
      rt.starSummonT = 0;
      rt.stars.push({
        angle: Math.random() * Math.PI * 2, attackT: 0.6, hits: 0,
        blockLeft: st.starOrbitGuard ? 2 : 0, maxHits: st.starMaxAttacks
      });
    }
    const radius = st.starOrbitGuard ? 55 : 46;
    for (let i = rt.stars.length - 1; i >= 0; i--) {
      const s = rt.stars[i];
      s.angle += dt * 1.4;
      const sx = p.x + Math.cos(s.angle) * radius;
      const sy = p.y + Math.sin(s.angle) * radius;
      let target = null, td = st.starOrbitGuard ? 120 : 260;
      const sTargets = rt.monsters.slice();
      rt.bosses.forEach(function (bo) { sTargets.push(bo); });
      sTargets.forEach(function (m) {
        if (m.hp <= 0) return;
        const d = Math.hypot(m.x - sx, m.y - sy);
        if (d < td) { td = d; target = m; }
      });
      s.attackT -= dt;
      if (target && s.attackT <= 0) {
        s.attackT = 1.2;
        s.hits++;
        const dmg = st.damage * st.starDmgMul + st.starDmgAdd;
        rt.starBolts.push({ x: sx, y: sy, tx: target.x, ty: target.y, speed: 300, dmg: dmg, t: 0 });
        if (s.hits >= s.maxHits) {
          if (st.starExplode) {
            sTargets.forEach(function (m) {
              if (m.hp > 0 && Math.hypot(m.x - sx, m.y - sy) < 60 + m.size) {
                if (m.def) damageBoss(m, dmg * 1.5);
                else {
                  m.hp -= dmg * 1.5;
                  m.hitFlash = 0.1;
                  if (m.hp <= 0) killMonster(m);
                }
              }
            });
            burst(sx, sy, '#f2a03c', 16);
          }
          rt.stars.splice(i, 1);
          continue;
        }
      }
    }
    for (let i = rt.starBolts.length - 1; i >= 0; i--) {
      const b = rt.starBolts[i];
      b.t += dt;
      const a = Math.atan2(b.ty - b.y, b.tx - b.x);
      b.x += Math.cos(a) * b.speed * dt;
      b.y += Math.sin(a) * b.speed * dt;
      let hit = false;
      const bTargets = rt.monsters.slice();
      rt.bosses.forEach(function (bo) { bTargets.push(bo); });
      bTargets.forEach(function (m) {
        if (!hit && m.hp > 0 && Math.hypot(m.x - b.x, m.y - b.y) < (m.size || 20) + 6) {
          hit = true;
          if (m.def) damageBoss(m, b.dmg);
          else {
            m.hp -= b.dmg;
            m.hitFlash = 0.1;
            if (st.starSlow) { m.slowT = 1.5; m.slowMul = 0.6; }
            if (m.hp <= 0) killMonster(m);
          }
        }
      });
      if (hit || b.t > 2 || b.x < 10 || b.x > room.w - 10 || b.y < 10 || b.y > room.h - 10 ||
          ObstacleSystem.collides(room, b.x, b.y, 6)) {
        rt.starBolts.splice(i, 1);
      }
    }
    if (st.starOrbitGuard) {
      for (let i = rt.enemyBullets.length - 1; i >= 0; i--) {
        const eb = rt.enemyBullets[i];
        let blocked = false;
        rt.stars.forEach(function (s) {
          if (blocked || s.blockLeft <= 0) return;
          const sx2 = p.x + Math.cos(s.angle) * radius;
          const sy2 = p.y + Math.sin(s.angle) * radius;
          if (Math.hypot(eb.x - sx2, eb.y - sy2) < 18) {
            blocked = true;
            s.blockLeft--;
            if (s.blockLeft <= 0) rt.stars.splice(rt.stars.indexOf(s), 1);
          }
        });
        if (blocked) rt.enemyBullets.splice(i, 1);
      }
    }
  }

  // 玩家激光：穿透石头障碍物，仅被房间墙体（内壁 10px）阻挡
  function beamLength(room, b) {
    const wall = CONFIG.ROOM.wall;
    const dx = Math.cos(b.angle), dy = Math.sin(b.angle);
    let t = 900;
    if (dx > 0) t = Math.min(t, (room.w - wall - b.x) / dx);
    if (dx < 0) t = Math.min(t, (wall - b.x) / dx);
    if (dy > 0) t = Math.min(t, (room.h - wall - b.y) / dy);
    if (dy < 0) t = Math.min(t, (wall - b.y) / dy);
    return Math.max(0, t);
  }

  // 射线与房间内壁的交点（棱镜折射用），返回 {x, y, side:'v'|'h'} 或 null
  function rayWallHit(x, y, angle) {
    const wall = CONFIG.ROOM.wall;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    let best = 900, side = null;
    if (dx > 0) { const t = (CONFIG.ROOM.w - wall - x) / dx; if (t < best) { best = t; side = 'v'; } }
    if (dx < 0) { const t = (wall - x) / dx; if (t < best) { best = t; side = 'v'; } }
    if (dy > 0) { const t = (CONFIG.ROOM.h - wall - y) / dy; if (t < best) { best = t; side = 'h'; } }
    if (dy < 0) { const t = (wall - y) / dy; if (t < best) { best = t; side = 'h'; } }
    if (side === null) return null;
    return { x: x + dx * best, y: y + dy * best, side: side };
  }

  // 锯齿折线点（闪电链视觉）
  function zigzagPts(x1, y1, x2, y2) {
    const pts = [];
    const n = 6 + Math.floor(Math.random() * 4);
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const off = (i === 0 || i === n) ? 0 : (Math.random() * 12 - 6);
      pts.push({ x: x1 + dx * k + nx * off, y: y1 + dy * k + ny * off });
    }
    return pts;
  }

  function updateLaserAttack(code, dt) {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    const ang = { ArrowUp: -Math.PI / 2, ArrowDown: Math.PI / 2, ArrowLeft: Math.PI, ArrowRight: 0 }[code];
    if (rt.laserPhase === 'fire') return;
    if (rt.laserPhase === 'idle') {
      rt.laserPhase = 'charge';
      rt.laserT = 0;
      rt.laserBase = ang;   // 回转扫射摆动中心 = 瞄准方向
      rt.laserAim = ang;
    }
    rt.laserT += dt;
    // 回转扫射（l12）：以瞄准方向为中心 ±60° 扇形往复摆动（转速较旧版降约 40%）
    if (st.rotary && rt.laserT < st.laserCharge) {
      rt.laserAim = rt.laserBase + Math.sin(state.time * CONFIG.LASER.sweepFreq) * CONFIG.LASER.sweepAmp;
    }
    if (rt.laserT >= st.laserCharge) {
      rt.laserPhase = 'fire';
      rt.laserT = 0;
      sfx('whirl'); // 激光发射音（每次蓄力完成一次）
      const baseDmg = st.damage * (st.focus ? CONFIG.LASER.focusMul : 1);
      const beamW = st.laserW * (st.rotary ? CONFIG.LASER.rotaryW : 1); // 扫射期间宽度/判定加粗
      const beams = [];
      const mkBeam = function (bx, by, angle, width, dmg, opts) {
        opts = opts || {};
        beams.push({
          x: bx, y: by, angle: angle, life: 1.2, width: width,
          dmg: dmg,
          chain: opts.chain !== undefined ? opts.chain : st.laserChain,
          rainbow: opts.rainbow !== undefined ? opts.rainbow : st.laserRainbow,
          trail: opts.trail !== undefined ? opts.trail : st.laserTrail,
          crit: opts.crit !== undefined ? opts.crit : (st.crit && Math.random() < 0.2),
          focused: st.focus, rotary: st.rotary, prism: !!opts.prism,
          baseAngle: rt.laserBase,
          osc: st.rotary ? { freq: CONFIG.LASER.sweepFreq, amp: CONFIG.LASER.sweepAmp } : null
        });
      };
      // 双束激光（l9）：两道平行主束
      if (st.dualBeam) {
        const px = -Math.sin(rt.laserAim), py = Math.cos(rt.laserAim);
        mkBeam(p.x + px * CONFIG.LASER.dualOff, p.y + py * CONFIG.LASER.dualOff, rt.laserAim, beamW, baseDmg);
        mkBeam(p.x - px * CONFIG.LASER.dualOff, p.y - py * CONFIG.LASER.dualOff, rt.laserAim, beamW, baseDmg);
      } else {
        mkBeam(p.x, p.y, rt.laserAim, beamW, baseDmg);
      }
      // 棱镜折射（l7）：每束主光撞墙生成 1 段镜面反射光束（只折射一次）
      if (st.laserRefract) {
        beams.slice().forEach(function (mb) {
          const hit = rayWallHit(mb.x, mb.y, mb.angle);
          if (hit) {
            const rAngle = hit.side === 'v' ? Math.PI - mb.angle : -mb.angle;
            mkBeam(hit.x, hit.y, rAngle, Math.max(3, mb.width * 0.6), mb.dmg * 0.7,
              { prism: true, rainbow: false, trail: false, crit: false });
          }
        });
      }
      if (st.laserSplit > 1) {
        const off = Math.PI / 12;
        mkBeam(p.x, p.y, rt.laserAim - off, Math.max(3, st.laserW * 0.55), baseDmg * 0.6,
          { chain: 0, trail: false, crit: false });
        mkBeam(p.x, p.y, rt.laserAim + off, Math.max(3, st.laserW * 0.55), baseDmg * 0.6,
          { chain: 0, trail: false, crit: false });
      }
      beams.forEach(function (b) { rt.beams.push(b); });
    }
  }

  function updateBeams(dt, room) {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    for (let i = rt.beams.length - 1; i >= 0; i--) {
      const b = rt.beams[i];
      b.life -= dt;
      if (b.life <= 0) { rt.beams.splice(i, 1); continue; }
      // 回转扫射（l12）：按住时 ±60° 扇形往复，松开后角度冻结为定向单发
      if (b.osc) {
        if (state.heldFire.length) {
          b.angle = b.baseAngle + Math.sin(state.time * b.osc.freq) * b.osc.amp;
        }
      }
      b.tick = (b.tick || 0) + dt;
      const len = beamLength(room, b);
      // 棉花糖翅膀：光束生成时沿路径均匀铺 wing 火焰（每 60px 一个）
      if (b.trail && !b.trailInit) {
        b.trailInit = true;
        for (let d = 20; d < len; d += 60) {
          rt.flames.push({
            x: b.x + Math.cos(b.angle) * d,
            y: b.y + Math.sin(b.angle) * d,
            life: 2, t: 0, kind: 'wing', seed: Math.random() * 10
          });
        }
      }
      if (b.tick >= 0.12) {
        b.tick = 0;
        let first = null;
        rt.monsters.forEach(function (m) {
          if (m.hp <= 0) return;
          const t = (m.x - b.x) * Math.cos(b.angle) + (m.y - b.y) * Math.sin(b.angle);
          const px = b.x + Math.cos(b.angle) * t;
          const py = b.y + Math.sin(b.angle) * t;
          if (t >= 0 && t <= len && Math.hypot(m.x - px, m.y - py) < m.size + b.width / 2) {
            const dmg = b.crit ? b.dmg * 1.5 : b.dmg;
            damageMonster(m, dmg, Math.cos(b.angle) * 30, Math.sin(b.angle) * 30);
            // 消融射线（l10）：击杀触发溅射爆炸
            if (m.hp <= 0 && st.melt) meltBurst(m, dmg);
            if (b.rainbow) { m.slowT = 1; m.slowMul = 0.7; }
            if (!first) first = m;
          }
        });
        // 光束同样伤害 Boss
        rt.bosses.forEach(function (bo) {
          if (bo.hp <= 0) return;
          const t = (bo.x - b.x) * Math.cos(b.angle) + (bo.y - b.y) * Math.sin(b.angle);
          const px = b.x + Math.cos(b.angle) * t;
          const py = b.y + Math.sin(b.angle) * t;
          if (t >= 0 && t <= len && Math.hypot(bo.x - px, bo.y - py) < bo.size + b.width / 2) {
            const dmg = b.crit ? b.dmg * 1.5 : b.dmg;
            damageBoss(bo, dmg);
            if (b.rainbow) { /* Boss 减速不适用 */ }
          }
        });
        if (b.chain > 0 && first) chainLightning(first, st, b.dmg);
      }
    }
    if (rt.laserPhase === 'fire' && rt.beams.length === 0) rt.laserPhase = 'idle';
    for (let i = rt.lightnings.length - 1; i >= 0; i--) {
      rt.lightnings[i].t += dt;
      if (rt.lightnings[i].t > 0.25) rt.lightnings.splice(i, 1);
    }
  }

  // 消融射线（l10）：击杀时 50% 溅射 + 金色光爆
  function meltBurst(m, dmg) {
    const rt = state.rt;
    burst(m.x, m.y, '#f2c14e', 14);
    rt.halos.push({ x: m.x, y: m.y, r: CONFIG.LASER.meltR, t: 0, life: 0.3, color: '#f2c14e' });
    rt.monsters.slice().forEach(function (o) {
      if (o.hp <= 0 || o === m) return;
      if (Math.hypot(o.x - m.x, o.y - m.y) < CONFIG.LASER.meltR + o.size) {
        o.hp -= dmg * CONFIG.LASER.meltMul;
        o.hitFlash = 0.1;
        if (o.hp <= 0) killMonster(o);
      }
    });
  }

  // 闪电糖：连锁弹射（60% 衰减），锯齿闪电链视觉
  function chainLightning(from, st, dmg) {
    const rt = state.rt;
    for (let c = 0; c < st.laserChain; c++) {
      let next = null, nd = 100;
      const cands = rt.monsters.slice();
      rt.bosses.forEach(function (bo) { cands.push(bo); });
      cands.forEach(function (m) {
        if (m.hp <= 0 || m === from) return;
        const d = Math.hypot(m.x - from.x, m.y - from.y);
        if (d < nd) { nd = d; next = m; }
      });
      if (!next) break;
      if (next.def) damageBoss(next, dmg * 0.6);
      else {
        next.hp -= dmg * 0.6;
        next.hitFlash = 0.1;
        if (next.hp <= 0) killMonster(next);
      }
      rt.lightnings.push({ pts: zigzagPts(from.x, from.y, next.x, next.y), t: 0 });
      from = next;
    }
  }

  /* ---------------- 脉冲激光（l8） ---------------- */
  function updatePulseAttack(code, dt) {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    // 回转扫射（l12）：脉冲发射朝向持续旋转
    rt.pulseCd = (rt.pulseCd || 0) - dt;
    if (rt.pulseCd > 0) return;
    rt.pulseCd = CONFIG.PULSE.cd;
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[code];
    if (!d) return;
    sfx('click'); // 脉冲发射音（每次射击一次）
    const centerAng = Math.atan2(d[1], d[0]);
    // 回转扫射（l12）：脉冲流以瞄准方向为中心 ±60° 扇形往复
    const baseAng = st.rotary
      ? centerAng + Math.sin(state.time * CONFIG.LASER.sweepFreq) * CONFIG.LASER.sweepAmp
      : centerAng;
    const focusMul = st.focus ? CONFIG.LASER.focusMul : 1;
    const pulseW = st.laserW * (st.rotary ? CONFIG.LASER.rotaryW : 1); // 扫射期间光条加粗
    const mk = function (a, offX, offY, dmgMul, crit) {
      rt.pulseBolts.push({
        x: p.x + offX, y: p.y + offY, angle: a, t: 0,
        dmg: st.damage * CONFIG.PULSE.dmgMul * focusMul * dmgMul,
        crit: crit, width: pulseW, focused: st.focus,
        prism: st.laserRefract, refracted: false
      });
    };
    // 双束激光（l9）：两道平行脉冲光条
    if (st.dualBeam) {
      const px = -Math.sin(baseAng) * CONFIG.LASER.dualOff;
      const py = Math.cos(baseAng) * CONFIG.LASER.dualOff;
      mk(baseAng, px, py, 1, st.crit && Math.random() < 0.2);
      mk(baseAng, -px, -py, 1, st.crit && Math.random() < 0.2);
    } else {
      mk(baseAng, 0, 0, 1, st.crit && Math.random() < 0.2);
    }
    // 水晶糖（l6）：脉冲三束扇形
    if (st.laserSplit > 1) {
      const off = Math.PI / 12;
      mk(baseAng - off, 0, 0, 0.6, false);
      mk(baseAng + off, 0, 0, 0.6, false);
    }
  }

  function updatePulseBolts(dt, room) {
    const rt = state.rt;
    const st = state.player._st || computeStats();
    const wall = CONFIG.ROOM.wall;
    for (let i = rt.pulseBolts.length - 1; i >= 0; i--) {
      const b = rt.pulseBolts[i];
      b.t += dt;
      const step = CONFIG.PULSE.speed * dt;
      b.x += Math.cos(b.angle) * step;
      b.y += Math.sin(b.angle) * step;
      // 棉花糖翅膀：脉冲路径留火
      b.trailT = (b.trailT || 0) + dt;
      if (st.laserTrail && b.trailT >= 0.12) {
        b.trailT = 0;
        rt.flames.push({ x: b.x, y: b.y, life: 2, t: 0, kind: 'wing', seed: Math.random() * 10 });
      }
      // 棱镜折射（l7）：脉冲撞墙折射一次（镜面反射），折射后伤害 ×0.7
      if (b.x < wall || b.x > room.w - wall || b.y < wall || b.y > room.h - wall) {
        if (b.prism && !b.refracted) {
          b.refracted = true;
          if (b.x < wall || b.x > room.w - wall) b.angle = Math.PI - b.angle;
          else b.angle = -b.angle;
          b.x = Math.max(wall, Math.min(room.w - wall, b.x));
          b.y = Math.max(wall, Math.min(room.h - wall, b.y));
          b.dmg *= 0.7;
          burst(b.x, b.y, '#c9a7e8', 6);
          continue;
        }
        rt.pulseBolts.splice(i, 1);
        continue;
      }
      let hit = false;
      rt.monsters.forEach(function (m) {
        if (hit || m.hp <= 0) return;
        if (Math.hypot(m.x - b.x, m.y - b.y) < m.size + CONFIG.PULSE.segLen / 2) {
          hit = true;
          const dmg = b.crit ? b.dmg * 1.5 : b.dmg;
          damageMonster(m, dmg, Math.cos(b.angle), Math.sin(b.angle));
          // 消融射线（l10）：脉冲击杀触发溅射
          if (m.hp <= 0 && st.melt) meltBurst(m, dmg);
          if (st.laserRainbow) { m.slowT = 1; m.slowMul = 0.7; }
          if (st.laserChain > 0) chainLightning(m, st, b.dmg);
        }
      });
      if (!hit) {
        rt.bosses.forEach(function (bo) {
          if (hit || bo.hp <= 0) return;
          if (Math.hypot(bo.x - b.x, bo.y - b.y) < bo.size + CONFIG.PULSE.segLen / 2) {
            hit = true;
            const dmg = b.crit ? b.dmg * 1.5 : b.dmg;
            damageBoss(bo, dmg);
          }
        });
      }
      if (hit) rt.pulseBolts.splice(i, 1);
    }
  }

  /* ---------------- 奶油召唤（c1~c4）：辅助流派 ---------------- */
  function updateCreamFairy(dt, room) {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    if (!st.creamSummon) { rt.creamFairy = null; return; }
    if (!rt.creamFairy) {
      rt.creamFairy = { angle: Math.random() * Math.PI * 2, t: 0, windup: 0, bob: Math.random() * 10 };
    }
    const f = rt.creamFairy;
    f.angle += dt * 1.6;
    f.bob = (f.bob || 0) + dt * 3;
    f.windup = Math.max(0, (f.windup || 0) - dt);
    const fx = p.x + Math.cos(f.angle) * 44;
    const fy = p.y + Math.sin(f.angle) * 44 + Math.sin(f.bob) * 5;
    // 索敌：最近敌人（260px）
    let target = null, td = CONFIG.CREAM.range;
    rt.monsters.forEach(function (m) {
      if (m.hp <= 0) return;
      const d = Math.hypot(m.x - fx, m.y - fy);
      if (d < td) { td = d; target = m; }
    });
    f.t = (f.t || 0) + dt;
    // 每 1.5s 攻击：0.15s 抬手前摇后向目标投掷迷你炸弹
    if (target && f.t >= CONFIG.CREAM.cd && f.windup <= 0) {
      f.windup = 0.15;
      f.aimAng = Math.atan2(target.y - fy, target.x - fx);
      f.aimX = target.x;
      f.aimY = target.y;
    }
    if (f.windup > 0 && f.windup - dt <= 0) {
      f.t = 0;
      sfx('action'); // 奶油小精灵投弹音
      const dist = Math.hypot(f.aimX - fx, f.aimY - fy);
      // 弹跳炸弹（c3）：三段航程（1 + 0.75 + 0.75）合计命中目标位置
      const legRange = st.bombBounce > 0
        ? Math.max(60, dist / 2.5)
        : Math.min(CONFIG.CREAM.range, dist + 10);
      rt.bombs.push({
        x: fx, y: fy, angle: f.aimAng, t: 0,
        bounces: 0, maxBounces: st.bombBounce,
        legStartX: fx, legStartY: fy, legRange: legRange, leg0: legRange,
        radius: st.creamRadius, dmg: st.creamDmg,
        big: st.creamRadius > CONFIG.CREAM.radius, meteor: st.creamMeteor, squashT: 0
      });
    }
  }

  // 爆炸伤害是否被障碍物遮挡（LOS：圆心到怪物连线与障碍圆相交则无伤）
  function blockedByObstacle(room, x1, y1, x2, y2) {
    const obs = room.obstacles || [];
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      const t = Math.max(0, Math.min(1, ((o.x - x1) * dx + (o.y - y1) * dy) / len2));
      const px = x1 + dx * t, py = y1 + dy * t;
      if (Math.hypot(o.x - px, o.y - py) < o.r * CONFIG.OBSTACLE.hitScale) return true;
    }
    return false;
  }

  function explodeBomb(bm, room) {
    const rt = state.rt;
    const fx = bm.big ? 2 : 1;
    burst(bm.x, bm.y, '#ffe9b0', Math.round(10 * fx));
    burst(bm.x, bm.y, '#f2a03c', Math.round(6 * fx));
    rt.halos.push({ x: bm.x, y: bm.y, r: bm.radius, t: 0, life: 0.35, color: '#ffe9b0' });
    rt.monsters.forEach(function (m) {
      if (m.hp <= 0) return;
      const d = Math.hypot(m.x - bm.x, m.y - bm.y);
      if (d < bm.radius + m.size && !blockedByObstacle(room, bm.x, bm.y, m.x, m.y)) {
        damageMonster(m, bm.dmg, m.x - bm.x, m.y - bm.y);
      }
    });
    rt.bosses.forEach(function (bo) {
      if (bo.hp <= 0) return;
      const d = Math.hypot(bo.x - bm.x, bo.y - bm.y);
      if (d < bm.radius + bo.size && !blockedByObstacle(room, bm.x, bm.y, bo.x, bo.y)) {
        damageBoss(bo, bm.dmg);
      }
    });
    // 奶油流星雨：召唤 3 颗小炸弹坠落 + 全屏奶油粒子
    if (bm.meteor) {
      for (let k = 0; k < 3; k++) {
        rt.creamFalls.push({
          x: bm.x + (Math.random() * 160 - 80), y: -10,
          targetX: bm.x + (Math.random() * 120 - 60),
          targetY: Math.max(60, Math.min(room.h - 60, bm.y + (Math.random() * 80 - 40))),
          t: 0, dmg: bm.dmg * CONFIG.CREAM.miniDmg, radius: CONFIG.CREAM.miniR
        });
      }
      for (let k = 0; k < 40; k++) {
        state.particles.push({
          x: Math.random() * room.w, y: Math.random() * 80,
          vx: (Math.random() - 0.5) * 60, vy: 180 + Math.random() * 220,
          life: 0.7 + Math.random() * 0.3, t: 0,
          color: Math.random() < 0.5 ? '#ffe9b0' : '#f2c14e'
        });
      }
    }
  }

  function updateBombs(dt, room) {
    const rt = state.rt;
    const wall = CONFIG.ROOM.wall;
    for (let i = rt.bombs.length - 1; i >= 0; i--) {
      const bm = rt.bombs[i];
      bm.t += dt;
      bm.squashT = Math.max(0, (bm.squashT || 0) - dt);
      const step = CONFIG.CREAM.speed * dt;
      bm.x += Math.cos(bm.angle) * step;
      bm.y += Math.sin(bm.angle) * step;
      const legD = Math.hypot(bm.x - bm.legStartX, bm.y - bm.legStartY);
      const reached = legD >= (bm.legRange || CONFIG.CREAM.range) ||
        bm.x < wall + 10 || bm.x > room.w - wall - 10 ||
        bm.y < wall + 10 || bm.y > room.h - wall - 10;
      if (reached) {
        if (bm.bounces < bm.maxBounces) {
          // 弹跳炸弹：落地弹跳，继续沿同方向推进
          bm.bounces++;
          bm.legStartX = bm.x;
          bm.legStartY = bm.y;
          bm.legRange = (bm.leg0 || CONFIG.CREAM.range) * 0.75;
          bm.t = 0;
          bm.squashT = 0.18;
        } else {
          explodeBomb(bm, room);
          rt.bombs.splice(i, 1);
        }
      }
    }
  }

  function updateCreamFalls(dt, room) {
    const rt = state.rt;
    for (let i = rt.creamFalls.length - 1; i >= 0; i--) {
      const cf = rt.creamFalls[i];
      cf.t += dt;
      cf.y += CONFIG.CREAM.fallSpeed * dt;
      if (cf.y >= cf.targetY) {
        burst(cf.x, cf.y, '#ffe9b0', 8);
        rt.halos.push({ x: cf.x, y: cf.y, r: cf.radius, t: 0, life: 0.3, color: '#ffe9b0' });
        rt.monsters.forEach(function (m) {
          if (m.hp <= 0) return;
          const d = Math.hypot(m.x - cf.x, m.y - cf.y);
          if (d < cf.radius + m.size && !blockedByObstacle(room, cf.x, cf.y, m.x, m.y)) {
            damageMonster(m, cf.dmg, m.x - cf.x, m.y - cf.y);
          }
        });
        rt.bosses.forEach(function (bo) {
          if (bo.hp <= 0) return;
          const d = Math.hypot(bo.x - cf.x, bo.y - cf.y);
          if (d < cf.radius + bo.size && !blockedByObstacle(room, cf.x, cf.y, bo.x, bo.y)) {
            damageBoss(bo, cf.dmg);
          }
        });
        rt.creamFalls.splice(i, 1);
      }
    }
  }

  /* ---------------- 泡泡护盾（b7） ---------------- */
  function updateShieldBubbles(dt) {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    if (!st.bubbleShield) { rt.shieldBubbles = []; rt.shieldRegenT = 0; return; }
    if (!rt.shieldBubbles.length) {
      for (let i = 0; i < CONFIG.SHIELD.count; i++) {
        rt.shieldBubbles.push({ angle: i * Math.PI * 2 / CONFIG.SHIELD.count, hits: CONFIG.SHIELD.hits });
      }
    }
    rt.shieldBubbles.forEach(function (sb) { sb.angle += dt * 1.5; });
    rt.shieldRegenT = (rt.shieldRegenT || 0) + dt;
    if (rt.shieldRegenT >= CONFIG.SHIELD.regen) {
      rt.shieldRegenT = 0;
      if (rt.shieldBubbles.length < CONFIG.SHIELD.count) {
        rt.shieldBubbles.push({ angle: Math.random() * Math.PI * 2, hits: CONFIG.SHIELD.hits });
      }
    }
  }

  /* ================= 旋转木马（b5）：常驻环绕泡泡 ================= */
  function updateOrbitBubbles(dt, room) {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    if (!st.orbit) { rt.orbitBubbles = []; rt.orbitSpawnT = 0; return; }
    // 补生成：每 orbitSpawnCd 秒 1 枚，上限 4
    if (rt.orbitBubbles.length < 4) {
      rt.orbitSpawnT = (rt.orbitSpawnT || 0) + dt;
      if (rt.orbitSpawnT >= (st.orbitSpawnCd || 3)) {
        rt.orbitSpawnT = 0;
        const slot = rt.orbitBubbles.length;
        rt.orbitBubbles.push({
          angle: slot * Math.PI / 2 + state.time * 0.5,
          r: st.bulletR >= 14 ? 16 : 12,               // b1 糖豆：更大
          dmg: st.damage * 0.4 + (st.bulletR >= 14 ? 1 : 0),
          pen: st.penetrate, hitIds: [], bounce: st.bounce > 0,
          burst: !!st.burst, split: !!st.split, trail: !!st.trail,
          homing: !!st.homing, spiral: !!st.spiral,
          burned: [], hitCds: [], child: false, life: 2, t: 0, trailT: 0
        });
      }
    }
    for (let i = rt.orbitBubbles.length - 1; i >= 0; i--) {
      const b = rt.orbitBubbles[i];
      b.t += dt;
      b.angle += dt * 1.2;
      // b12 涡旋：轨道正弦摆动
      let bx = p.x + Math.cos(b.angle) * 62;
      let by = p.y + Math.sin(b.angle) * 62;
      if (b.spiral) {
        const w = Math.sin(b.t * 6) * 9;
        bx += Math.cos(b.angle + Math.PI / 2) * w;
        by += Math.sin(b.angle + Math.PI / 2) * w;
      }
      // b3 追踪：向近敌轻微偏移
      if (b.homing) {
        let tgt = null, td = 90;
        const hTargets = rt.monsters.slice();
        rt.bosses.forEach(function (bo) { hTargets.push(bo); });
        hTargets.forEach(function (m) {
          if (m.hp <= 0) return;
          const d = Math.hypot(m.x - bx, m.y - by);
          if (d < td) { td = d; tgt = m; }
        });
        if (tgt) {
          const a = Math.atan2(tgt.y - by, tgt.x - bx);
          bx += Math.cos(a) * 26 * dt;
          by += Math.sin(a) * 26 * dt;
        }
      }
      b.x = bx; b.y = by;
      // b4 辣椒：路径留火（沿用单次灼烧封顶）
      if (b.trail) {
        b.trailT = (b.trailT || 0) + dt;
        if (b.trailT >= 0.3) {
          b.trailT = 0;
          rt.flames.push({ x: bx, y: by, life: 3, t: 0, src: b });
        }
      }
      // 命中判定（普通怪物 + Boss）
      const targets = rt.monsters.slice();
      rt.bosses.forEach(function (bo) { targets.push(bo); });
      let destroyed = false;
      for (let j = 0; j < targets.length; j++) {
        const m = targets[j];
        if (m.hp <= 0) continue;
        if (Math.hypot(bx - m.x, by - m.y) >= (m.size || 20) + b.r) continue;
        if (b.hitIds.indexOf(m) !== -1) continue;
        // b2 弹跳：命中不销毁，每怪 0.6s 接触冷却
        if (b.bounce) {
          let cooling = false;
          for (let c = 0; c < b.hitCds.length; c++) {
            if (b.hitCds[c].m === m) {
              if (b.hitCds[c].t > 0) cooling = true;
              b.hitCds[c].t = 0.6;
            }
          }
          if (cooling) continue;
          b.hitCds.push({ m: m, t: 0.6 });
        }
        if (m.def) damageBoss(m, b.dmg);
        else damageMonster(m, b.dmg, bx - m.x, by - m.y);
        burst(bx, by, '#4a90e2', 6); // 啵裂粒子
        // b10 爆裂：命中触发 AoE 后销毁
        if (b.burst) explodeBubble(bx, by, st, room);
        // b6 分裂：2 颗短命子泡（50% 伤害）
        if (b.split && rt.orbitBubbles.length < 4) {
          for (let k = 0; k < 2; k++) {
            rt.orbitBubbles.push({
              angle: b.angle + (k ? 0.5 : -0.5), r: Math.max(6, b.r * 0.6),
              dmg: b.dmg * 0.5, pen: 0, hitIds: [], bounce: false,
              burst: false, split: false, trail: !!b.trail,
              homing: false, spiral: false, burned: [], hitCds: [],
              child: true, life: 2, t: 0, trailT: 0
            });
          }
        }
        // b9 穿透：可连续穿透 3 敌后销毁
        if (b.pen > 0 && !b.bounce) {
          b.pen--;
          b.hitIds.push(m);
          if (b.pen <= 0) destroyed = true;
          break;
        }
        if (!b.bounce && !b.pen) destroyed = true;
        break;
      }
      if (b.child) {
        b.life -= dt;
        if (b.life <= 0) destroyed = true;
      }
      if (destroyed) {
        burst(b.x, b.y, '#9bd8ff', 5); // 补位闪光
        rt.orbitBubbles.splice(i, 1);
      }
    }
    // 接触冷却递减
    rt.orbitBubbles.forEach(function (b) {
      for (let c = b.hitCds.length - 1; c >= 0; c--) {
        b.hitCds[c].t -= dt;
        if (b.hitCds[c].t <= 0) b.hitCds.splice(c, 1);
      }
    });
  }

  /* ================= Boss 系统（6 关全套：多阶段血量/弹幕/前摇） ================= */
  function bossPhaseOf(b) {
    const pct = b.hp / b.maxHp;
    let ph = 1;
    (b.def.phasePct || []).forEach(function (t) { if (pct <= t) ph++; });
    return Math.max(1, ph);
  }

  // 按阶段取值：数组按 phase 索引，标量直接返回
  function cfgArr(v, phase) {
    return Array.isArray(v) ? v[Math.min(v.length - 1, Math.max(0, phase - 1))] : v;
  }

  function clampBoss(b, room) {
    const wall = CONFIG.ROOM.wall;
    b.x = Math.max(wall + b.size, Math.min(room.w - wall - b.size, b.x));
    b.y = Math.max(wall + b.size, Math.min(room.h - wall - b.size, b.y));
  }

  // 前摇推进：完成后返回前摇对象，未完成返回 null
  function bossTelegraphTick(b, dt) {
    if (!b.telegraph) return null;
    b.telegraph.t += dt;
    if (b.telegraph.t >= b.telegraph.dur) {
      const te = b.telegraph;
      b.telegraph = null;
      return te;
    }
    return null;
  }

  function spawnFloorBoss(floor) {
    const def = CONFIG.BOSSES[floor];
    if (!def || !currentRoom()) return null;
    const room = currentRoom();
    state.rt.bosses = [];
    const mk = function (x, y, aim) {
      return {
        floor: floor, def: def, name: def.name,
        x: x, y: y, size: def.size,
        hp: def.hp, maxHp: def.hp,
        phase: 1, prevPhase: 1,
        t: 0, patternT: 1.2, state: 'idle', stateT: 0,
        vx: 0, vy: 0, aim: aim || 0,
        hitFlash: 0, telegraph: null, squashT: 0, sin: Math.random() * 6,
        contactDmg: CONFIG.BOSS.contactDmg,
        crossT: 0, dashSeq: 0, seqIdx: 0, enrage: false, ring2: 0, flash: 0
      };
    };
    if (def.twin) {
      state.rt.bosses.push(mk(room.w / 2 - 90, room.h / 2 - 40, 0));
      state.rt.bosses.push(mk(room.w / 2 + 90, room.h / 2 - 40, Math.PI));
    } else {
      state.rt.bosses.push(mk(room.w / 2, room.h / 2 - 40, 0));
    }
    sfx('turn'); // Boss 登场警示音
    GC.toast(def.name + ' 出现了！', 'bad');
    return state.rt.bosses;
  }

  function bossRing(b, n, speed, dmg, color, off) {
    sfx('whirl'); // 环形弹幕音（每次技能一次）
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (off || 0);
      state.rt.enemyBullets.push({
        x: b.x, y: b.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        life: 4, r: 7, dmg: dmg, color: color || b.def.color
      });
    }
  }

  function bossFan(b, n, spread, speed, dmg, dir) {
    sfx('whirl'); // 扇形弹幕音
    const p = state.player;
    const base = dir !== undefined ? dir : Math.atan2(p.y - b.y, p.x - b.x);
    for (let i = 0; i < n; i++) {
      const a = base - spread / 2 + (n === 1 ? 0 : (i / (n - 1)) * spread);
      state.rt.enemyBullets.push({
        x: b.x, y: b.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        life: 4, r: 7, dmg: dmg, color: b.def.color
      });
    }
  }

  function bossBeam(b, dur, baseA, opt) {
    opt = opt || {};
    state.rt.lasers.push({
      x: b.x, y: b.y, angle: baseA, life: dur, dmg: opt.dmg || 20,
      color: opt.color || b.def.color,
      rot: opt.rot || 0, osc: opt.osc || null, baseAngle: baseA
    });
  }

  function bossBomb(b, room, x, y, fuse, radius, opts) {
    opts = opts || {};
    state.rt.bossFx.push({
      kind: 'bomb', x: x, y: y, fuse: fuse || 1.3, radius: radius || 70,
      dmg: 20, t: 0, color: opts.color || '#ff6f61', ring: !!opts.ring
    });
  }

  function bossDecal(b, x, y, r, type, life) {
    const rt = state.rt;
    const cap = CONFIG.BOSS.decalCap || 3; // 地面负面污渍堆叠上限（减负）
    let count = 0;
    rt.stains.forEach(function (s) { if (s.type === type) count++; });
    while (count >= cap) {
      for (let i = 0; i < rt.stains.length; i++) {
        if (rt.stains[i].type === type) { rt.stains.splice(i, 1); count--; break; }
      }
    }
    rt.stains.push({ x: x, y: y, r: r, type: type, t: 0, life: life || 4 });
  }

  function bossShadowHand(b, speed) {
    const p = state.player;
    state.rt.enemyBullets.push({
      x: b.x, y: b.y,
      vx: Math.cos(Math.atan2(p.y - b.y, p.x - b.x)) * (speed || 110),
      vy: Math.sin(Math.atan2(p.y - b.y, p.x - b.x)) * (speed || 110),
      life: 5, r: 13, dmg: 20, color: '#9b59b6', homing: true
    });
  }

  function bossSummon(room, n) {
    const types = ['bubble', 'jump', 'cotton'];
    for (let i = 0; i < (n || 1); i++) {
      const t = types[Math.floor(Math.random() * types.length)];
      const m = makeMonster(t, false, room.w / 2 + (Math.random() * 120 - 60), room.h / 2 - 80);
      state.rt.monsters.push(m);
    }
  }

  function killBoss(b, room) {
    burst(b.x, b.y, b.def.color, 26);
    state.rt.halos.push({ x: b.x, y: b.y, r: b.size, t: 0, life: 0.5, color: b.def.color });
    const alive = state.rt.bosses.filter(function (x) { return x !== b && x.hp > 0; });
    if (!alive.length) defeatBoss();
  }

  function updateBosses(dt, room) {
    const rt = state.rt;
    if (room.type === 'boss' && !room.bossDefeated && !rt.bosses.length) {
      rt.bossSpawnT = (rt.bossSpawnT || 0) + dt;
      if (rt.bossSpawnT >= 0.6) spawnFloorBoss(state.floor);
    }
    if (!rt.bosses.length) { updateBossFx(dt, room); return; }
    const p = state.player;
    for (let i = rt.bosses.length - 1; i >= 0; i--) {
      const b = rt.bosses[i];
      b.t += dt;
      b.hitFlash = Math.max(0, b.hitFlash - dt);
      b.squashT = Math.max(0, (b.squashT || 0) - dt);
      const ph = bossPhaseOf(b);
      if (ph !== b.prevPhase) {
        b.prevPhase = ph;
        b.flash = 0.6;
        sfx('turn'); // 阶段切换警示音
        GC.toast(b.name + ' 进入第 ' + ph + ' 阶段！', 'bad');
      }
      b.phase = ph;
      b.flash = Math.max(0, (b.flash || 0) - dt);
      // 技能前摇提示音（telegraph 新设时）
      if (b.telegraph && !b.prevTelegraph) sfx('click');
      b.prevTelegraph = !!b.telegraph;
      updateBossAI(b, dt, room, p);
      if ((state.invuln || 0) <= 0 &&
          Math.hypot(p.x - b.x, p.y - b.y) < CONFIG.PLAYER.r + b.size) {
        damagePlayer(b.contactDmg, b.x, b.y);
      }
      if (b.hp <= 0) {
        killBoss(b, room);
        rt.bosses.splice(i, 1);
      }
    }
    updateBossFx(dt, room);
  }

  function updateBossAI(b, dt, room, p) {
    const kind = b.def.kind;
    if (kind === 'bounce') aiBounce(b, dt, room, p);
    else if (kind === 'twin') aiTwin(b, dt, room, p);
    else if (kind === 'cone') aiCone(b, dt, room, p);
    else if (kind === 'cake') aiCake(b, dt, room, p);
    else if (kind === 'guardian') aiGuardian(b, dt, room, p);
    else if (kind === 'shadow') aiShadow(b, dt, room, p);
  }

  // 第 1 关 Boss：噗噗大王 —— 弹跳压击冲击波 + 扇形彩虹糖豆
  function aiBounce(b, dt, room, p) {
    const def = b.def;
    const a = Math.atan2(p.y - b.y, p.x - b.x);
    const sp = 32 + b.phase * 12;
    b.x += Math.cos(a) * sp * dt;
    b.y += Math.sin(a) * sp * dt;
    clampBoss(b, room);
    const te = bossTelegraphTick(b, dt);
    if (te) {
      b.x = te.x; b.y = te.y;
      b.squashT = 0.4;
      bossRing(b, te.ring, te.speed, 20);
      bossFan(b, te.fan, te.spread, te.fanSpeed, 20);
      bossDecal(b, b.x, b.y, 52, 'sugar');
    } else if (!b.telegraph) {
      b.patternT -= dt;
      if (b.patternT <= 0) {
        b.patternT = cfgArr(def.cd, b.phase);
        b.telegraph = {
          t: 0, dur: def.telegraph || 0.8, kind: 'slam',
          x: Math.max(70, Math.min(room.w - 70, p.x + (Math.random() * 80 - 40))),
          y: Math.max(70, Math.min(room.h - 70, p.y + (Math.random() * 80 - 40))),
          ring: cfgArr(def.ring, b.phase), speed: cfgArr(def.ringSpeed, b.phase),
          fan: cfgArr(def.fan, b.phase), spread: cfgArr(def.fanSpread, b.phase),
          fanSpeed: def.fanSpeed || 120
        };
      }
    }
  }

  // 第 2 关 Boss：双胞胎星星 —— 环形光波交替 / 低血十字交叉光波 / 击杀后狂暴
  function aiTwin(b, dt, room, p) {
    const def = b.def;
    const cx = room.w / 2, cy = room.h / 2 - 20;
    if (b.orbitA === undefined) b.orbitA = b.aim === 0 ? 0 : Math.PI;
    const dir = b.aim === 0 ? 1 : -1;
    // 狂暴提速减半：1.9→1.5，基础 1.25→1.15
    b.orbitA += (b.enrage ? (def.rageMul || 1.5) : (def.orbitSpeed || 1.3)) * dir * dt;
    b.x = cx + Math.cos(b.orbitA) * 110;
    b.y = cy + Math.sin(b.orbitA) * 110;
    const anyLow = state.rt.bosses.some(function (o) { return o.hp / o.maxHp <= 0.5; });
    // 交叉光波仅触发一次（crossDone 标记），不再高频循环
    if (anyLow && !b.crossDone && !b.telegraph) {
      b.crossDone = true;
      b.telegraph = { t: 0, dur: def.telegraph || 0.45, kind: 'cross' };
    }
    const te = bossTelegraphTick(b, dt);
    if (te && te.kind === 'cross') {
      const rot = b.aim === 0 ? (def.crossRot || 0.9) : -(def.crossRot || 0.9);
      for (let k = 0; k < 4; k++) {
        bossBeam(b, 1.0, b.t * 2 + k * Math.PI / 2, { dmg: 14, color: '#f2d94e', rot: rot });
      }
    }
    if (!b.telegraph) {
      b.patternT -= dt;
      if (b.patternT <= 0) {
        b.patternT = b.enrage ? (def.cd * 0.8) : def.cd;
        b.telegraph = {
          t: 0, dur: 0.4, kind: 'ring',
          ring: anyLow ? cfgArr(def.ring, 2) : cfgArr(def.ring, 1),
          speed: def.ringSpeed || 110
        };
      }
    }
    if (te && te.kind === 'ring') {
      bossRing(b, te.ring, te.speed, 20, '#f2d94e', b.t);
    }
    if (state.rt.bosses.length < 2) b.enrage = true;
  }

  // 第 3 关 Boss：哭哭冰淇淋 —— 横向奶油光束 + 扇形蛋筒糖粒
  function aiCone(b, dt, room, p) {
    const def = b.def;
    b.x += Math.cos(b.sin) * 50 * dt;
    b.sin += dt * 1.0;
    if (b.x < 90 || b.x > room.w - 90) b.sin = Math.PI - b.sin;
    b.y += Math.sin(b.t * 0.7) * 24 * dt;
    clampBoss(b, room);
    const te = bossTelegraphTick(b, dt);
    if (te && te.kind === 'beam') {
      bossBeam(b, te.beamDur, 0, {
        dmg: cfgArr(def.beamDmg, b.phase), color: '#ffd9a0',
        osc: { speed: te.sweep, amp: cfgArr(def.sweepAmp, b.phase) }
      });
      bossFan(b, te.fan, te.fanSpread, 130, 20);
    }
    if (!b.telegraph) {
      b.patternT -= dt;
      if (b.patternT <= 0) {
        b.patternT = def.cd;
        b.telegraph = {
          t: 0, dur: def.telegraph || 0.55, kind: 'beam', beamDur: def.beamDur,
          sweep: def.sweep, sweepAmp: cfgArr(def.sweepAmp, b.phase),
          fan: cfgArr(def.fan, b.phase), fanSpread: cfgArr(def.fanSpread, b.phase)
        };
      }
    }
  }

  // 第 4 关 Boss：蹦蹦大蛋糕 —— 落地压击减速区 + 延迟爆炸糖霜炸弹
  function aiCake(b, dt, room, p) {
    const def = b.def;
    const a = Math.atan2(p.y - b.y, p.x - b.x);
    b.x += Math.cos(a) * 26 * dt;
    b.y += Math.sin(a) * 26 * dt;
    clampBoss(b, room);
    const te = bossTelegraphTick(b, dt);
    if (te && te.kind === 'slam') {
      b.x = te.x; b.y = te.y;
      b.squashT = 0.4;
      bossRing(b, 6, 110, 20);
      bossDecal(b, b.x, b.y, 64, 'honey', def.decalLife || 4);
      // 炸弹每击 1 颗、引信拉长；三阶段连续压击稳定性提升
      for (let k = 0; k < (def.bombs || 1); k++) {
        bossBomb(b, room, b.x + (Math.random() * 160 - 80), b.y + (Math.random() * 120 - 60),
          def.fuse || 1.6, def.bombRadius || 68);
      }
      b.jumpSeq = (b.jumpSeq || 0) - 1;
      if (b.jumpSeq > 0) {
        b.telegraph = {
          t: 0, dur: def.telegraph || 0.45, kind: 'slam',
          x: Math.max(70, Math.min(room.w - 70, p.x + (Math.random() * 60 - 30))),
          y: Math.max(70, Math.min(room.h - 70, p.y + (Math.random() * 60 - 30)))
        };
      }
    }
    if (!b.telegraph) {
      b.patternT -= dt;
      if (b.patternT <= 0) {
        b.patternT = cfgArr(def.cd, b.phase);
        b.jumpSeq = cfgArr(def.jumpMax, b.phase);
        b.telegraph = {
          t: 0, dur: def.telegraph || 0.45, kind: 'slam',
          x: Math.max(70, Math.min(room.w - 70, p.x + (Math.random() * 80 - 40))),
          y: Math.max(70, Math.min(room.h - 70, p.y + (Math.random() * 80 - 40)))
        };
      }
    }
  }

  // 第 5 关 Boss：晨光守护者 —— 冲刺 / 环形光波 / 旋转十字光束 / 延时爆炸光球
  function aiGuardian(b, dt, room, p) {
    const def = b.def;
    const a = Math.atan2(p.y - b.y, p.x - b.x);
    b.x += Math.cos(a) * 22 * dt;
    b.y += Math.sin(a) * 22 * dt;
    clampBoss(b, room);
    const te = bossTelegraphTick(b, dt);
    if (te) {
      if (te.kind === 'dash') {
        sfx('action'); // 冲刺启动音
        b.state = 'dash'; b.stateT = 0.45; b.dashA = te.a; b.dashSeq = te.seq || 1;
      } else if (te.kind === 'ring') {
        bossRing(b, def.ring || 8, def.ringSpeed || 130, 20, '#a8c8e8');
      } else if (te.kind === 'cross') {
        for (let k = 0; k < 4; k++) {
          bossBeam(b, 1.1, b.t * 2 + k * Math.PI / 2, { dmg: 16, color: '#a8c8e8', rot: def.crossRot || 0.8 });
        }
      } else if (te.kind === 'orb') {
        bossBomb(b, room, b.x + (Math.random() * 160 - 80), b.y + (Math.random() * 120 - 60), 1.4, 76,
          { ring: !!def.orbShock, color: '#a8c8e8' });
      }
    }
    if (b.state === 'dash') {
      b.stateT -= dt;
      b.x += Math.cos(b.dashA) * (def.dashSpeed || 380) * dt;
      b.y += Math.sin(b.dashA) * (def.dashSpeed || 380) * dt;
      if (b.stateT <= 0) {
        b.state = 'idle';
        if ((b.dashSeq || 1) > 1) {
          b.dashSeq--;
          b.telegraph = { t: 0, dur: 0.3, kind: 'dash', a: Math.atan2(p.y - b.y, p.x - b.x), seq: b.dashSeq };
        }
      }
      clampBoss(b, room);
    }
    if (!b.telegraph && b.state !== 'dash') {
      b.patternT -= dt;
      if (b.patternT <= 0) {
        b.patternT = cfgArr(def.cd, b.phase);
        const seq = ['dash', 'ring', 'cross', 'orb'];
        const kind = seq[b.seqIdx % seq.length];
        b.seqIdx++;
        if (kind === 'dash') {
          // 连续冲刺最多 1 次
          b.telegraph = { t: 0, dur: 0.35, kind: 'dash', a: Math.atan2(p.y - b.y, p.x - b.x), seq: def.dashSeq || 1 };
        } else if (kind === 'ring') {
          b.telegraph = { t: 0, dur: 0.4, kind: 'ring' };
        } else if (kind === 'cross') {
          b.telegraph = { t: 0, dur: 0.5, kind: 'cross' };
        } else {
          b.telegraph = { t: 0, dur: 0.5, kind: 'orb' };
        }
      }
    }
  }

  // 第 6 关最终 Boss：美美的影子 —— 全技能合集 + 暗影追踪手 / 双环星爆 / 多段冲刺 / 召唤
  function aiShadow(b, dt, room, p) {
    const def = b.def;
    const a = Math.atan2(p.y - b.y, p.x - b.x);
    b.x += Math.cos(a) * 26 * dt;
    b.y += Math.sin(a) * 26 * dt;
    clampBoss(b, room);
    const te = bossTelegraphTick(b, dt);
    if (te) {
      if (te.kind === 'ring') bossRing(b, te.n, te.speed, 20, '#9b59b6');
      else if (te.kind === 'cross') {
        for (let k = 0; k < 4; k++) {
          bossBeam(b, 1.1, b.t * 2 + k * Math.PI / 2, { dmg: 16, color: '#9b59b6', rot: def.crossRot || 1.0 });
        }
      } else if (te.kind === 'hand') {
        bossShadowHand(b, def.handSpeed || 110);
        bossShadowHand(b, def.handSpeed || 110);
      } else if (te.kind === 'dash') {
        sfx('action'); // 冲刺启动音
        b.state = 'dash'; b.stateT = 0.42; b.dashA = te.a; b.dashSeq = te.seq || 1;
      } else if (te.kind === 'orb') {
        bossBomb(b, room, b.x + (Math.random() * 160 - 80), b.y + (Math.random() * 120 - 60), 1.4, 76);
      } else if (te.kind === 'summon') {
        bossSummon(room, def.summon || 1);
      }
    }
    if (b.state === 'dash') {
      b.stateT -= dt;
      b.x += Math.cos(b.dashA) * (def.dashSpeed || 420) * dt;
      b.y += Math.sin(b.dashA) * (def.dashSpeed || 420) * dt;
      if (b.stateT <= 0) {
        b.state = 'idle';
        if ((b.dashSeq || 1) > 1) {
          b.dashSeq--;
          b.telegraph = { t: 0, dur: 0.28, kind: 'dash', a: Math.atan2(p.y - b.y, p.x - b.x), seq: b.dashSeq };
        }
      }
      clampBoss(b, room);
    }
    if (!b.telegraph && b.state !== 'dash') {
      b.patternT -= dt;
      if (b.patternT <= 0) {
        b.patternT = cfgArr(def.cd, b.phase);
        const pool = ['ring', 'dash', 'hand'];
        if (b.phase >= 2) pool.push('cross');
        if (b.phase >= 3) pool.push('orb', 'summon');
        if (b.phase >= 4) pool.push('doubleRing', 'dash');
        const kind = pool[Math.floor(Math.random() * pool.length)];
        if (kind === 'doubleRing') {
          b.telegraph = { t: 0, dur: 0.45, kind: 'ring', n: 14, speed: 130 };
          b.ring2 = 0.55; // 全屏星爆持续时长小幅拉长
        } else if (kind === 'ring') {
          b.telegraph = { t: 0, dur: 0.4, kind: 'ring', n: cfgArr(def.ring, b.phase), speed: def.ringSpeed || 120 };
        } else if (kind === 'hand') {
          b.telegraph = { t: 0, dur: 0.4, kind: 'hand' };
        } else if (kind === 'dash') {
          b.telegraph = { t: 0, dur: 0.32, kind: 'dash', a: Math.atan2(p.y - b.y, p.x - b.x), seq: b.phase >= 4 ? (def.dashSeq || 3) : 1 };
        } else if (kind === 'cross') {
          b.telegraph = { t: 0, dur: 0.5, kind: 'cross' };
        } else if (kind === 'orb') {
          b.telegraph = { t: 0, dur: 0.5, kind: 'orb' };
        } else {
          b.telegraph = { t: 0, dur: 0.45, kind: 'summon' };
        }
      }
    }
    if (b.ring2 > 0) {
      b.ring2 -= dt;
      if (b.ring2 <= 0) bossRing(b, 10, 105, 20, '#9b59b6', state.time);
    }
  }

  // Boss 场地特效：延迟爆炸炸弹
  function updateBossFx(dt, room) {
    const rt = state.rt;
    const p = state.player;
    for (let i = rt.bossFx.length - 1; i >= 0; i--) {
      const fx = rt.bossFx[i];
      fx.t += dt;
      if (fx.kind === 'bomb' && fx.t >= fx.fuse) {
        burst(fx.x, fx.y, fx.color || '#ff6f61', 14);
        sfx('hit'); // 光球/炸弹爆炸音
        rt.halos.push({ x: fx.x, y: fx.y, r: fx.radius, t: 0, life: 0.35, color: fx.color || '#ff6f61' });
        if ((state.invuln || 0) <= 0 &&
            Math.hypot(p.x - fx.x, p.y - fx.y) < fx.radius + CONFIG.PLAYER.r) {
          damagePlayer(fx.dmg || 20, fx.x, fx.y);
        }
        bossDecal(null, fx.x, fx.y, fx.radius * 0.6, 'sugar');
        // 晨光守护者光球：爆炸附带小幅范围冲击波
        if (fx.ring) {
          for (let k = 0; k < 6; k++) {
            const ra = k * Math.PI / 3 + state.time;
            state.rt.enemyBullets.push({
              x: fx.x, y: fx.y, vx: Math.cos(ra) * 100, vy: Math.sin(ra) * 100,
              life: 3, r: 6, dmg: 15, color: fx.color || '#a8c8e8'
            });
          }
        }
        rt.bossFx.splice(i, 1);
      }
    }
  }

  // Boss 绘制（几何拼接，1.5px 黑描边）
  function drawBosses() {
    state.rt.bosses.forEach(function (b) {
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.hitFlash > 0) ctx.globalAlpha = 0.55 + 0.45 * Math.sin(state.time * 40);
      const s = b.squashT > 0 ? 1 + 0.35 * Math.sin(b.squashT * 35) : 1;
      ctx.scale(1 / Math.max(0.5, s), s);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#1a1a1a';
      ctx.fillStyle = b.flash > 0 ? '#ffffff' : b.def.color;
      const kind = b.def.kind;
      if (kind === 'twin') {
        starShape(0, 0, b.size);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(-6, -4, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(6, -4, 2.4, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'cone') {
        ctx.beginPath();
        ctx.moveTo(-b.size * 0.7, b.size * 0.35);
        ctx.lineTo(b.size * 0.7, b.size * 0.35);
        ctx.lineTo(0, b.size * 0.9);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = b.flash > 0 ? '#ffffff' : '#ffd9a0';
        ctx.beginPath(); ctx.arc(0, 0, b.size * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(-5, -4, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(5, -4, 2, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'cake') {
        [[-b.size * 0.85, b.size * 0.55, b.size * 0.42],
         [-b.size * 0.6, -b.size * 0.1, b.size * 0.32],
         [-b.size * 0.38, -b.size * 0.55, b.size * 0.22]].forEach(function (l, idx) {
          ctx.fillStyle = b.flash > 0 ? '#ffffff' : (idx % 2 ? '#ffd9a0' : b.def.color);
          ctx.fillRect(l[0], l[1], l[2] * 2, l[2] * 0.9);
          ctx.strokeRect(l[0], l[1], l[2] * 2, l[2] * 0.9);
        });
        ctx.strokeStyle = '#1a1a1a';
        ctx.beginPath(); ctx.moveTo(-4, -b.size * 0.55); ctx.lineTo(-4, -b.size * 0.8); ctx.stroke();
        ctx.fillStyle = '#f2a03c';
        ctx.beginPath(); ctx.arc(-4, -b.size * 0.85, 2, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'guardian') {
        ctx.beginPath(); ctx.arc(0, 0, b.size * 0.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const aa = i * Math.PI / 4 + state.time * 0.5;
          ctx.beginPath();
          ctx.moveTo(Math.cos(aa) * b.size * 0.75, Math.sin(aa) * b.size * 0.75);
          ctx.lineTo(Math.cos(aa) * b.size * 1.05, Math.sin(aa) * b.size * 1.05);
          ctx.stroke();
        }
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(-5, -4, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(5, -4, 2, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'shadow') {
        ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.arc(0, 0, b.size * 0.75, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(-6, -4, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(6, -4, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(155,89,182,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, b.size * 0.95 + Math.sin(state.time * 4) * 4, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(0, 0, b.size * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(-7, -6, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(7, -6, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0, 6, 6, 0.2, Math.PI - 0.2); ctx.stroke();
      }
      ctx.restore();
    });
  }

  // Boss 前摇提示 + 场地炸弹
  function drawBossFx() {
    const rt = state.rt;
    rt.bossFx.forEach(function (fx) {
      if (fx.kind === 'bomb') {
        const pulse = 0.6 + 0.4 * Math.sin(state.time * 8);
        ctx.strokeStyle = 'rgba(255,111,97,' + (0.5 + 0.4 * pulse) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.radius * 0.5 * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#ff6f61';
        ctx.beginPath(); ctx.arc(fx.x, fx.y, 7, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
    });
    rt.bosses.forEach(function (b) {
      const te = b.telegraph;
      if (!te) return;
      if (te.kind === 'slam' || te.kind === 'bomb') {
        ctx.strokeStyle = 'rgba(255,80,80,0.7)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.arc(te.x || b.x, te.y || b.y, b.size * 0.8, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#e74c3c';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', te.x || b.x, (te.y || b.y) - b.size);
      } else if (te.kind === 'dash') {
        ctx.strokeStyle = 'rgba(255,200,80,0.8)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + Math.cos(te.a) * 160, b.y + Math.sin(te.a) * 160);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (te.kind === 'beam' || te.kind === 'cross') {
        ctx.strokeStyle = 'rgba(255,217,160,0.6)';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + Math.cos(b.aim || 0) * 300, b.y + Math.sin(b.aim || 0) * 300);
        ctx.stroke();
      }
    });
  }

  // Boss 血条：底部多阶段分段
  function drawBossHpBar() {
    const rt = state.rt;
    if (!rt.bosses.length) return;
    const total = rt.bosses.reduce(function (s, b) { return s + b.maxHp; }, 0);
    const cur = rt.bosses.reduce(function (s, b) { return s + Math.max(0, b.hp); }, 0);
    const cx = CONFIG.ROOM.w / 2, y = CONFIG.ROOM.h - 26;
    const W = 320, H = 12;
    ctx.fillStyle = '#faf8f5';
    ctx.fillRect(cx - W / 2, y, W, H);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - W / 2, y, W, H);
    const phases = Math.max(2, (rt.bosses[0].def.phasePct || []).length + 1);
    const segW = W / phases;
    const cols = ['#ff6f91', '#f2a03c', '#f2d94e', '#9b59b6'];
    for (let i = 0; i < phases; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(cx - W / 2 + i * segW, y, segW, H);
    }
    const fillW = W * Math.max(0, Math.min(1, cur / total));
    ctx.fillStyle = '#4a90e2';
    ctx.fillRect(cx - W / 2, y, fillW, H);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - W / 2, y, W, H);
    ctx.fillStyle = '#1a1a1a';
    ctx.font = '13px "Comic Sans MS", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(rt.bosses[0].name, cx, y - 4);
  }

  // 每帧实体重叠分离：怪物-怪物各推一半，角色-怪物仅推怪物，完全重合兜底弹开
  function separateEntities(room) {
    const rt = state.rt;
    const p = state.player;
    const wall = CONFIG.ROOM.wall;
    const ms = rt.monsters;
    const pr = CONFIG.PLAYER.r;

    // 怪物-怪物
    for (let i = 0; i < ms.length; i++) {
      for (let j = i + 1; j < ms.length; j++) {
        const a = ms[i], b = ms[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const sum = a.size + b.size;
        const d = Math.hypot(dx, dy);
        if (d < sum) {
          if (d > 0.001) {
            const push = (sum - d) / 2;
            const nx = dx / d, ny = dy / d;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
          } else {
            a.x -= sum / 2 + 1;
            b.x += sum / 2 + 1;
          }
        }
      }
    }

    // 角色-怪物：怪物被完整推开（角色优先级更高）
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      const dx = m.x - p.x, dy = m.y - p.y;
      const sum = m.size + pr;
      const d = Math.hypot(dx, dy);
      if (d < sum) {
        if (d > 0.001) {
          const push = sum - d;
          m.x += dx / d * push;
          m.y += dy / d * push;
        } else {
          m.x += sum + 1; // 完全重合兜底：沿 +x 弹开
        }
      }
    }

    // 兜底钳制：房间边界 + 障碍物表面回推
    ms.forEach(function (m) {
      m.x = Math.max(wall + m.size, Math.min(room.w - wall - m.size, m.x));
      m.y = Math.max(wall + m.size, Math.min(room.h - wall - m.size, m.y));
      if (ObstacleSystem.collides(room, m.x, m.y, m.size)) {
        for (let step = 2; step <= m.size + 12; step += 2) {
          const cands = [[m.x + step, m.y], [m.x - step, m.y], [m.x, m.y + step], [m.x, m.y - step]];
          let free = null;
          for (let c = 0; c < cands.length; c++) {
            const cx = cands[c][0], cy = cands[c][1];
            if (cx > wall + m.size && cx < room.w - wall - m.size &&
                cy > wall + m.size && cy < room.h - wall - m.size &&
                !ObstacleSystem.collides(room, cx, cy, m.size)) {
              free = cands[c];
              break;
            }
          }
          if (free) { m.x = free[0]; m.y = free[1]; break; }
        }
      }
    });
  }

  function updateMonsterAI(m, dt, room) {
    const def = CONFIG.MONSTERS[m.type];
    const p = state.player;
    const wall = CONFIG.ROOM.wall;
    const speedMul = (m.stunT > 0 ? 0 : 1) * (m.slowT > 0 ? (m.slowMul || 0.6) : 1);

    function move(dx, dy) {
      let blocked = false;
      if (dx !== 0 && !ObstacleSystem.collides(room, m.x + dx, m.y, m.size) &&
          m.x + dx > wall + m.size && m.x + dx < room.w - wall - m.size) {
        m.x += dx;
      } else if (dx !== 0) blocked = true;
      if (dy !== 0 && !ObstacleSystem.collides(room, m.x, m.y + dy, m.size) &&
          m.y + dy > wall + m.size && m.y + dy < room.h - wall - m.size) {
        m.y += dy;
      } else if (dy !== 0) blocked = true;
      return blocked;
    }

    if (m.type === 'bubble') {
      m.turnT -= dt;
      if (m.turnT <= 0) {
        m.dir = Math.random() * Math.PI * 2;
        m.turnT = def.turnInterval * (0.6 + Math.random() * 0.8);
      }
      if (move(Math.cos(m.dir) * m.speed * speedMul * dt, Math.sin(m.dir) * m.speed * speedMul * dt)) {
        m.dir = Math.random() * Math.PI * 2;
      }
    } else if (m.type === 'jump') {
      m.stateT -= dt;
      if (m.phase === 'stand') {
        if (m.stateT <= 0) {
          m.phase = 'air';
          const a = Math.random() * Math.PI * 2;
          m.vx = Math.cos(a) * def.jumpSpeed;
          m.vy = Math.sin(a) * def.jumpSpeed;
          m.stateT = def.airTime;
        }
      } else if (m.phase === 'air') {
        if (move(m.vx * dt, m.vy * dt) || m.stateT <= 0) {
          m.phase = 'land';
          m.stateT = def.landPause;
        }
      } else if (m.stateT <= 0) {
        m.phase = 'stand';
        m.stateT = def.chargeTime;
      }
    } else if (m.type === 'cotton') {
      const a = Math.atan2(p.y - m.y, p.x - m.x);
      move(Math.cos(a) * m.speed * speedMul * dt, Math.sin(a) * m.speed * speedMul * dt);
    } else if (m.type === 'sneeze') {
      m.stateT -= dt;
      if (m.phase === 'drift') {
        const a = Math.atan2(p.y - m.y, p.x - m.x);
        move(Math.cos(a) * m.speed * 0.5 * speedMul * dt, Math.sin(a) * m.speed * 0.5 * speedMul * dt);
        if (m.stateT <= 0) { m.phase = 'charge'; m.stateT = def.charge; m.face = a; }
      } else if (m.phase === 'charge') {
        if (m.stateT <= 0) { m.phase = 'dash'; m.stateT = def.dashTime; }
      } else if (m.phase === 'dash') {
        if (move(Math.cos(m.face) * def.dashSpeed * dt, Math.sin(m.face) * def.dashSpeed * dt) || m.stateT <= 0) {
          m.phase = 'stun';
          m.stateT = def.stun;
        }
      } else if (m.stateT <= 0) {
        m.phase = 'drift';
        m.stateT = def.dashCdMin + Math.random() * (def.dashCdMax - def.dashCdMin);
      }
    } else if (m.type === 'lantern') {
      m.stateT -= dt;
      if (m.phase === 'idle') {
        if (m.stateT <= 0) {
          m.phase = 'charge';
          m.stateT = def.charge;
          m.aim = Math.atan2(p.y - m.y, p.x - m.x);
        }
      } else if (m.phase === 'charge') {
        if (m.stateT <= 0) {
          m.phase = 'fire';
          m.stateT = def.laserDur;
          state.rt.lasers.push({ x: m.x, y: m.y, angle: m.aim, life: def.laserDur, dmg: def.laserDmg });
        }
      } else if (m.stateT <= 0) {
        m.phase = 'idle';
        m.stateT = def.fireCd;
      }
    } else if (m.type === 'rolling') {
      const a = Math.atan2(p.y - m.y, p.x - m.x);
      move(Math.cos(a) * m.speed * dt, Math.sin(a) * m.speed * dt);
      m.trailT = (m.trailT || 0) + dt;
      if (m.trailT >= def.trailEvery) {
        m.trailT = 0;
        state.rt.stains.push({ x: m.x, y: m.y, r: 20, type: 'sugar', t: 0, life: 2.5 });
      }
    } else if (m.type === 'knight') {
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      const faceA = Math.atan2(p.y - m.y, p.x - m.x);
      m.face = Math.cos(faceA) >= 0 ? 1 : -1;
      if (d < def.meleeRange) {
        move(Math.cos(faceA) * m.speed * 0.7 * speedMul * dt, Math.sin(faceA) * m.speed * 0.7 * speedMul * dt);
        if (m.swingT < 0) {
          m.swingT = def.windup;
          m.swingA = faceA;
        } else {
          m.swingT -= dt;
          if (m.swingT <= 0) {
            m.swingT = -1;
            if (d < def.slashRange && Math.abs(normAngle(faceA - m.swingA)) < def.slashArc && (state.invuln || 0) <= 0) {
              damagePlayer(def.slashDmg || 3, m.x, m.y);
            }
          }
        }
      } else {
        move(Math.cos(faceA) * m.speed * 0.5 * speedMul * dt, Math.sin(faceA) * m.speed * 0.5 * speedMul * dt);
        m.candyT -= dt;
        if (m.candyT <= 0) {
          m.candyT = def.candyCd;
          state.rt.enemyBullets.push({
            x: m.x, y: m.y,
            vx: Math.cos(faceA) * def.candySpeed, vy: Math.sin(faceA) * def.candySpeed,
            life: 3, r: 7, dmg: def.candyDmg
          });
        }
      }
    } else if (m.type === 'sleep') {
      // 左右摇摆飘行
      m.wob = (m.wob || 0) + dt * 2.4;
      const sway = Math.cos(m.wob) * m.speed * 0.4 * speedMul * dt;
      if (!ObstacleSystem.collides(room, m.x + sway, m.y, m.size)) m.x += sway;
      // 哈欠气泡
      m.yawnT = (m.yawnT || 0) - dt;
      if (m.yawnT <= 0) {
        m.yawnT = def.yawnCdMin + Math.random() * (def.yawnCdMax - def.yawnCdMin);
        const a = Math.atan2(p.y - m.y, p.x - m.x);
        state.rt.enemyBullets.push({
          x: m.x, y: m.y,
          vx: Math.cos(a) * 150, vy: Math.sin(a) * 150,
          life: 3, r: 9, dmg: 0, yawn: true,
          slow: m.yawnSlow, cap: m.yawnCap
        });
      }
    }
  }

  function laserLength(room, l) {
    let best = 1600;
    (room.obstacles || []).forEach(function (o) {
      const dx = o.x - l.x, dy = o.y - l.y;
      const proj = dx * Math.cos(l.angle) + dy * Math.sin(l.angle);
      if (proj <= 0) return;
      const perp = Math.abs(-Math.sin(l.angle) * dx + Math.cos(l.angle) * dy);
      const hitR = o.r * CONFIG.OBSTACLE.hitScale + 8;
      if (perp < hitR) {
        const d2 = Math.sqrt(Math.max(0, hitR * hitR - perp * perp));
        const t = proj - d2;
        if (t > 0 && t < best) best = t;
      }
    });
    return best;
  }

  function updateLasers(dt, room) {
    const rt = state.rt;
    const p = state.player;
    for (let i = rt.lasers.length - 1; i >= 0; i--) {
      const l = rt.lasers[i];
      l.life -= dt;
      if (l.life <= 0) { rt.lasers.splice(i, 1); continue; }
      // 摆动 / 旋转光束（Boss 弹幕）
      if (l.osc) l.angle = l.baseAngle + Math.sin(l.osc.speed * state.time) * l.osc.amp;
      if (l.rot) l.angle += l.rot * dt;
      if ((state.invuln || 0) <= 0) {
        const len = laserLength(room, l);
        const t = (p.x - l.x) * Math.cos(l.angle) + (p.y - l.y) * Math.sin(l.angle);
        const px = l.x + Math.cos(l.angle) * t;
        const py = l.y + Math.sin(l.angle) * t;
        if (t >= 0 && t <= len && Math.hypot(p.x - px, p.y - py) < 18) {
          damagePlayer(l.dmg, l.x, l.y);
        }
      }
    }
  }

  function updateStains(dt, room) {
    const rt = state.rt;
    const p = state.player;
    p.sugarSlow = false;
    for (let i = rt.stains.length - 1; i >= 0; i--) {
      const s = rt.stains[i];
      s.t += dt;
      if (s.life && s.t >= s.life) { rt.stains.splice(i, 1); continue; }
      if (Math.hypot(p.x - s.x, p.y - s.y) < s.r + CONFIG.PLAYER.r) {
        if (s.type === 'honey') p.slowT = 1.5;
        else p.sugarSlow = true;
      }
    }
  }

  function updateEnemyBullets(dt, room) {
    const rt = state.rt;
    const p = state.player;
    const wall = CONFIG.ROOM.wall;
    for (let i = rt.enemyBullets.length - 1; i >= 0; i--) {
      const b = rt.enemyBullets[i];
      // 追踪弹（暗影追踪手）
      if (b.homing) {
        const cur = Math.atan2(b.vy, b.vx);
        const want = Math.atan2(p.y - b.y, p.x - b.x);
        const na = cur + Math.max(-0.06, Math.min(0.06, normAngle(want - cur)));
        const spd = Math.hypot(b.vx, b.vy) || 120;
        b.vx = Math.cos(na) * spd;
        b.vy = Math.sin(na) * spd;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < wall || b.x > room.w - wall || b.y < wall || b.y > room.h - wall ||
          ObstacleSystem.collides(room, b.x, b.y, b.r)) {
        rt.enemyBullets.splice(i, 1);
        continue;
      }
      // 泡泡护盾（b7）：拦截敌弹（含哈欠气泡），每颗挡 2 次后碎裂
      const st = p._st || computeStats();
      if (st.bubbleShield && rt.shieldBubbles.length) {
        let blocked = false;
        for (let k = rt.shieldBubbles.length - 1; k >= 0; k--) {
          const sb = rt.shieldBubbles[k];
          const sx = p.x + Math.cos(sb.angle) * CONFIG.SHIELD.radius;
          const sy = p.y + Math.sin(sb.angle) * CONFIG.SHIELD.radius;
          if (Math.hypot(b.x - sx, b.y - sy) < CONFIG.SHIELD.bubbleR + b.r) {
            sb.hits--;
            burst(sx, sy, '#a8d8f0', 6);
            sfx('hit'); // 护盾泡拦截音
            if (sb.hits <= 0) rt.shieldBubbles.splice(k, 1);
            blocked = true;
            break;
          }
        }
        if (blocked) { rt.enemyBullets.splice(i, 1); continue; }
      }
      if (Math.hypot(p.x - b.x, p.y - b.y) < CONFIG.PLAYER.r + b.r) {
        if (b.yawn) {
          // 哈欠气泡：减速（无伤害），无视无敌帧
          applyYawnSlow(b.slow, b.cap);
        } else if ((state.invuln || 0) <= 0) {
          damagePlayer(b.dmg, b.x, b.y);
        }
        rt.enemyBullets.splice(i, 1);
      }
    }
  }

  function applyYawnSlow(slow, cap) {
    const p = state.player;
    p.yawnT = CONFIG.MONSTERS.sleep.yawnDur;
    p.yawnSlow = Math.min(cap || CONFIG.MONSTERS.sleep.yawnCap, (p.yawnSlow || 0) + (slow || 20));
    GC.toast('哈欠：减速 ' + p.yawnSlow + '%', 'bad');
  }

  function tryTransition(room, mx, my) {
    if ((state.transitionCd || 0) > 0) return false;
    const p = state.player;
    const locked = roomDoorsLocked(room);
    const doors = neighborsOf(room, state.rooms);
    const Wc = CONFIG.ROOM.w, Hc = CONFIG.ROOM.h;
    const dw = CONFIG.ROOM.doorW / 2, dh = CONFIG.ROOM.doorH / 2;
    const depth = CONFIG.DOOR_DEPTH;
    const checks = [
      { dir: 'up', nb: doors.up, okDir: my < 0, inZone: function () { return p.y < depth && Math.abs(p.x - Wc / 2) < dw; } },
      { dir: 'down', nb: doors.down, okDir: my > 0, inZone: function () { return p.y > Hc - depth && Math.abs(p.x - Wc / 2) < dw; } },
      { dir: 'left', nb: doors.left, okDir: mx < 0, inZone: function () { return p.x < depth && Math.abs(p.y - Hc / 2) < dh; } },
      { dir: 'right', nb: doors.right, okDir: mx > 0, inZone: function () { return p.x > Wc - depth && Math.abs(p.y - Hc / 2) < dh; } }
    ];
    for (let i = 0; i < checks.length; i++) {
      const c = checks[i];
      if (c.nb && !locked && c.okDir && c.inZone()) {
        enterRoom(c.nb.id, c.dir);
        return true;
      }
    }
    return false;
  }

  function update(dt) {
    if (!state || state.ended || !running) return;
    state.time += dt;
    state.hurtShakeT = Math.max(0, (state.hurtShakeT || 0) - dt);
    state.hurtCount = Math.max(0, (state.hurtCount || 0) - dt * 2); // 连续掉血计数衰减
    const room = currentRoom();
    const p = state.player;
    const rt = state.rt;
    const wall = CONFIG.ROOM.wall;

    // Boss 房警戒区踏入提示（每进入一次房间触发一次，纯文字浮窗）
    if (state.bossWarnedId !== room.id && inBossWarningZone(room, p.x, p.y)) {
      state.bossWarnedId = room.id;
      GC.toast('即将开启Boss战斗，做好准备！', 'bad');
    }

    // 减速状态（蜂蜜渍 / 糖粉痕迹）
    p.slowT = Math.max(0, (p.slowT || 0) - dt);
    if (p.yawnT > 0) {
      p.yawnT -= dt;
      if (p.yawnT <= 0) p.yawnSlow = 0;
    }
    const speedMul = (p.slowT > 0 ? 0.6 : (p.sugarSlow ? 0.75 : 1)) * (1 - (p.yawnSlow || 0) / 100);

    // WASD 移动 + 受击击退位移 + 边界钳制（不可穿墙）
    let mx = 0, my = 0;
    if (moveJoy.active && moveJoy.mag > 0) {
      mx = moveJoy.x;
      my = moveJoy.y;
    } else {
      if (keys['KeyW']) my -= 1;
      if (keys['KeyS']) my += 1;
      if (keys['KeyA']) mx -= 1;
      if (keys['KeyD']) mx += 1;
    }
    const moveMag = moveJoy.active ? Math.max(0.18, moveJoy.mag) : 1;
    const ml = Math.hypot(mx, my) || 1;
    const stepX = (mx / ml) * CONFIG.PLAYER.speed * speedMul * moveMag * dt + (state.knockX || 0) * dt;
    const stepY = (my / ml) * CONFIG.PLAYER.speed * speedMul * moveMag * dt + (state.knockY || 0) * dt;
    const pr = CONFIG.PLAYER.r;
    const obsX = ObstacleSystem.collides(room, p.x + stepX, p.y, pr);
    if (!obsX && !collidesMonster(room, p.x + stepX, p.y, pr)) {
      p.x += stepX;
    } else if (!obsX && stepX !== 0) {
      // 被怪物阻挡：沿移动方向小幅挤开（单帧 ≤ PUSH_STEP，不穿怪）
      const dir = stepX > 0 ? 1 : -1;
      const push = Math.min(Math.abs(stepX), CONFIG.PUSH_STEP);
      const cx = p.x + stepX;
      let pushed = 0;
      for (let i = 0; i < state.rt.monsters.length; i++) {
        const m = state.rt.monsters[i];
        if (Math.hypot(cx - m.x, p.y - m.y) < pr + m.size) {
          const nx = m.x + dir * push;
          if (nx > wall + m.size && nx < room.w - wall - m.size &&
              !ObstacleSystem.collides(room, nx, m.y, m.size)) {
            m.x = nx;
            pushed = push;
          }
        }
      }
      if (pushed > 0) p.x += dir * pushed;
    }
    const obsY = ObstacleSystem.collides(room, p.x, p.y + stepY, pr);
    if (!obsY && !collidesMonster(room, p.x, p.y + stepY, pr)) {
      p.y += stepY;
    } else if (!obsY && stepY !== 0) {
      const dir = stepY > 0 ? 1 : -1;
      const push = Math.min(Math.abs(stepY), CONFIG.PUSH_STEP);
      const cy = p.y + stepY;
      let pushed = 0;
      for (let i = 0; i < state.rt.monsters.length; i++) {
        const m = state.rt.monsters[i];
        if (Math.hypot(p.x - m.x, cy - m.y) < pr + m.size) {
          const ny = m.y + dir * push;
          if (ny > wall + m.size && ny < room.h - wall - m.size &&
              !ObstacleSystem.collides(room, m.x, ny, m.size)) {
            m.y = ny;
            pushed = push;
          }
        }
      }
      if (pushed > 0) p.y += dir * pushed;
    }
    p.x = Math.max(wall + CONFIG.PLAYER.r, Math.min(CONFIG.ROOM.w - wall - CONFIG.PLAYER.r, p.x));
    p.y = Math.max(wall + CONFIG.PLAYER.r, Math.min(CONFIG.ROOM.h - wall - CONFIG.PLAYER.r, p.y));
    // 击退衰减
    const kd = Math.exp(-dt / CONFIG.PLAYER.knockT);
    state.knockX = (state.knockX || 0) * kd;
    state.knockY = (state.knockY || 0) * kd;
    if (Math.abs(state.knockX) < 1 && Math.abs(state.knockY) < 1) { state.knockX = 0; state.knockY = 0; }

    state.shotCd = Math.max(0, (state.shotCd || 0) - dt);
    state.transitionCd = Math.max(0, (state.transitionCd || 0) - dt);
    state.invuln = Math.max(0, (state.invuln || 0) - dt);

    // 长按方向键连发：以按下顺序栈顶为准，换向无缝衔接
    if (state.heldFire.length && state.shotCd <= 0) {
      const code = state.heldFire[state.heldFire.length - 1];
      if (keys[code]) {
        const st = p._st || computeStats();
        if (st.attackMode === 'laser') {
          if (st.laserPulse) updatePulseAttack(code, dt);
          else updateLaserAttack(code, dt);
        } else {
          // 瞌睡云光环：范围内射速降低
          let auraMul = 1;
          rt.monsters.forEach(function (m) {
            if (m.type === 'sleep' &&
                Math.hypot(m.x - p.x, m.y - p.y) < CONFIG.MONSTERS.sleep.auraR + m.size) {
              auraMul = Math.min(auraMul, m.auraFireMul || CONFIG.MONSTERS.sleep.auraFireMul);
            }
          });
          // 光环：射速 -30%（fireCd 除以 0.7 → 变慢）
          state.shotCd = st.fireCd / auraMul;
          fireBullet(code);
        }
      }
    }

    // 玩家子弹：出界/障碍物销毁，命中怪物造成伤害并销毁
    state.bullets.forEach(function (b, i) {
      b.t += dt;
      const st = p._st || computeStats();
      if (b.orbit) {
        // 旋转木马：绕身旋转一周后发射
        b.orbitA += 5.5 * dt;
        b.x = p.x + Math.cos(b.orbitA) * 42;
        b.y = p.y + Math.sin(b.orbitA) * 42;
        if (b.orbitA - b.aim >= Math.PI * 2) {
          b.orbit = false;
          b.vx = Math.cos(b.aim) * st.bulletSpeed;
          b.vy = Math.sin(b.aim) * st.bulletSpeed;
        }
      } else {
        // 追踪（小饼干）
        if (st.homing) {
          let target = null, td = 320;
          state.rt.monsters.forEach(function (m) {
            const d = Math.hypot(m.x - b.x, m.y - b.y);
            if (d < td) { td = d; target = m; }
          });
          if (target) {
            const cur = Math.atan2(b.vy, b.vx);
            const want = Math.atan2(target.y - b.y, target.x - b.x);
            const na = cur + Math.max(-0.04, Math.min(0.04, normAngle(want - cur)));
            b.vx = Math.cos(na) * st.bulletSpeed;
            b.vy = Math.sin(na) * st.bulletSpeed;
          }
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        // 泡泡涡旋（b12）：沿直线推进 + 垂直方向正弦摆动，形成螺旋弹道
        if (b.spiral) {
          if (typeof b.bx !== 'number') { b.bx = b.x; b.by = b.y; }
          else { b.bx += b.vx * dt; b.by += b.vy * dt; }
          const sp = Math.hypot(b.vx, b.vy) || 1;
          const nx = -b.vy / sp, ny = b.vx / sp;
          b.spiralT = (b.spiralT || 0) + dt * CONFIG.BUBBLE.spiralFreq;
          b.x = b.bx + nx * Math.sin(b.spiralT) * CONFIG.BUBBLE.spiralAmp;
          b.y = b.by + ny * Math.sin(b.spiralT) * CONFIG.BUBBLE.spiralAmp;
        }
        // 反弹（弹跳糖）
        const wall = CONFIG.ROOM.wall;
        if ((b.x < wall || b.x > CONFIG.ROOM.w - wall) && b.bounces < st.bounce) {
          b.vx = -b.vx; b.x = Math.max(wall, Math.min(CONFIG.ROOM.w - wall, b.x));
          b.bounces++;
        }
        if ((b.y < wall || b.y > CONFIG.ROOM.h - wall) && b.bounces < st.bounce) {
          b.vy = -b.vy; b.y = Math.max(wall, Math.min(CONFIG.ROOM.h - wall, b.y));
          b.bounces++;
        }
        // 障碍物反弹（弹跳糖）：入射角=反射角，与墙体共用 bounces 上限
        const rock = ObstacleSystem.hitObstacle(room, b.x, b.y, b.r);
        if (rock && b.bounces < st.bounce) {
          const nx = b.x - rock.x, ny = b.y - rock.y;
          const nl = Math.hypot(nx, ny) || 1;
          const ux = nx / nl, uy = ny / nl;
          const dot = b.vx * ux + b.vy * uy;
          b.vx -= 2 * dot * ux;
          b.vy -= 2 * dot * uy;
          const push = ObstacleSystem.hitR(rock) + b.r + 1;
          b.x = rock.x + ux * push;
          b.y = rock.y + uy * push;
          b.bounces++;
        }
        // 火焰痕迹（辣椒糖）
        if (st.trail) {
          // 拖尾降密度：每 0.35s 生成一个火焰，稀疏不连成实心光束
          b.trailT = (b.trailT || 0) + dt;
          if (b.trailT >= 0.35) {
            b.trailT = 0;
            state.rt.flames.push({ x: b.x, y: b.y, life: 3, t: 0, src: b });
          }
        }
      }
      b.life -= dt;
      // 旋转木马：环绕阶段屏蔽墙体/障碍物碰撞（仅视觉环绕），发射后恢复正常判定
      if (b.life <= 0 || (!b.orbit && (b.x < wall || b.x > CONFIG.ROOM.w - wall ||
          b.y < wall || b.y > CONFIG.ROOM.h - wall ||
          ObstacleSystem.collides(room, b.x, b.y, b.r)))) {
        // 爆裂泡泡（b10）：到达终点（寿命/墙/障碍物）时爆炸
        if (b.burst) explodeBubble(b.x, b.y, st, room);
        state.bullets.splice(i, 1);
        return;
      }
      if (!b.orbit) {
        // 目标统一：普通怪物 + Boss 均可被泡泡命中
        const targets = rt.monsters.slice();
        rt.bosses.forEach(function (bo) { targets.push(bo); });
        for (let j = 0; j < targets.length; j++) {
          const m = targets[j];
          if (m.hp <= 0) continue;
          if (Math.hypot(b.x - m.x, b.y - m.y) < (m.size || 20) + b.r) {
            // 穿透泡泡（b9）：同一敌人不重复命中
            if (b.hitIds && b.hitIds.indexOf(m) !== -1) continue;
            const dmg = b.crit ? b.dmg * 2 : b.dmg;
            if (m.def) damageBoss(m, dmg);
            else damageMonster(m, dmg, b.vx, b.vy);
            if (b.burst) explodeBubble(b.x, b.y, st, room);
            // 穿透：继续飞行（不销毁），记录已命中敌人
            if (b.pen > 0 && !(b.canSplit && st.split)) {
              b.pen--;
              if (!b.hitIds) b.hitIds = [];
              b.hitIds.push(m);
              burst(b.x, b.y, '#9bd8ff', 5);
              // 穿透次数耗尽后销毁
              if (b.pen <= 0) {
                state.bullets.splice(i, 1);
                return;
              }
              continue;
            }
            // 分裂（星星糖）：仅原始泡泡可分裂，子泡命中不再分裂
            if (b.canSplit && st.split) {
              const child = function (sign) {
                state.bullets.push({
                  x: b.x, y: b.y,
                  vx: Math.cos(b.aim + sign * 0.35) * st.bulletSpeed,
                  vy: Math.sin(b.aim + sign * 0.35) * st.bulletSpeed,
                  life: st.bulletLife, r: Math.max(4, b.r * 0.6),
                  dmg: b.dmg * 0.5, crit: false,
                  bounces: b.bounces, orbit: false, aim: b.aim, t: 0,
                  color: b.color, star: true, canSplit: false, trailT: 0,
                  pen: 0, hitIds: null, burst: !!st.burst, spiral: !!st.spiral, burned: []
                });
              };
              child(1); child(-1);
            }
            state.bullets.splice(i, 1);
            return;
          }
        }
      }
    });

    // 怪物 AI 与接触伤害
    updateMonsters(dt, room);
    // 实体重叠分离：防穿模、防卡死
    separateEntities(room);
    // 火焰痕迹伤害
    updateFlames(dt, room);
    // 星光召唤与激光武器
    updateStars(dt, room);
    updateCreamFairy(dt, room);
    updateBeams(dt, room);
    // 脉冲激光 / 奶油爆破 / 泡泡护盾
    updatePulseBolts(dt, room);
    updateBombs(dt, room);
    updateCreamFalls(dt, room);
    updateShieldBubbles(dt);
    updateOrbitBubbles(dt, room);
    updateBosses(dt, room);

    // 受击反馈层：泛红遮罩衰减
    updateHurtVignette(dt);

    // 掉落物：弹起动画 + 蝴蝶结吸附 + 自动拾取
    const pst = p._st || computeStats();
    rt.pickups.forEach(function (pk, i) {
      pk.t = (pk.t || 0) + dt;
      if (typeof pk.y0 !== 'number') { pk.y0 = pk.y; pk.vy = -120; pk.grounded = false; }
      if (!pk.grounded) {
        pk.vy += 520 * dt;
        pk.y += pk.vy * dt;
        if (pk.y >= pk.y0) {
          pk.y = pk.y0;
          if (Math.abs(pk.vy) > 60) pk.vy = -pk.vy * 0.35;
          else { pk.vy = 0; pk.grounded = true; }
        }
      }
      const dist = Math.hypot(p.x - pk.x, p.y - pk.y);
      if (pst.magnet && dist < 120 && dist > 4) {
        const a = Math.atan2(p.y - pk.y, p.x - pk.x);
        pk.x += Math.cos(a) * 260 * dt;
        pk.y += Math.sin(a) * 260 * dt;
      }
      if (Math.hypot(p.x - pk.x, p.y - pk.y) < CONFIG.PLAYER.r + 16) {
        if (applyPickup(pk)) rt.pickups.splice(i, 1);
      }
    });

    // 蜂蜜渍 / 糖粉痕迹减速
    updateStains(dt, room);

    // 敌人弹（骑士糖豆）
    updateEnemyBullets(dt, room);

    // 灯笼鱼追踪激光
    updateLasers(dt, room);

    // 道具提示（E 键交互）
    updateItemTip();

    // 伤害数字上飘
    rt.dmgTexts.forEach(function (d, i) {
      d.t += dt;
      d.y -= 30 * dt;
      if (d.t >= 0.6) rt.dmgTexts.splice(i, 1);
    });
    // 拾取光晕扩散
    rt.halos.forEach(function (h, i) {
      h.t += dt;
      if (h.t >= h.life) rt.halos.splice(i, 1);
    });

    // 粒子
    state.particles.forEach(function (pr, i) {
      pr.t += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.t >= pr.life) state.particles.splice(i, 1);
    });

    // 房间怪物清空 → 自动解锁房门 + 概率宝箱
    if (room.type === 'monster' && !room.cleared && rt.monsters.length === 0) {
      if ((rt.wavePending || 0) > 0) {
        // 第 6 关双波次合围：刷出第二波，延迟通关
        const wave = rt.wavePending;
        rt.wavePending = 0;
        const pool = ['bubble', 'jump', 'cotton', 'sneeze', 'rolling', 'knight'];
        for (let i = 0; i < wave; i++) {
          const t = pool[Math.floor(Math.random() * pool.length)];
          const m = makeMonster(t, Math.random() < 0.1,
            room.w / 2 + (Math.random() * 160 - 80), room.h / 2 - 100);
          rt.monsters.push(m);
        }
        GC.toast('暗影涌来更多敌人……', 'bad');
      } else {
        onRoomCleared(room);
      }
    }

    // 门与切房：带移动方向校验，单帧最多一次
    if (tryTransition(room, mx, my)) return;

    // 宝箱 / 洞口 / 封印碎片互动
    if (room.chest && !room.chest.opened &&
        Math.hypot(p.x - room.chest.x, p.y - room.chest.y) < CONFIG.PLAYER.r + 20) {
      openChest(room);
    }
    if (room.pit && Math.hypot(p.x - room.pit.x, p.y - room.pit.y) < 40) {
      nextFloor();
      return;
    }
    if (room.seal && Math.hypot(p.x - room.seal.x, p.y - room.seal.y) < 34) {
      onWin();
      return;
    }
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 140;
      state.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.4 + Math.random() * 0.35, t: 0, color: color
      });
    }
  }

  // 爆裂泡泡（b10）：命中或到达终点后范围爆炸（无 LOS 限制）
  function explodeBubble(x, y, st, room) {
    burst(x, y, '#9bd8ff', 10);
    state.rt.halos.push({ x: x, y: y, r: CONFIG.BUBBLE.burstR, t: 0, life: 0.3, color: '#9bd8ff' });
    state.rt.monsters.slice().forEach(function (m) {
      if (m.hp <= 0) return;
      if (Math.hypot(m.x - x, m.y - y) < CONFIG.BUBBLE.burstR + m.size) {
        damageMonster(m, st.damage, m.x - x, m.y - y);
      }
    });
  }

  /* ================= 绘制 ================= */
  function draw() {
    if (!state) return;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    // 极轻微受击抖动 0.1s（±2px，仅提醒不干扰视线）
    let shX = 0, shY = 0;
    if ((state.hurtShakeT || 0) > 0) {
      shX = Math.random() * 4 - 2;
      shY = Math.random() * 4 - 2;
    }
    ctx.translate(offX + shX, offY + shY);
    ctx.scale(scale, scale);
    const room = currentRoom();
    drawFloor(room);
    drawBossWarnings(room);
    drawPlaceholders(room);
    drawObstacles(room);
    drawStains(room);
    drawItems(room);
    drawPickups();
    if (room.chest) drawChest(room.chest);
    if (room.pit) drawPit(room.pit);
    if (room.seal) drawSeal(room.seal);
    drawMonsters(room);
    drawEnemyBullets();
    drawLasers(room);
    drawFlames();
    drawStars();
    drawCreamFairy();
    drawBeams();
    drawPulseBolts();
    drawShieldBubbles();
    drawOrbitBubbles();
    drawBombs();
    drawBossFx();
    drawBosses();
    drawBossHpBar();
    drawDmgTexts();
    drawHalos();
    drawWalls(room);
    drawBullets();
    drawParticles();
    ctx.restore();
    updatePlayerPos();
  }

  function drawFloor(room) {
    ctx.fillStyle = '#fdf9f0';
    ctx.fillRect(0, 0, room.w, room.h);
    ctx.strokeStyle = 'rgba(26,26,26,0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= room.w; x += 50) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, room.h); ctx.stroke();
    }
    for (let y = 0; y <= room.h; y += 50) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(room.w, y); ctx.stroke();
    }
  }

  function drawPlaceholders(room) {
    const cx = room.w / 2, cy = room.h / 2;
    ctx.textAlign = 'center';
    if (room.type === 'start') {
      // 出生点软垫
      ctx.fillStyle = 'rgba(255,182,193,0.28)';
      ctx.strokeStyle = '#ffb6c1';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 72, 24, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7a746c';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('起点', cx, cy + 6);
    } else if (room.type === 'shop') {
      // 糖果货架占位：货架横线 + 糖果点
      const w = 210, y = cy + 34;
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 2.5;
      ctx.fillRect(cx - w / 2, y - 14, w, 56);
      ctx.strokeRect(cx - w / 2, y - 14, w, 56);
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.8;
      for (let s = 0; s < 3; s++) {
        const ly = y + 2 + s * 14;
        ctx.beginPath();
        ctx.moveTo(cx - w / 2 + 12, ly);
        ctx.lineTo(cx + w / 2 - 12, ly);
        ctx.stroke();
      }
      for (let c = 0; c < 6; c++) {
        const dotX = cx - w / 2 + 34 + (c % 3) * 62;
        const dotY = y - 8 + Math.floor(c / 3) * 14;
        ctx.beginPath();
        ctx.arc(dotX, dotY, 4, 0, Math.PI * 2);
        ctx.fillStyle = c % 2 === 0 ? '#ffb6c1' : '#4a90e2';
        ctx.fill();
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.fillStyle = '#7a746c';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('糖果货架（占位）', cx, y + 50);
    } else if (room.type === 'reward') {
      // 奖励宝箱轮廓 + 星形占位
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 2.5;
      ctx.fillRect(cx - 52, cy + 28, 104, 30);
      ctx.strokeRect(cx - 52, cy + 28, 104, 30);
      ctx.beginPath();
      ctx.moveTo(cx - 52, cy + 28);
      ctx.lineTo(cx, cy + 12);
      ctx.lineTo(cx + 52, cy + 28);
      ctx.stroke();
      ctx.fillStyle = '#e0a800';
      ctx.fillRect(cx - 5, cy + 36, 10, 8);
      ctx.strokeRect(cx - 5, cy + 36, 10, 8);
      drawStar(cx, cy - 8, 24, '#e0a800', true);
      ctx.fillStyle = '#7a746c';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('奖励宝箱（占位）', cx, cy + 72);
    } else if (room.type === 'boss' && !room.bossDefeated) {
      // 中心站位标记：圆环 + 菱形
      ctx.fillStyle = 'rgba(74,144,226,0.10)';
      ctx.strokeStyle = '#4a90e2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,182,193,0.22)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 24);
      ctx.lineTo(cx + 24, cy);
      ctx.lineTo(cx, cy + 24);
      ctx.lineTo(cx - 24, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7a746c';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('Boss 站位', cx, cy + 46);
    }
  }

  function drawStar(x, y, r, color, filled) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 === 0 ? r : r * 0.45;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = filled ? color : '#fff';
    ctx.strokeStyle = color || '#1a1a1a';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }

  function drawObstacles(room) {
    const obs = room.obstacles || [];
    obs.forEach(function (rock, idx) {
      ctx.fillStyle = '#dcd7ce';
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const pts = 8;
      for (let i = 0; i <= pts; i++) {
        const a = (i % pts) / pts * Math.PI * 2;
        const wob = 0.8 + 0.25 * fract(Math.sin(idx * 12.9898 + i * 78.233) * 43758.5453);
        const rx = rock.x + Math.cos(a) * rock.r * wob;
        const ry = rock.y + Math.sin(a) * rock.r * wob;
        if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 手绘裂纹线
      ctx.strokeStyle = 'rgba(26,26,26,0.35)';
      ctx.lineWidth = 1;
      const a1 = fract(Math.sin(idx * 3.7 + 1.3) * 43758.5453) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(rock.x + Math.cos(a1) * rock.r * 0.3, rock.y + Math.sin(a1) * rock.r * 0.3);
      ctx.lineTo(rock.x + Math.cos(a1 + 0.9) * rock.r * 0.7, rock.y + Math.sin(a1 + 0.9) * rock.r * 0.7);
      ctx.stroke();
    });
  }

  /* ---------------- 道具与掉落物绘制 ---------------- */
  function itemColor(id) {
    const map = {
      g1: '#ff9ec2', g2: '#7fd8b0', g8: '#ffb6c1', g9: '#f2d9a0',
      g11: '#ffb6c1', g13: '#f2d9a0', b1: '#4a90e2', b2: '#f2a03c', b3: '#d9a878', b4: '#ff6f61',
      b5: '#4a90e2', b6: '#f2c14e', l1: '#f2c14e', l2: '#c9a7e8', l3: '#e0a800',
      l4: '#ffffff', l5: '#f2d94e', l6: '#a8c8e8', s1: '#c0c0c0', s2: '#a8c8e8',
      s3: '#d5d5d5', s4: '#e0a800', s5: '#d5d5d5', s6: '#f2a03c', s7: '#e0a800', s8: '#9b59b6',
      b7: '#a8d8f0', b8: '#8fd0a8', l7: '#c9a7e8', l8: '#ff8fa3',
      c1: '#ffe9b0', c2: '#f2c14e', c3: '#f2a03c', c4: '#e0a800',
      b9: '#9bd8ff', b10: '#7fc9f2', b11: '#b8e0ff', b12: '#6fb8e8',
      l9: '#ffb6c1', l10: '#f2c14e', l11: '#ffffff', l12: '#ff8fa3'
    };
    return map[id] || '#ffb6c1';
  }

  function starShape(cx, cy, R) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 === 0 ? R : R * 0.45;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawItemShape(id, x, y) {
    const c = itemColor(id);
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#1a1a1a';
    ctx.fillStyle = c;
    if (id === 'b6' || id === 's1' || id === 's4' ||
        id === 's7' || id === 's8') {
      starShape(0, 0, 11);
      ctx.fill(); ctx.stroke();
      if (id === 's7') {
        for (let i = 0; i < 3; i++) {
          const a = i * Math.PI * 2 / 3 + state.time;
          starShape(Math.cos(a) * 16, Math.sin(a) * 16, 4);
          ctx.fillStyle = '#f2c14e'; ctx.fill(); ctx.stroke();
          ctx.fillStyle = c;
        }
      }
    } else if (id === 'g8') {
      ctx.beginPath(); ctx.arc(-6, 0, 5, Math.PI / 2, -Math.PI / 2); ctx.fill();
      ctx.fillRect(-6, -5, 12, 10);
      ctx.beginPath(); ctx.arc(6, 0, 5, -Math.PI / 2, Math.PI / 2); ctx.fill();
      ctx.strokeRect(-6, -5, 12, 10);
      ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(-3, -3); ctx.lineTo(-3, 3);
      ctx.moveTo(3, -3); ctx.lineTo(3, 3);
      ctx.stroke();
    } else if (id === 'l1' || id === 'b4') {
      // 水滴
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.bezierCurveTo(7, -1, 7, 5, 0, 9);
      ctx.bezierCurveTo(-7, 5, -7, -1, 0, -9);
      ctx.fill(); ctx.stroke();
    } else if (id === 'l4') {
      [[-5, 2, 6], [5, 2, 6], [0, -2, 7]].forEach(function (p) {
        ctx.beginPath(); ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
    } else if (id === 'l5') {
      ctx.beginPath();
      ctx.moveTo(2, -9); ctx.lineTo(-4, 1); ctx.lineTo(0, 1);
      ctx.lineTo(-2, 9); ctx.lineTo(5, -2); ctx.lineTo(0, -2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (id === 'b5') {
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + state.time * 0.8;
        ctx.fillStyle = ['#ff6f91', '#f2d94e', '#4a90e2', '#6fae4f'][i];
        starShape(Math.cos(a) * 10, Math.sin(a) * 10, 4);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = c;
      }
    } else if (id === 's5') {
      for (let i = 0; i < 7; i++) {
        const a = i * Math.PI * 2 / 7 + state.time;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 8, Math.sin(a) * 8, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 ? '#fff' : c;
        ctx.fill(); ctx.stroke();
      }
    } else if (id === 's6') {
      ctx.beginPath();
      ctx.moveTo(0, -8); ctx.bezierCurveTo(6, 0, 6, 6, 0, 9);
      ctx.bezierCurveTo(-6, 6, -6, 0, 0, -8);
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#f2a03c';
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(2, 13, 0, 16); ctx.stroke();
    } else if (id === 'l6') {
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(6, 0); ctx.lineTo(0, 9); ctx.lineTo(-6, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (id === 'b7') {
      // 泡泡护盾：三联泡
      [[-6, 2, 7], [6, 2, 7], [0, -4, 8]].forEach(function (p) {
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = 1;
      });
    } else if (id === 'b8') {
      // 三连糖豆：扇形三颗
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.arc(i * 8, i * i * 5 - 4, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (id === 'l7') {
      // 棱镜折射：三角棱镜 + 色散线
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(7, 7); ctx.lineTo(-7, 7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#9b59b6';
      ctx.beginPath(); ctx.moveTo(-8, 9); ctx.lineTo(-4, 12); ctx.stroke();
      ctx.strokeStyle = '#4a90e2';
      ctx.beginPath(); ctx.moveTo(-1, 10); ctx.lineTo(-1, 14); ctx.stroke();
      ctx.strokeStyle = '#6fae4f';
      ctx.beginPath(); ctx.moveTo(6, 9); ctx.lineTo(4, 13); ctx.stroke();
    } else if (id === 'l8') {
      // 脉冲激光：三段光节
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i % 2 ? c : '#ffffff';
        ctx.fillRect(-11 + i * 8, -3, 6, 6);
        ctx.strokeRect(-11 + i * 8, -3, 6, 6);
      }
    } else if (id === 'b9') {
      // 穿透泡泡：半透明亮蓝 + 高光拖尾
      ctx.globalAlpha = 0.65;
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-13, 3); ctx.lineTo(-4, 1); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(-4, -4, 3, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'b10') {
      // 爆裂泡泡：外圈爆裂环
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(74,144,226,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + state.time;
        ctx.beginPath(); ctx.arc(Math.cos(a) * 15, Math.sin(a) * 15, 2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (id === 'b11') {
      // 急速气泡：速度线
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(74,144,226,0.8)';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(-14, -6); ctx.lineTo(-6, -3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, 3); ctx.lineTo(-6, 2); ctx.stroke();
    } else if (id === 'b12') {
      // 泡泡涡旋：螺旋曲线
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const a = i / 20 * Math.PI * 3;
        const px = Math.cos(a) * a * 1.5, py = Math.sin(a) * a * 1.5;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (id === 'l9') {
      // 双束激光：两道平行线
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-8, -7); ctx.lineTo(8, -7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8, 7); ctx.lineTo(8, 7); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-8, -7, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-8, 7, 2, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'l10') {
      // 消融射线：光束 + 溅射星芒
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + state.time * 0.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
        ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
        ctx.stroke();
      }
    } else if (id === 'l11') {
      // 聚焦透镜：高亮白核
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'l12') {
      // 回转扫射：扇形弧线
      ctx.beginPath(); ctx.arc(0, 0, 10, -0.9, 0.9); ctx.stroke();
      const a = state.time * 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); ctx.stroke();
    } else if (id === 'c1' || id === 'c2' || id === 'c3' || id === 'c4') {
      // 奶油炸弹：圆形 + 引信火花
      ctx.beginPath(); ctx.arc(0, 1, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(3, -7); ctx.quadraticCurveTo(7, -10, 4, -13); ctx.stroke();
      ctx.fillStyle = '#f2a03c';
      ctx.beginPath(); ctx.arc(4, -13, 2.4, 0, Math.PI * 2); ctx.fill();
      if (id === 'c2') {
        ctx.strokeStyle = 'rgba(26,26,26,0.5)';
        ctx.beginPath(); ctx.arc(0, 1, 12, 0, Math.PI * 2); ctx.stroke();
      }
      if (id === 'c3') {
        ctx.strokeStyle = '#1a1a1a';
        ctx.beginPath(); ctx.moveTo(-8, 8); ctx.lineTo(-12, 4); ctx.lineTo(-16, 8); ctx.stroke();
      }
      if (id === 'c4') {
        starShape(-7, -7, 4);
        ctx.fillStyle = '#f2d94e'; ctx.fill(); ctx.stroke();
      }
    } else {
      // 默认糖果圆
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(-3, -3, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawItems(room) {
    state.rt.items.forEach(function (it) {
      const bob = Math.sin(state.time * 3 + it.x) * 3;
      const x = it.x, y = it.y + bob;
      ctx.fillStyle = 'rgba(224,168,0,0.14)';
      ctx.beginPath();
      ctx.ellipse(x, y + 14, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawItemShape(it.id, x, y);
      // 开局台座：流派引导小字
      if (it.starter) {
        ctx.fillStyle = 'rgba(120,120,120,0.95)';
        ctx.font = '11px "Comic Sans MS", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        if (it.id === 'b1') {
          ctx.fillText('此流派更适合第一次游玩', x, y + 34);
          ctx.fillText('操作简单容错高', x, y + 47);
        } else {
          ctx.fillText('操作上限更高，可玩性更强', x, y + 34);
        }
      }
    });
  }

  function drawPickups() {
    state.rt.pickups.forEach(function (pk) {
      const bob = pk.grounded ? Math.sin(pk.t * 4) * 2 : 0;
      const y = pk.y + bob;
      if (pk.type === 'coin') {
        ctx.beginPath(); ctx.arc(pk.x, y, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#e0a800'; ctx.fill();
        ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath(); ctx.moveTo(pk.x - 3, y - 3); ctx.lineTo(pk.x - 3, y + 3); ctx.stroke();
      } else {
        ctx.fillStyle = pk.type === 'soul' ? '#4a90e2' : '#ff6f91';
        ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pk.x, y + 8);
        ctx.bezierCurveTo(pk.x - 9, y, pk.x - 5, y - 6, pk.x, y - 1);
        ctx.bezierCurveTo(pk.x + 5, y - 6, pk.x + 9, y, pk.x, y + 8);
        ctx.fill(); ctx.stroke();
      }
    });
  }

  function drawChest(c) {
    const bw = 46, bh = 32;
    const x = c.x - bw / 2, y = c.y - bh / 2;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 2.2;
    if (c.opened) {
      ctx.fillRect(x, y + 8, bw, bh - 8);
      ctx.strokeRect(x, y + 8, bw, bh - 8);
      ctx.save();
      ctx.translate(c.x, y + 8);
      ctx.rotate(-0.38);
      ctx.fillRect(-bw / 2, -10, bw, 10);
      ctx.strokeRect(-bw / 2, -10, bw, 10);
      ctx.restore();
    } else {
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeRect(x, y, bw, bh);
      ctx.beginPath();
      ctx.moveTo(x, y + bh * 0.45);
      ctx.lineTo(x + bw, y + bh * 0.45);
      ctx.stroke();
      ctx.fillStyle = '#e0a800';
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.4;
      ctx.fillRect(c.x - 4, y + bh * 0.45 - 3, 8, 6);
      ctx.strokeRect(c.x - 4, y + bh * 0.45 - 3, 8, 6);
    }
  }

  function drawPit(pit) {
    const pulse = (Math.sin(state.time * 3) + 1) / 2;
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.ellipse(pit.x, pit.y, 46, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffb6c1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(pit.x, pit.y, 38, 14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(74,144,226,' + (0.35 + pulse * 0.3) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(pit.x, pit.y, 30, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▼', pit.x, pit.y + 6);
  }

  function drawSeal(seal) {
    const bob = Math.sin(state.time * 3) * 3;
    const y = seal.y + bob;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#9b59b6';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(seal.x, y, 17, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#8e44ad';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(seal.x, y - 9); ctx.lineTo(seal.x, y + 9);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(seal.x - 6, y - 3); ctx.lineTo(seal.x + 6, y - 3);
    ctx.stroke();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(seal.x - 8, y + 4); ctx.lineTo(seal.x + 8, y + 7);
    ctx.moveTo(seal.x - 8, y + 12); ctx.lineTo(seal.x + 8, y + 7);
    ctx.stroke();
  }

  function drawWalls(room) {
    const w = room.w, h = room.h, wall = CONFIG.ROOM.wall;
    const cx = w / 2, cy = h / 2;
    const dw = CONFIG.ROOM.doorW / 2, dh = CONFIG.ROOM.doorH / 2;
    const n = neighborsOf(room, state.rooms);
    ctx.fillStyle = '#1a1a1a';

    // 上墙
    if (n.up) {
      ctx.fillRect(0, 0, cx - dw, wall);
      ctx.fillRect(cx + dw, 0, w - cx - dw, wall);
    } else {
      ctx.fillRect(0, 0, w, wall);
    }
    // 下墙
    if (n.down) {
      ctx.fillRect(0, h - wall, cx - dw, wall);
      ctx.fillRect(cx + dw, h - wall, w - cx - dw, wall);
    } else {
      ctx.fillRect(0, h - wall, w, wall);
    }
    // 左墙
    if (n.left) {
      ctx.fillRect(0, 0, wall, cy - dh);
      ctx.fillRect(0, cy + dh, wall, h - cy - dh);
    } else {
      ctx.fillRect(0, 0, wall, h);
    }
    // 右墙
    if (n.right) {
      ctx.fillRect(w - wall, 0, wall, cy - dh);
      ctx.fillRect(w - wall, cy + dh, wall, h - cy - dh);
    } else {
      ctx.fillRect(w - wall, 0, wall, h);
    }

    // 墙体内侧 1.5px 描线（贴合全局主线条规范）
    ctx.strokeStyle = 'rgba(26,26,26,0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(wall, wall, w - wall * 2, h - wall * 2);

    drawDoor(room, 'up', n.up, cx, 0);
    drawDoor(room, 'down', n.down, cx, h);
    drawDoor(room, 'left', n.left, 0, cy);
    drawDoor(room, 'right', n.right, w, cy);
  }

  function drawDoor(room, dir, nb, dx, dy) {
    if (!nb) return;
    const wall = CONFIG.ROOM.wall;
    const dw = CONFIG.ROOM.doorW / 2, dh = CONFIG.ROOM.doorH / 2;
    const horizontal = dir === 'up' || dir === 'down';
    const locked = roomDoorsLocked(room);
    // 房门类型标识：仅已探索的邻居显示类型色，未探索保持默认黑色
    const typeColor = (function () {
      if (!nb || state.explored.indexOf(nb.id) === -1) return '#1a1a1a';
      if (nb.type === 'boss') return '#e74c8b';
      if (nb.type === 'reward') return '#e0a800';
      if (nb.type === 'shop') return '#9b59b6';
      return '#1a1a1a';
    })();
    const px = horizontal ? dx - dw : dx - wall / 2;
    const py = horizontal ? dy - wall / 2 : dy - dh;
    const pw = horizontal ? CONFIG.ROOM.doorW : wall;
    const ph = horizontal ? wall : CONFIG.ROOM.doorH;
    const cx = dx, cy = dy;
    const isBoss = nb.type === 'boss' && !nb.bossDefeated;

    // Boss 门：红色柔光外发光 + 漂浮微粒（纯绘制）
    if (isBoss) {
      ctx.strokeStyle = 'rgba(231,76,139,0.35)';
      ctx.lineWidth = 8;
      ctx.strokeRect(px - 2, py - 2, pw + 4, ph + 4);
      for (let k = 0; k < 3; k++) {
        const pha = state.time * 1.4 + k * Math.PI * 2 / 3;
        const gx = cx + Math.cos(pha) * (pw / 2 + 6);
        const gy = cy + Math.sin(pha) * (ph / 2 + 6);
        ctx.fillStyle = 'rgba(255,90,120,0.8)';
        ctx.beginPath(); ctx.arc(gx, gy, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.fillStyle = locked ? '#f0ede7' : 'rgba(74,144,226,0.16)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = typeColor;
    ctx.lineWidth = isBoss ? 3.8 : 1.8;
    ctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);

    if (locked) {
      // 封闭横条 + 极简挂锁
      ctx.strokeStyle = '#b9b4ae';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(px + 4, cy);
      ctx.lineTo(px + pw - 4, cy);
      ctx.stroke();
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(cx - 8, cy - 2, 16, 13);
      ctx.beginPath();
      ctx.arc(cx, cy - 2, 5.5, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(cx, cy + 4, 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 出口箭头
      ctx.fillStyle = typeColor;
      ctx.beginPath();
      if (dir === 'up') {
        ctx.moveTo(cx, cy - 6); ctx.lineTo(cx - 6, cy + 4); ctx.lineTo(cx + 6, cy + 4);
      } else if (dir === 'down') {
        ctx.moveTo(cx, cy + 6); ctx.lineTo(cx - 6, cy - 4); ctx.lineTo(cx + 6, cy - 4);
      } else if (dir === 'left') {
        ctx.moveTo(cx - 6, cy); ctx.lineTo(cx + 4, cy - 6); ctx.lineTo(cx + 4, cy + 6);
      } else {
        ctx.moveTo(cx + 6, cy); ctx.lineTo(cx - 4, cy - 6); ctx.lineTo(cx - 4, cy + 6);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // Boss 房地面警戒：门前半透红矩形（呼吸闪烁）+ 「⚠️ BOSS 决战房间」文字
  function drawBossWarnings(room) {
    const doors = neighborsOf(room, state.rooms);
    const cx = room.w / 2, cy = room.h / 2;
    const dw = CONFIG.ROOM.doorW / 2, dh = CONFIG.ROOM.doorH / 2;
    const breathe = 0.2 + 0.15 * (0.5 + 0.5 * Math.sin(state.time * 2.4));
    const checks = [
      // 区域中心与房门入口中心一致、宽度与门宽匹配（±doorW/2 居中）
      { nb: doors.up, x: cx - CONFIG.ROOM.doorW / 2, y: 0, w: CONFIG.ROOM.doorW, h: 80, horiz: true, up: true },
      { nb: doors.down, x: cx - CONFIG.ROOM.doorW / 2, y: room.h - 80, w: CONFIG.ROOM.doorW, h: 80, horiz: true, up: false },
      { nb: doors.left, x: 0, y: cy - CONFIG.ROOM.doorH / 2, w: 80, h: CONFIG.ROOM.doorH, horiz: false, up: false },
      { nb: doors.right, x: room.w - 80, y: cy - CONFIG.ROOM.doorH / 2, w: 80, h: CONFIG.ROOM.doorH, horiz: false, up: false }
    ];
    checks.forEach(function (c) {
      if (!c.nb || c.nb.type !== 'boss' || c.nb.bossDefeated) return;
      ctx.globalAlpha = breathe;
      ctx.fillStyle = 'rgba(220,30,30,0.25)';
      ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(220,30,30,0.55)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.fillStyle = '#d43a3a';
      ctx.font = 'bold 15px "Comic Sans MS", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      let tx, ty;
      if (c.horiz) { tx = c.x + c.w / 2; ty = c.up ? 46 : room.h - 42; }
      else { tx = c.nb === doors.left ? 34 : room.w - 34; ty = c.y + c.h / 2; }
      ctx.fillText('⚠️ BOSS 决战房间', tx, ty);
    });
  }

  // 玩家是否踏入 Boss 门前警戒区（返回 true 表示在警戒矩形内）
  function inBossWarningZone(room, px, py) {
    const doors = neighborsOf(room, state.rooms);
    const cx = room.w / 2, cy = room.h / 2;
    const dw = CONFIG.ROOM.doorW / 2, dh = CONFIG.ROOM.doorH / 2;
    const boss = function (nb) { return nb && nb.type === 'boss' && !nb.bossDefeated; };
    if (boss(doors.up) && py < 88 && Math.abs(px - cx) < dw) return true;
    if (boss(doors.down) && py > room.h - 88 && Math.abs(px - cx) < dw) return true;
    if (boss(doors.left) && px < 88 && Math.abs(py - cy) < dh) return true;
    if (boss(doors.right) && px > room.w - 88 && Math.abs(py - cy) < dh) return true;
    return false;
  }

  function drawBullets() {
    state.bullets.forEach(function (b) {
      const critGold = b.crit;
      const r = b.r || CONFIG.FIRE.r;
      // 穿透泡泡（b9）：半透明亮蓝 + 高光拖尾
      const penBlue = (b.pen || 0) > 0;
      const fill = penBlue ? 'rgba(155,216,255,0.55)'
        : (critGold ? 'rgba(224,168,0,0.7)' : (b.color || 'rgba(74,144,226,0.55)'));
      const stroke = penBlue ? '#6fb8e8'
        : (critGold ? '#b8860b' : (b.color ? '#1a1a1a' : 'rgba(30,80,160,0.9)'));
      if (b.star) {
        starShape(b.x, b.y, r);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        if (penBlue) {
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(b.x - r - 5, b.y + 2); ctx.lineTo(b.x - r + 1, b.y); ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        if (penBlue) {
          // 高光拖尾
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(b.x - r - 5, b.y + 2); ctx.lineTo(b.x - r + 1, b.y); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.arc(b.x - r * 0.3, b.y - r * 0.3, r * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function drawFlames() {
    state.rt.flames.forEach(function (f) {
      const alpha = Math.max(0, 1 - f.t / f.life);
      if (f.kind === 'wing') {
        // 棉花糖翅膀：粉白跳动小火苗 + 明灭呼吸
        const breathe = 0.7 + 0.3 * Math.sin(state.time * 6 + (f.seed || 0));
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = 'rgba(255,182,193,0.85)';
        ctx.beginPath(); ctx.arc(f.x, f.y, 12 * breathe, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(f.x - 2, f.y - 3, 6 * breathe, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,143,163,0.7)';
        ctx.beginPath();
        ctx.moveTo(f.x - 5 * breathe, f.y + 8 * breathe);
        ctx.quadraticCurveTo(f.x, f.y - 10 * breathe, f.x + 5 * breathe, f.y + 8 * breathe);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = alpha * 0.8;
        ctx.fillStyle = '#ff6f61';
        ctx.beginPath(); ctx.arc(f.x, f.y, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f2d94e';
        ctx.beginPath(); ctx.arc(f.x - 3, f.y - 3, 11, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
  }

  function drawStars() {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    const radius = st.starOrbitGuard ? 55 : 46;
    rt.stars.forEach(function (s) {
      const sx = p.x + Math.cos(s.angle) * radius;
      const sy = p.y + Math.sin(s.angle) * radius;
      const color = st.starPurple ? '#9b59b6' : (st.starSlow ? '#d5d5d5' :
        (st.starOrbitGuard ? '#e0a800' : (state.player.items.indexOf('s2') !== -1 ? '#a8c8e8' : '#c0c0c0')));
      starShape(sx, sy, 8);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
    rt.starBolts.forEach(function (b) {
      starShape(b.x, b.y, 5);
      ctx.fillStyle = '#f2d94e';
      ctx.fill();
      ctx.strokeStyle = '#1a1a1a';
      ctx.stroke();
    });
  }

  // 奶油小精灵：淡奶油小圆球 + 迷你奶油顶 + 上下浮动 + 抬手姿态
  function drawCreamFairy() {
    const f = state.rt.creamFairy;
    if (!f) return;
    const p = state.player;
    const fx = p.x + Math.cos(f.angle) * 44;
    const fy = p.y + Math.sin(f.angle) * 44 + Math.sin(f.bob) * 5;
    const lift = (f.windup || 0) > 0 ? 3 : 0;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // 迷你奶油顶
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath(); ctx.arc(0, -5, 5, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#f2a03c';
    ctx.beginPath(); ctx.arc(0, -5, 2.3, 0, Math.PI * 2); ctx.fill();
    // 眼睛
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(-2.6, 1, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(2.6, 1, 1.2, 0, Math.PI * 2); ctx.fill();
    // 抬手小手臂
    if (lift > 0) {
      ctx.strokeStyle = '#d9b98a';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(5, 3); ctx.lineTo(9, -4 - lift); ctx.stroke();
    }
    ctx.restore();
  }

  function drawBeams() {
    const rt = state.rt;
    rt.beams.forEach(function (b) {
      const len = beamLength(currentRoom(), b);
      const x2 = b.x + Math.cos(b.angle) * len;
      const y2 = b.y + Math.sin(b.angle) * len;
      // 外层柔光晕
      ctx.strokeStyle = 'rgba(255,143,163,0.18)';
      ctx.lineWidth = b.width + 12;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(x2, y2); ctx.stroke();
      // 中心亮 → 两侧主题色的渐变核心
      const g = ctx.createLinearGradient(b.x, b.y, x2, y2);
      if (b.prism) {
        // 棱镜色散：紫 → 蓝 → 青
        g.addColorStop(0, 'rgba(155,89,182,0.95)');
        g.addColorStop(0.5, 'rgba(74,144,226,0.9)');
        g.addColorStop(1, 'rgba(111,174,79,0.95)');
      } else if (b.rainbow) {
        g.addColorStop(0, '#ff6f91');
        g.addColorStop(0.33, '#f2d94e');
        g.addColorStop(0.66, '#4a90e2');
        g.addColorStop(1, '#9b59b6');
      } else if (b.crit) {
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.4, 'rgba(242,193,78,0.9)');
        g.addColorStop(1, 'rgba(242,193,78,0.75)');
      } else {
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.35, 'rgba(255,143,163,0.92)');
        g.addColorStop(1, 'rgba(255,143,163,0.7)');
      }
      ctx.strokeStyle = g;
      ctx.lineWidth = b.width;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(x2, y2); ctx.stroke();
      // 白色亮芯
      ctx.strokeStyle = b.focused ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1.5, b.width * (b.focused ? 0.55 : 0.35));
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(x2, y2); ctx.stroke();
      // 流动光带（缓慢前移的果冻质感）
      ctx.save();
      ctx.setLineDash([12, 24]);
      ctx.lineDashOffset = -(state.time * 120);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = b.width * 0.7;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.restore();
    });
    rt.lightnings.forEach(function (l) {
      const alpha = Math.max(0, 1 - l.t / 0.25);
      const pts = l.pts;
      if (!pts || !pts.length) return;
      ctx.globalAlpha = alpha;
      // 外发光粗描边
      ctx.strokeStyle = 'rgba(242,217,78,0.35)';
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      // 黄色亮芯锯齿链
      ctx.strokeStyle = '#f2d94e';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
    // 激光蓄力预示
    if (rt.laserPhase === 'charge') {
      const p = state.player;
      ctx.strokeStyle = 'rgba(255,143,163,0.5)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(rt.laserAim) * 200, p.y + Math.sin(rt.laserAim) * 200);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 脉冲激光（l8）：分段前移的光节
  function drawPulseBolts() {
    state.rt.pulseBolts.forEach(function (b) {
      const L = CONFIG.PULSE.segLen;
      const hx = Math.cos(b.angle), hy = Math.sin(b.angle);
      const px = b.x - hx * L / 2, py = b.y - hy * L / 2;
      const qx = b.x + hx * L / 2, qy = b.y + hy * L / 2;
      const w = b.width || 8;
      const glow = b.prism ? 'rgba(155,89,182,0.3)' : 'rgba(255,143,163,0.25)';
      const core = b.prism ? '#c9a7e8' : (b.crit ? '#f2c14e' : '#ff8fa3');
      ctx.strokeStyle = glow;
      ctx.lineWidth = w + 12;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke();
      const g = ctx.createLinearGradient(px, py, qx, qy);
      g.addColorStop(0, 'rgba(255,255,255,0.1)');
      g.addColorStop(0.5, core);
      g.addColorStop(1, 'rgba(255,255,255,0.1)');
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(3, w * 0.85);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = b.focused ? Math.max(2, w * 0.4) : 2.2;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke();
    });
  }

  // 泡泡护盾（b7）：4 颗半透明大泡泡环绕
  function drawShieldBubbles() {
    const rt = state.rt;
    const p = state.player;
    rt.shieldBubbles.forEach(function (sb) {
      const sx = p.x + Math.cos(sb.angle) * CONFIG.SHIELD.radius;
      const sy = p.y + Math.sin(sb.angle) * CONFIG.SHIELD.radius;
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#a8d8f0';
      ctx.beginPath(); ctx.arc(sx, sy, CONFIG.SHIELD.bubbleR, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#4a90e2';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, CONFIG.SHIELD.bubbleR, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.arc(sx - 4, sy - 4, 4, 0, Math.PI * 2); ctx.fill();
      // 剩余抵挡次数
      for (let k = 0; k < sb.hits; k++) {
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(sx - CONFIG.SHIELD.bubbleR + 6 + k * 7, sy + CONFIG.SHIELD.bubbleR - 4, 1.6, 0, Math.PI * 2); ctx.fill();
      }
    });
  }

  // 旋转木马（b5）：常驻环绕泡泡 + 缺失补位幽灵泡闪光
  function drawOrbitBubbles() {
    const rt = state.rt;
    const p = state.player;
    const st = p._st || computeStats();
    rt.orbitBubbles.forEach(function (b) {
      ctx.globalAlpha = b.child ? 0.7 : 0.8;
      ctx.fillStyle = b.burst ? 'rgba(127,201,242,0.8)' : 'rgba(155,216,255,0.75)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#4a90e2';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.25, 0, Math.PI * 2);
      ctx.fill();
    });
    if (st.orbit && rt.orbitBubbles.length < 4) {
      const slot = rt.orbitBubbles.length;
      const a = slot * Math.PI / 2 + state.time * 0.5;
      const gx = p.x + Math.cos(a) * 62;
      const gy = p.y + Math.sin(a) * 62;
      ctx.globalAlpha = 0.35 + 0.3 * Math.sin(state.time * 6);
      ctx.fillStyle = '#b8e0ff';
      ctx.beginPath(); ctx.arc(gx, gy, 12, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(74,144,226,0.5)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(gx, gy, 12, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 奶油炸弹：抛物线弧线 + 弹跳挤压
  function drawBombs() {
    state.rt.bombs.forEach(function (bm) {
      const legD = Math.hypot(bm.x - bm.legStartX, bm.y - bm.legStartY);
      const prog = Math.min(1, legD / (bm.legRange || CONFIG.CREAM.range));
      const h = Math.sin(prog * Math.PI) * CONFIG.CREAM.arcH;
      ctx.save();
      ctx.translate(bm.x, bm.y - h);
      if (bm.squashT > 0) {
        const s = 1 + 0.35 * Math.sin(bm.squashT * 35);
        ctx.scale(1 / s, s);
      }
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // 引信与火花
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(3, -8); ctx.quadraticCurveTo(7, -12, 4, -15); ctx.stroke();
      ctx.fillStyle = '#f2a03c';
      ctx.beginPath(); ctx.arc(4, -15, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    state.rt.creamFalls.forEach(function (cf) {
      ctx.fillStyle = 'rgba(255,233,176,0.9)';
      ctx.beginPath(); ctx.arc(cf.x, cf.y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f2a03c';
      ctx.beginPath(); ctx.arc(cf.x, cf.y - 7, 2, 0, Math.PI * 2); ctx.fill();
    });
  }

  function drawStains(room) {
    state.rt.stains.forEach(function (s) {
      const alpha = s.life ? Math.max(0.15, 1 - s.t / s.life) : 1;
      ctx.globalAlpha = alpha;
      if (s.type === 'honey') {
        ctx.fillStyle = 'rgba(224,168,0,0.45)';
        ctx.strokeStyle = 'rgba(120,90,0,0.7)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.r, s.r * 0.7, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.strokeStyle = 'rgba(230,220,210,0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawMonsters(room) {
    const rt = state.rt;
    rt.monsters.forEach(function (m) {
      const def = CONFIG.MONSTERS[m.type];
      const c = m.hitFlash > 0 ? '#ffffff' : m.color;
      ctx.save();
      if (m.type === 'bubble') {
        ctx.beginPath(); ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath(); ctx.arc(m.x - m.size * 0.35, m.y - m.size * 0.35, m.size * 0.22, 0, Math.PI * 2); ctx.fill();
      } else if (m.type === 'jump') {
        ctx.beginPath(); ctx.ellipse(m.x, m.y, m.size, m.size * 0.82, 0, 0, Math.PI * 2);
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.fill(); ctx.stroke();
      } else if (m.type === 'cotton') {
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(m.x - m.size * 0.75, m.y + m.size * 0.2, m.size * 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(m.x + m.size * 0.75, m.y + m.size * 0.2, m.size * 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (m.type === 'sneeze') {
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        [[0, 0, m.size], [-m.size * 0.7, m.size * 0.2, m.size * 0.6], [m.size * 0.7, m.size * 0.2, m.size * 0.6]].forEach(function (p) {
          ctx.beginPath(); ctx.arc(m.x + p[0], m.y + p[1], p[2], 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
      } else if (m.type === 'lantern') {
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(m.x, m.y, m.size * 0.7, m.size, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f2c14e';
        ctx.beginPath(); ctx.arc(m.x, m.y + m.size * 0.25, m.size * 0.32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (m.type === 'rolling') {
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(26,26,26,0.5)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.size * 0.55, m.t * 3, m.t * 3 + Math.PI * 1.5); ctx.stroke();
        ctx.beginPath(); ctx.arc(m.x, m.y, m.size * 0.3, -m.t * 3, -m.t * 3 + Math.PI * 1.2); ctx.stroke();
      } else if (m.type === 'knight') {
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        const a = Math.atan2(state.player.y - m.y, state.player.x - m.x);
        ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(m.x + Math.cos(a) * m.size * 0.5, m.y + Math.sin(a) * m.size * 0.5);
        ctx.lineTo(m.x + Math.cos(a) * m.size * 1.8, m.y + Math.sin(a) * m.size * 1.8);
        ctx.stroke();
        if (m.swingT >= 0) {
          ctx.strokeStyle = 'rgba(255,111,145,0.7)'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(m.x, m.y, def.slashRange, m.swingA - def.slashArc, m.swingA + def.slashArc); ctx.stroke();
        }
      } else if (m.type === 'sleep') {
        // 淡紫色云朵（左右摇摆）
        ctx.fillStyle = c; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        [[0, 0, m.size], [-m.size * 0.75, m.size * 0.2, m.size * 0.6],
         [m.size * 0.75, m.size * 0.2, m.size * 0.6],
         [0, -m.size * 0.3, m.size * 0.65]].forEach(function (p) {
          ctx.beginPath(); ctx.arc(m.x + p[0], m.y + p[1], p[2], 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
        // Zzz
        ctx.fillStyle = '#7a746c';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('z', m.x + m.size, m.y - m.size);
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText('z', m.x + m.size + 8, m.y - m.size + 8);
      }
      // 行为预示：喷嚏云冲刺 / 灯笼鱼蓄力
      if (m.type === 'sneeze' && m.phase === 'charge') {
        ctx.strokeStyle = 'rgba(74,144,226,0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x + Math.cos(m.face) * 60, m.y + Math.sin(m.face) * 60);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (m.type === 'lantern' && m.phase === 'charge') {
        ctx.strokeStyle = 'rgba(242,193,78,0.6)';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x + Math.cos(m.aim) * 200, m.y + Math.sin(m.aim) * 200);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // 眼睛
      const ex = state.player.x - m.x, ey = state.player.y - m.y;
      const el = Math.hypot(ex, ey) || 1;
      const eox = (ex / el) * 2, eoy = (ey / el) * 2;
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(m.x - m.size * 0.3 + eox, m.y - m.size * 0.15 + eoy, Math.max(1.5, m.size * 0.09), 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(m.x + m.size * 0.3 + eox, m.y - m.size * 0.15 + eoy, Math.max(1.5, m.size * 0.09), 0, Math.PI * 2); ctx.fill();
      // 精英标记
      if (m.elite) {
        ctx.fillStyle = '#e0a800';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y - m.size - 7);
        ctx.lineTo(m.x - 5, m.y - m.size - 14);
        ctx.lineTo(m.x + 5, m.y - m.size - 14);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1;
        ctx.stroke();
      }
      // 血条（精英或受伤时显示）
      if (m.elite || m.hp < m.maxHp) {
        const w = m.size * 2;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(m.x - w / 2, m.y - m.size - 6, w, 4);
        ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1;
        ctx.strokeRect(m.x - w / 2, m.y - m.size - 6, w, 4);
        ctx.fillStyle = '#ff6f91';
        ctx.fillRect(m.x - w / 2 + 0.5, m.y - m.size - 5.5, (w - 1) * Math.max(0, m.hp / m.maxHp), 3);
      }
      ctx.restore();
    });
  }

  function drawEnemyBullets() {
    state.rt.enemyBullets.forEach(function (b) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = b.color ? b.color : 'rgba(255,182,193,0.8)';
      ctx.fill();
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.2;
      ctx.stroke();
    });
  }

  function drawLasers(room) {
    state.rt.lasers.forEach(function (l) {
      const len = laserLength(room, l);
      const x2 = l.x + Math.cos(l.angle) * len;
      const y2 = l.y + Math.sin(l.angle) * len;
      const col = l.color || '#ff6f91';
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.arc(l.x, l.y, 7, 0, Math.PI * 2); ctx.fill();
    });
  }

  function drawParticles() {
    state.particles.forEach(function (pr) {
      ctx.globalAlpha = Math.max(0, 1 - pr.t / pr.life);
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = pr.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  function drawDmgTexts() {
    state.rt.dmgTexts.forEach(function (d) {
      ctx.globalAlpha = Math.max(0, 1 - d.t / 0.6);
      ctx.fillStyle = d.color;
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d.text, d.x, d.y);
      ctx.globalAlpha = 1;
    });
  }

  function drawHalos() {
    state.rt.halos.forEach(function (h) {
      const k = h.t / h.life;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r + k * 52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function updatePlayerPos() {
    if (!state) return;
    const p = state.player;
    const sx = offX + p.x * scale;
    const sy = offY + p.y * scale;
    playerWrap.style.transform = 'translate(' + sx + 'px,' + sy + 'px)';
    playerWrap.style.visibility = 'visible';
    // 无敌帧：半透明淡灰闪烁（区分可受伤/无敌状态）
    const inv = (state.invuln || 0) > 0;
    playerWrap.classList.toggle('invuln-gray', inv && Math.floor(state.time * 12) % 2 === 0);
    playerWrap.style.opacity = inv ? '0.6' : '1';
    // 环绕装饰旋转
    if (playerWrap.querySelectorAll) {
      const orbs = playerWrap.querySelectorAll('.deco-orb');
      for (let i = 0; i < orbs.length; i++) {
        const a = state.time * 2 + i * (Math.PI * 2 / Math.max(1, orbs.length));
        orbs[i].style.transform = 'translate(' + (Math.cos(a) * 34 - 7) + 'px,' + (Math.sin(a) * 34 - 7) + 'px)';
      }
      const heads = playerWrap.querySelectorAll('.deco-head');
      for (let i = 0; i < heads.length; i++) {
        heads[i].style.transform = 'translate(' + (-16 + i * 14) + 'px, -32px)';
      }
    }
  }

  /* ================= 小地图 ================= */
  function starPath(cx, cy, R) {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 === 0 ? R : R * 0.45;
      d += (i === 0 ? 'M' : 'L') +
        (cx + Math.cos(a) * rad).toFixed(1) + ' ' +
        (cy + Math.sin(a) * rad).toFixed(1) + ' ';
    }
    return d + 'Z';
  }

  function minimapIcon(r, x, y, cell) {
    const s = cell - 6;
    const ix = x + 3, iy = y + 3;
    const cx = ix + s / 2, cy = iy + s / 2;
    const R = s * 0.42;
    switch (r.type) {
      case 'start':
        return '<rect class="m-icon m-plain" x="' + ix + '" y="' + iy + '" width="' + s + '" height="' + s + '"/>';
      case 'monster':
        return '<rect class="m-icon m-solid" x="' + ix + '" y="' + iy + '" width="' + s + '" height="' + s + '"/>';
      case 'boss':
        return '<path class="m-icon" d="M' + (ix + 2) + ' ' + (iy + s - 3) +
          ' L' + (ix + 2) + ' ' + (iy + 5) +
          ' L' + (ix + s * 0.35).toFixed(1) + ' ' + (iy + s * 0.55).toFixed(1) +
          ' L' + (ix + s * 0.5).toFixed(1) + ' ' + (iy + 2) +
          ' L' + (ix + s * 0.65).toFixed(1) + ' ' + (iy + s * 0.55).toFixed(1) +
          ' L' + (ix + s - 2) + ' ' + (iy + 5) +
          ' L' + (ix + s - 2) + ' ' + (iy + s - 3) + ' Z"/>';
      case 'shop':
        return '<circle class="m-icon" cx="' + cx.toFixed(1) + '" cy="' + (cy - 1).toFixed(1) + '" r="' + (s * 0.32).toFixed(1) + '"/>' +
          '<path class="m-icon" d="M' + (ix + s * 0.34).toFixed(1) + ' ' + (iy + s - 2) +
          ' L' + (ix + s * 0.66).toFixed(1) + ' ' + (iy + s - 2) + '"/>';
      case 'reward':
        return '<path class="m-icon" d="' + starPath(cx, cy, R) + '"/>';
    }
    return '';
  }

  function renderMinimap() {
    if (!state || !minimapEl) return;
    const rooms = Object.keys(state.rooms).map(function (id) { return state.rooms[id]; });
    if (!rooms.length) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    rooms.forEach(function (r) {
      minX = Math.min(minX, r.x); maxX = Math.max(maxX, r.x);
      minY = Math.min(minY, r.y); maxY = Math.max(maxY, r.y);
    });
    const cell = W < 560 ? 18 : 26;
    const pad = 8;
    const vw = (maxX - minX + 1) * cell + pad * 2;
    const vh = (maxY - minY + 1) * cell + pad * 2;
    let out = '<svg class="m-svg" width="' + vw + '" height="' + vh + '" viewBox="0 0 ' + vw + ' ' + vh +
      '" xmlns="http://www.w3.org/2000/svg">';
    rooms.forEach(function (r) {
      const explored = isExplored(r.id);
      const adjacent = DIR_KEYS.some(function (dir) {
        const d = DIRS[dir];
        const nb = state.rooms[keyOf(r.x + d[0], r.y + d[1])];
        return nb && isExplored(nb.id);
      });
      if (!explored && !adjacent) return;
      const cur = r.id === state.currentRoomId;
      const x = pad + (r.x - minX) * cell;
      const y = pad + (r.y - minY) * cell;
      const cls = (cur ? 'm-cur ' : '') + (explored ? 'm-explored' : (adjacent ? 'm-outline' : ''));
      out += '<g class="' + cls + '" data-rid="' + r.id + '">';
      out += '<rect class="m-bg" x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '"/>';
      if (explored || cur) out += minimapIcon(r, x, y, cell);
      out += '</g>';
    });
    out += '</svg>';
    minimapEl.innerHTML = out;
  }

  /* ================= HUD / 按钮 ================= */
  function factionName(f) {
    if (f === 'star' || f === 'cream') return '辅助·' + ({ star: '星光', cream: '奶油' }[f]);
    return { common: '通用', bubble: '泡泡', laser: '激光' }[f] || f;
  }

  // 信息栏迷你图标：30px Canvas，按道具形状绘制
  function renderItemIcon(id) {
    const c = document.createElement('canvas');
    c.width = 30; c.height = 30;
    const g = c.getContext('2d');
    const col = itemColor(id);
    g.translate(15, 15);
    g.strokeStyle = '#1a1a1a';
    g.lineWidth = 1.5;
    if (['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 'b6'].indexOf(id) !== -1) {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const rad = i % 2 === 0 ? 10 : 4.5;
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = col;
      g.fill();
      g.stroke();
    } else {
      g.beginPath();
      g.arc(0, 0, 10, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath();
      g.arc(-3, -3, 3, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  function showItemBarTip(cell, def) {
    if (!itemTip) return;
    const r = cell.getBoundingClientRect();
    itemTip.hidden = false;
    itemTip.style.left = (r.left + r.width + 8) + 'px';
    itemTip.style.top = (r.top) + 'px';
    itemTip.innerHTML = '<b>' + def.name + '</b> <i>[' + factionName(def.faction) + ']</i><br>' + def.desc;
  }

  // 左下角道具信息栏：竖向图标，最新在上
  function renderItemBar() {
    if (!itemBar) return;
    itemBar.innerHTML = '';
    const p = state.player;
    for (let i = p.items.length - 1; i >= 0; i--) {
      const id = p.items[i];
      const def = ItemRegistry.get(id);
      if (!def) continue;
      const cell = document.createElement('div');
      cell.className = 'item-cell rarity-' + def.rarity;
      cell.appendChild(renderItemIcon(id));
      cell.addEventListener('mouseenter', function () { showItemBarTip(cell, def); });
      cell.addEventListener('mouseleave', function () { if (itemTip) itemTip.hidden = true; });
      itemBar.appendChild(cell);
    }
  }

  function updateHud() {
    if (!state) return;
    floorEl.textContent = '第 ' + (state.floor + 1) + ' 层 / ' + CONFIG.FLOORS +
      (CONFIG.FLOOR_NAMES[state.floor] ? ' · ' + CONFIG.FLOOR_NAMES[state.floor] : '');
    const room = currentRoom();
    roomEl.textContent = TYPE_NAMES[room.type] + (roomDoorsLocked(room) ? ' · 已上锁' : '');
    const p = state.player;
    heartsEl.textContent = '生命: ' + p.hp + '/' + p.maxHp;
    coinsEl.textContent = '金币：' + p.coins;
    ensureHurtLayers();
    updatePlayerDecor();
    renderItemBar();
  }

  function updateAll() {
    updateHud();
    renderMinimap();
    save();
  }

  function showRoomBanner(text) {
    const b = document.createElement('div');
    b.className = 'room-banner';
    b.textContent = text;
    document.body.appendChild(b);
    setTimeout(function () { b.remove(); }, 1700);
  }

  function roomFlash() {
    const f = document.createElement('div');
    f.className = 'room-flash';
    document.body.appendChild(f);
    setTimeout(function () { f.remove(); }, 720);
  }

  /* ================= 输入 ================= */
  function handleKey(code, down) {
    if (down) {
      keys[code] = true;
      if (code === 'KeyE') tryPickupItem();
      if (code === 'ArrowUp' || code === 'ArrowDown' ||
          code === 'ArrowLeft' || code === 'ArrowRight') {
        // 长按连发：维护按下顺序栈，换向无缝
        if (state && state.heldFire.indexOf(code) === -1) state.heldFire.push(code);
      }
    } else {
      keys[code] = false;
      if (code === 'ArrowUp' || code === 'ArrowDown' ||
          code === 'ArrowLeft' || code === 'ArrowRight') {
        if (state) {
          const i = state.heldFire.indexOf(code);
          if (i !== -1) state.heldFire.splice(i, 1);
        }
      }
    }
  }

  function onRestart() {
    GC.confirmDialog({
      title: '重新开始？',
      desc: '将清空当前存档并生成全新冒险。',
      confirmText: '重新开始',
      cancelText: '取消',
      onConfirm: function () {
        newRun();
        running = true;
        GC.toast('已开启新冒险！', 'good');
      }
    });
  }

  function bindTouch() {
    if (!touchPad) return;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const touchPoints = window.navigator && (window.navigator.maxTouchPoints || 0) > 0;
    if (!coarse && !touchPoints && W > 560) return;
    document.body.classList.add('touch-mode');

    const moveStick = document.getElementById('moveStick');
    const moveKnob = document.getElementById('moveKnob');
    const moveCharge = document.getElementById('moveCharge');
    const aimStick = document.getElementById('aimStick');
    const aimKnob = document.getElementById('aimKnob');
    const aimCharge = document.getElementById('aimCharge');
    const pickupBtn = document.getElementById('pickupBtn');

    if (moveStick && moveKnob) {
      GC.createChargeStick({
        root: moveStick,
        knob: moveKnob,
        meter: moveCharge,
        onChange: function (s) {
          moveJoy.x = s.x * s.mag;
          moveJoy.y = s.y * s.mag;
          moveJoy.mag = s.mag;
          moveJoy.active = s.active;
        },
        onEnd: function () {
          moveJoy.x = 0;
          moveJoy.y = 0;
          moveJoy.mag = 0;
          moveJoy.active = false;
        }
      });
    }

    let aimCode = null;
    if (aimStick && aimKnob) {
      GC.createChargeStick({
        root: aimStick,
        knob: aimKnob,
        meter: aimCharge,
        snap: true,
        minMag: 0.16,
        onChange: function (s) {
          aimJoy.x = s.x;
          aimJoy.y = s.y;
          aimJoy.mag = s.mag;
          aimJoy.active = s.active;
          if (!s.active) {
            if (aimCode) { handleKey(aimCode, false); aimCode = null; }
            return;
          }
          let next = null;
          if (s.y < -0.5) next = 'ArrowUp';
          else if (s.y > 0.5) next = 'ArrowDown';
          else if (s.x < -0.5) next = 'ArrowLeft';
          else if (s.x > 0.5) next = 'ArrowRight';
          if (next !== aimCode) {
            if (aimCode) handleKey(aimCode, false);
            aimCode = next;
            if (aimCode) handleKey(aimCode, true);
          }
        },
        onEnd: function () {
          aimJoy.x = 0;
          aimJoy.y = 0;
          aimJoy.mag = 0;
          aimJoy.active = false;
          if (aimCode) { handleKey(aimCode, false); aimCode = null; }
        }
      });
    }

    if (pickupBtn) {
      const pickup = function (e) {
        e.preventDefault();
        if (state) tryPickupItem();
      };
      pickupBtn.addEventListener('pointerdown', pickup);
      pickupBtn.addEventListener('touchstart', pickup, { passive: false });
    }
  }

  /* ================= 主循环 ================= */
  function loop(now) {
    requestAnimationFrame(loop);
    if (!state) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (running && !state.ended) update(dt);
    draw();
  }

  /* ---------------- 剧情配置 ---------------- */
  const DIALOGUES = {
    intro: [
      { role: 'slime', text: '欢迎来到糖果屋肉鸽！' },
      { role: 'slime', text: '每层有 8~9 个房间，打败 Boss 就能前往下一层。' },
      { role: 'slime', text: 'WASD 移动，方向键射击；小地图在左上角。' }
    ],
    rules: [
      { role: 'slime', text: '【操作】WASD 移动 · 方向键射击 · E 拾取道具 · ~ 呼出调试面板' },
      { role: 'slime', text: '【开局】出生房二选一选择主攻击流派：泡泡/激光互斥；星光、奶油召唤为辅助可共存' },
      { role: 'slime', text: '【房间】每层 8~9 房：怪物房锁门清怪、商店购买道具、奖励房拾取、尽头 Boss 房' },
      { role: 'slime', text: '【Boss】多阶段血条 + 技能前摇预警，击败后掉落流派道具并解锁下一层' },
      { role: 'slime', text: '【血量】生命 100/100，受伤有短暂无敌；魂心提升生命上限，红心回复' },
      { role: 'slime', text: '【流派】旋转木马常驻环绕泡泡、激光脉冲全联动；通用道具精简，靠流派 Build 通关' },
      { role: 'slime', text: '【难度】1-2 层轻松开荒，第 3 层起小怪与 Boss 阶梯式增强' },
      { role: 'slime', text: '通关最终 Boss「美美的影子」解锁永久自选开局流派特权！' }
    ],
    win: [
      { role: 'npc', name: '果冻领主', color: '#9b59b6', text: '哈……勇者徽章碎片，归你了。' },
      { role: 'slime', text: '耶！封印碎片到手啦！' }
    ]
  };

  // 右下角规则按钮：弹出当前页面规则
  function showRules() {
    GC.showDialogue(DIALOGUES.rules);
  }

  /* ================= 初始化 ================= */
  function init() {
    GC.initPage({ back: true });
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('keydown', function (e) {
      if (e.code) handleKey(e.code, true);
      if (e.code && e.code.indexOf('Arrow') === 0) e.preventDefault();
    });
    document.addEventListener('keyup', function (e) {
      if (e.code) handleKey(e.code, false);
    });
    restartBtn.addEventListener('click', function () { GC.playClick(); onRestart(); });
    rulesBtn.addEventListener('click', function () { GC.playClick(); showRules(); });
    bindTouch();

    // QA 截图辅助：?auto=1&floor=0&room=boss&mode=defeated 直接进入指定状态
    const shotAuto = (function () {
      try { return /[?&]auto=1/.test(window.location.search); }
      catch (e) { return false; }
    })();
    const saved = loadSave();
    if (shotAuto) {
      newRun();
      running = true;
      try {
        const q = new URLSearchParams(window.location.search);
        const floor = parseInt(q.get('floor') || '0', 10);
        if (!isNaN(floor) && floor >= 0 && floor < CONFIG.FLOORS) {
          window.__rogueDebug.setFloor(floor);
        }
        const roomType = q.get('room');
        const mode = q.get('mode');
        if (roomType) {
          const target = Object.keys(state.rooms)
            .map(function (id) { return state.rooms[id]; })
            .find(function (r) { return r.type === roomType; });
          if (target) {
            if (mode === 'map') {
              // 探索若干房间，展示小地图三态
              const others = Object.keys(state.rooms)
                .map(function (id) { return state.rooms[id]; })
                .filter(function (r) { return r.id !== target.id; })
                .slice(0, 3);
              others.forEach(function (r) { enterRoom(r.id, null, { silent: true }); });
            }
            enterRoom(target.id, null, { silent: true });
          }
        }
        if (mode === 'cleared' && currentRoom().type === 'monster') clearMonsters();
        if (mode === 'defeated' && currentRoom().type === 'boss') {
          // 先移离中心，避免角色出生即踩到洞口直接进入下一层
          window.__rogueDebug.setPlayer(CONFIG.ROOM.w / 2, CONFIG.ROOM.h / 2 + 130);
          defeatBoss();
        }
      } catch (e) { /* 截图参数异常时保持默认起始房 */ }
    } else if (saved) {
      applySave(saved);
      running = true;
      state.rt = newRuntime();
      spawnMonsters(currentRoom());
      state.rt.items = currentRoom().items;
      updateAll();
      GC.toast('已恢复上次冒险（第 ' + (state.floor + 1) + ' 层）', 'good');
    } else {
      // 预渲染：先生成并绘制首层房间与小地图，对话作为悬浮层，点完才可操作
      freshRun();
      updateAll();
      GC.showDialogue(DIALOGUES.intro, function () {
        running = true;
        GC.toast('WASD 移动，方向键射击', 'good');
        setupStarterPedestals();
      });
    }
    lastT = performance.now();
    requestAnimationFrame(loop);
  }

  /* ================= 调试接口（供 QA 自动化驱动） ================= */
  window.__rogueDebug = {
    getState: function () { return state; },
    getMap: function () { return state ? Object.keys(state.rooms).map(function (id) { return state.rooms[id]; }) : []; },
    getRoom: function () { return currentRoom(); },
    setPlayer: function (x, y) {
      if (state) {
        state.player.x = x;
        state.player.y = y;
        save();
      }
    },
    press: function (code, down) { handleKey(code, !!down); },
    simulateClear: function () { clearMonsters(); },
    simulateBossDefeat: function () { defeatBoss(); },
    teleport: function (roomId) {
      if (state && state.rooms[roomId]) enterRoom(roomId, null, { silent: true });
    },
    setFloor: function (n) {
      if (!state || n < 0 || n >= CONFIG.FLOORS) return;
      state.floor = n;
      state.rooms = generateFloor();
      state.currentRoomId = '0,0';
      state.explored = [];
      state.bullets = [];
      state.rt = newRuntime();
      state.player.x = CONFIG.ROOM.w / 2;
      state.player.y = CONFIG.ROOM.h / 2;
      markVisited(state.rooms['0,0']);
      updateAll();
    },
    newRun: function () {
      newRun();
      running = true;
    },
    getStarterPedestals: function () {
      return state ? state.rt.items.filter(function (it) { return it.starter; }) : [];
    },
    openRules: function () { showRules(); },
    setStarterMeta: function (faction) {
      // 测试用：直接写入 meta（解锁 + 上次流派）
      try {
        localStorage.setItem(CONFIG.SAVE_KEY + '_meta', JSON.stringify({
          starterUnlocked: true,
          lastAttackFaction: faction || 'bubble'
        }));
        return true;
      } catch (e) { return false; }
    },
    isEnded: function () { return !!(state && state.ended); },
    isRunning: function () { return running; },
    debugLeaves: function () { return state ? countLeaves(state.rooms) : -1; },
    getObstacles: function () { return currentRoom() ? (currentRoom().obstacles || []) : []; },
    getMonsters: function () { return state ? state.rt.monsters : []; },
    getBosses: function () { return state ? state.rt.bosses : []; },
    spawnBoss: function (floor) {
      if (!state || !currentRoom()) return null;
      if (floor === undefined) floor = state.floor;
      state.rt.bosses = [];
      spawnFloorBoss(floor);
      return state.rt.bosses[0] || null;
    },
    getPickups: function () { return state ? state.rt.pickups : []; },
    spawnMonster: function (type, elite) {
      if (!state || !CONFIG.MONSTERS[type]) return null;
      const room = currentRoom();
      const pos = monsterSpawnPos(room);
      const m = makeMonster(type, !!elite, pos.x, pos.y);
      state.rt.monsters.push(m);
      return m;
    },
    killAllMonsters: function () {
      if (state) { state.rt.monsters = []; onRoomCleared(currentRoom()); }
    },
    setHp: function (hp, maxHp) {
      if (!state) return;
      state.player.hp = Math.max(0, Math.round(hp));
      state.player.maxHp = Math.max(1, Math.round(maxHp || 100));
      state.invuln = 0;
      state.knockX = 0;
      state.knockY = 0;
      updateHud();
    },
    hurtPlayer: function (half) {
      if (!state) return;
      damagePlayer(Math.max(0, Math.round(half)), state.player.x - 1, state.player.y);
    },
    giveItem: function (id) { return state ? acquireItem(id) : false; },
    giveLaser: function () {
      if (!state) return false;
      state.player.hasLaser = true;
      computeStats(); // 即时刷新派生属性（laserWeapon）
      save();
      updateHud();
      return true;
    },
    getOwnedItems: function () { return state ? state.player.items.slice() : []; },
    clearItems: function () {
      if (!state) return;
      state.player.items = [];
      state.player.factionLock = null;
      state.player.shield = 0;
      state.player.wishBonus = 0;
      computeStats();
      updateHud();
      save();
    },
    givePickup: function (type) {
      if (!state || !currentRoom()) return;
      const p = state.player;
      state.rt.pickups.push({ type: type, x: p.x, y: p.y });
    },
    getView: function () {
      return { W: W, H: H, scale: scale, offX: offX, offY: offY };
    },
    redraw: function () { draw(); }
  };

  // GM_MODE_START —— 临时 GM 调试面板（测试完成后整体删除本块即可）
  (function () {
    const dbg = window.__rogueDebug;
    const ROGUE = window.ROGUE;
    if (!dbg || !ROGUE) return;
    let gmPanel = null;
    let gmOpen = false;

    function factionName(f) {
      if (f === 'star' || f === 'cream') return '辅助·' + ({ star: '星光', cream: '奶油' }[f]);
      return { common: '通用', bubble: '泡泡', laser: '激光' }[f] || f;
    }

    function label(t) {
      const d = document.createElement('div');
      d.className = 'gm-group-title';
      d.textContent = t;
      return d;
    }
    function btn(t, fn) {
      const b = document.createElement('button');
      b.className = 'gm-btn';
      b.textContent = t;
      b.addEventListener('click', fn);
      return b;
    }

    function refreshGmButtons() {
      if (!gmPanel || !gmPanel.querySelectorAll) return;
      const owned = dbg.getOwnedItems();
      const btns = gmPanel.querySelectorAll('.gm-btn[data-id]');
      for (let i = 0; i < btns.length; i++) {
        btns[i].disabled = owned.indexOf(btns[i].dataset.id) !== -1;
      }
      const godBtn = gmPanel.querySelectorAll('.gm-god')[0];
      if (godBtn) godBtn.textContent = dbg.getState().player.god ? '无敌模式：开' : '无敌模式：关';
    }

    function buildPanel() {
      gmPanel = document.createElement('div');
      gmPanel.id = 'gmPanel';
      gmPanel.className = 'gm-panel';
      gmPanel.style.display = 'none';
      const title = document.createElement('div');
      title.className = 'gm-title';
      title.textContent = 'GM 调试';
      gmPanel.appendChild(title);

      // 道具四组
      const groups = [
        ['common', '通用道具'], ['bubble', '泡泡流派'], ['laser', '激光流派'],
        ['aux', '辅助流派（星光+奶油）']
      ];
      groups.forEach(function (g) {
        const box = document.createElement('div');
        box.className = 'gm-group';
        const head = document.createElement('div');
        head.className = 'gm-group-title';
        head.textContent = g[1];
        box.appendChild(head);
        ROGUE.ItemRegistry.list().forEach(function (id) {
          const def = ROGUE.ItemRegistry.get(id);
          if (g[0] === 'aux') {
            if (def.faction !== 'star' && def.faction !== 'cream') return;
          } else if (def.faction !== g[0]) {
            return;
          }
          const b = document.createElement('button');
          b.className = 'gm-btn';
          b.dataset.id = id;
          b.textContent = def.name;
          b.addEventListener('click', function () {
            dbg.giveItem(id);
            refreshGmButtons();
          });
          box.appendChild(b);
        });
        gmPanel.appendChild(box);
      });

      // 清空道具
      const clearBtn = btn('清空所有道具', function () {
        dbg.clearItems();
        refreshGmButtons();
      });
      clearBtn.className = 'gm-btn gm-clear';
      gmPanel.appendChild(clearBtn);

      // 角色调试
      const charSec = document.createElement('div');
      charSec.className = 'gm-section';
      charSec.appendChild(label('角色调试'));
      charSec.appendChild(btn('+50 金币', function () { dbg.gmAddCoins(50); }));
      charSec.appendChild(btn('回满生命', function () { dbg.gmHealFull(); }));
      charSec.appendChild(btn('+20 生命上限', function () { dbg.gmAddMaxHp(); }));
      const godBtn = document.createElement('button');
      godBtn.className = 'gm-btn gm-god';
      godBtn.textContent = '无敌模式：关';
      godBtn.addEventListener('click', function () {
        dbg.gmGod(!dbg.getState().player.god);
        refreshGmButtons();
      });
      charSec.appendChild(godBtn);
      gmPanel.appendChild(charSec);

      // 关卡房间调试
      const levelSec = document.createElement('div');
      levelSec.className = 'gm-section';
      levelSec.appendChild(label('关卡房间调试'));
      const row = document.createElement('div');
      row.className = 'gm-row';
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '1';
      input.max = String(ROGUE.CONFIG.FLOORS);
      input.value = '1';
      row.appendChild(input);
      row.appendChild(btn('跳转关卡', function () {
        const n = parseInt(input.value, 10);
        if (n >= 1 && n <= ROGUE.CONFIG.FLOORS) dbg.gmJumpFloor(n);
      }));
      levelSec.appendChild(row);
      levelSec.appendChild(btn('清理解锁', function () { dbg.gmClearRoom(); }));
      levelSec.appendChild(btn('生成宝箱', function () { dbg.gmSpawnChest(); }));
      gmPanel.appendChild(levelSec);

      // Boss 测试：一键召唤当前关 Boss
      const bossSec = document.createElement('div');
      bossSec.className = 'gm-section';
      bossSec.textContent = 'Boss 测试';
      bossSec.appendChild(btn('召唤当前关 Boss', function () {
        dbg.spawnBoss();
        refreshGmButtons();
      }));
      // 逐关召唤（Boss1~Boss6），方便单独调试每个 Boss 的难度手感
      for (let bi = 0; bi < ROGUE.CONFIG.FLOORS; bi++) {
        bossSec.appendChild(btn('Boss' + (bi + 1), (function (f) {
          return function () { dbg.spawnBoss(f); refreshGmButtons(); };
        })(bi)));
      }
      bossSec.appendChild(btn('击杀 Boss', function () { dbg.gmKillBoss(); }));
      gmPanel.appendChild(bossSec);

      // 样式注入（自包含，删除本块后样式自然失效）
      if (!document.getElementById('gmStyle')) {
        const st = document.createElement('style');
        st.id = 'gmStyle';
        st.textContent = '.gm-panel{position:fixed;right:12px;top:50%;transform:translateY(-50%);width:230px;max-height:80vh;overflow-y:auto;background:rgba(250,248,245,0.92);border:1.5px solid #1a1a1a;border-radius:5px;padding:8px 10px;z-index:9000;font-size:0.78rem;box-shadow:3px 4px 0 rgba(26,26,26,0.15)}' +
          '.gm-panel .gm-title{font-weight:800;letter-spacing:1px;margin-bottom:6px}' +
          '.gm-panel .gm-group-title{font-weight:700;color:#7a746c;margin:6px 0 3px}' +
          '.gm-panel .gm-section{font-weight:700;margin-top:8px}' +
          '.gm-btn{display:inline-block;margin:2px 3px 2px 0;padding:2px 7px;font-size:0.72rem;background:#fff;border:1.5px solid #1a1a1a;border-radius:3px;cursor:pointer}' +
          '.gm-btn:disabled{opacity:0.4;cursor:not-allowed}' +
          '.gm-btn:hover:not(:disabled){background:#ffb6c1}' +
          '.gm-clear{background:#ffb6c1}' +
          '.gm-row{display:flex;gap:4px;align-items:center;margin:3px 0}' +
          '.gm-row input{width:52px;border:1.5px solid #1a1a1a;border-radius:3px;font-size:0.72rem;padding:2px 4px}';
        if (document.head) document.head.appendChild(st);
        else document.body.appendChild(st);
      }
      document.body.appendChild(gmPanel);
    }

    function toggle() {
      if (!gmPanel) buildPanel();
      gmOpen = !gmOpen;
      gmPanel.style.display = gmOpen ? 'block' : 'none';
      if (gmOpen) refreshGmButtons();
    }

    document.addEventListener('keydown', function (e) {
      if (e.code === 'Backquote') {
        e.preventDefault();
        toggle();
      }
    });

    // GM 调试钩子
    dbg.gmToggle = toggle;
    dbg.gmOpen = function () { return gmOpen; };
    dbg.gmPanelEl = function () { return gmPanel; };
    dbg.gmAddCoins = function (n) {
      if (!state) return;
      state.player.coins += Math.max(0, Math.round(n || 0));
      updateHud();
      save();
    };
    dbg.gmHealFull = function () {
      if (!state) return;
      state.player.hp = state.player.maxHp;
      updateHud();
      save();
    };
    dbg.gmAddMaxHp = function () {
      if (!state) return;
      state.player.maxHp += 20;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 20);
      updateHud();
      save();
    };
    dbg.gmGod = function (v) {
      if (!state) return;
      state.player.god = !!v;
      updateHud();
      save();
    };
    dbg.gmJumpFloor = function (n) {
      if (!state || n < 1 || n > ROGUE.CONFIG.FLOORS) return;
      window.__rogueDebug.setFloor(n - 1);
    };
    dbg.gmClearRoom = function () {
      if (!state || !currentRoom()) return;
      dbg.killAllMonsters();
    };
    dbg.gmSpawnChest = function () {
      if (!state || !currentRoom()) return;
      const room = currentRoom();
      if (!room.chestSpawned) DropSystem.spawnChest(room);
    };
    dbg.spawnBoss = function (floor) {
      if (!state || !currentRoom()) return null;
      if (floor === undefined) floor = state.floor;
      state.rt.bosses = [];
      spawnFloorBoss(floor);
      return state.rt.bosses[0] || null;
    };
    dbg.gmKillBoss = function () {
      if (!state) return;
      const rt = state.rt;
      rt.bosses.forEach(function (b) { b.hp = 0; });
      rt.bosses = [];
      if (currentRoom() && currentRoom().type === 'boss' && !currentRoom().bossDefeated) {
        defeatBoss();
      }
    };
  })();
  // GM_MODE_END

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

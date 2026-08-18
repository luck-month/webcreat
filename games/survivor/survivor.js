/* ============================================================
   survivor.js - 史莱姆割草大作战（参考《吸血鬼幸存者》《黎明前20分钟》）
   规则：方向瞄准持续发射泡泡；击败怪物获得经验升级三选一；
         8 分钟内撑过怪物潮，第 5 分钟小 Boss、第 8 分钟大魔王；
         击败最终 Boss 通关；血量归零失败可重试。
   说明：所有核心数值集中在下方 CONFIG，改这里即可调整平衡。
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- CONFIG：所有核心数值统一集中在此 ---------------- */
  const CONFIG = {
    // 对局时长（秒）与 Boss 出场时间
    DURATION: 480,          // 总时长 8 分钟，第 8 分钟整生成最终 Boss
    MINI_BOSS_TIME: 300,    // 第 5 分钟整生成小 Boss
    MAX_ENEMIES: 40,        // 同屏怪物上限
    GUIDE_MS: 10000,        // 开局操作指引显示时长（毫秒）

    // 玩家基础属性
    PLAYER: { hp: 100, speed: 200, radius: 22, magnet: 110 },

    // 泡泡（主武器）
    BUBBLE: {
      fireInterval: 0.45,   // 自动发射间隔（秒）
      speed: 340,           // 泡泡飞行速度
      damage: 10,           // 单颗伤害
      radius: 7,            // 泡泡碰撞半径
      life: 1.2,            // 存在时间（秒），决定射程
      spread: 0.10          // 多弹扇形夹角（弧度）
    },

    // 敌人接触伤害（按类型倍率计算）
    CONTACT_DAMAGE: 10,

    // 经验系统：显式经验表（第 2~21 级），第 22 级起每级固定 +afterGrowth
    XP: {
      orbValue: 2,          // 每颗经验球基础经验
      orbsMin: 2,           // 每只怪物掉落经验球下限
      orbsMax: 3,           // 每只怪物掉落经验球上限
      table: [24, 28, 33, 38, 43, 49, 56, 63, 66, 72, 79, 80, 85, 93, 101, 110, 119, 129, 139, 150],
      afterGrowth: 13       // 超出表后每级固定增量
    },

    // 掉落物
    DROPS: {
      heartChance: 0.35,    // 回血爱心掉落概率
      heartHeal: 20,        // 爱心回复量
      chestChance: 0.02     // 道具宝箱掉落概率
    },

    // 怪物属性（hp 默认按基础泡泡伤害 10 计算发数）
    ENEMIES: {
      normal: { name: '普通史莱姆', r: 17, hp: 10, speed: 62, dmgMul: 1.0, color: '#d7e7f6' },
      small:  { name: '小型史莱姆', r: 12, hp: 10, speed: 95, dmgMul: 0.8, color: '#cfe3f7' },
      large:  { name: '大型史莱姆', r: 28, hp: 30, speed: 38, dmgMul: 1.2, color: '#b9d4ee' },
      flying: { name: '飞行史莱姆', r: 16, hp: 10, speed: 45, dmgMul: 1.0, color: '#eadcf7' }
    },

    // 飞行史莱姆远程攻击
    FLYING: {
      keepDist: 300,        // 与玩家保持的距离
      shotInterval: 2.2,    // 射击间隔（秒）
      shotSpeed: 150,       // 小泡泡速度
      shotDamage: 8,        // 小泡泡伤害
      shotLife: 4,          // 小泡泡存在时间
      shotRadius: 6         // 小泡泡半径
    },

    // 生成节奏（按下标分钟取用）
    SPAWN: {
      intervalMs: [1200, 1050, 950, 850, 750, 650, 560, 500],
      batch: [1, 1, 1, 2, 2, 2, 3, 3],
      // 各时间段权重 [普通, 小型, 大型, 飞行]，按 2 分钟一档
      weights: [
        [0.50, 0.35, 0.12, 0.03],
        [0.40, 0.35, 0.18, 0.07],
        [0.30, 0.34, 0.24, 0.12],
        [0.20, 0.30, 0.28, 0.22]
      ]
    },

    // 怪物全局成长：血量/移速随对局时间线性提升（0→420 秒后保持）
    ENEMY_GROWTH: {
      hp:    { start: 1, end: 3, at: 420 },   // 普通史莱姆 0 分钟 1 发、7 分钟 3 发击杀
      speed: { start: 1, end: 1.3, at: 420 }  // 移速最多提升 30%
    },

    // 升级：已拥有道具复现权重加成（1 = 无加成，2 = 双倍）
    UPGRADE_WEIGHT_OWNED: 1.5,

    // 道具池：原生强化（最高 5 级，经验类 3 级）+ 召唤技能（3 级封顶）
    UPGRADES: {
      native: {
        bubbleCount:  { name: '泡泡数量+1',  icon: '◍', maxLevel: 5, desc: '同时发射的泡泡数量 +1' },
        bubbleSpeed:  { name: '泡泡速度提升', icon: '»', maxLevel: 5, desc: '泡泡飞行速度 +8%' },
        bubbleDamage: { name: '泡泡伤害提升', icon: '✸', maxLevel: 5, desc: '每颗泡泡伤害 +12%' },
        moveSpeed:    { name: '移动速度提升', icon: '◈', maxLevel: 5, desc: '移动速度 +8%' },
        xpGain:       { name: '经验获取加成', icon: '✧', maxLevel: 3, desc: '击杀获得的经验 +20%' },
        magnet:       { name: '吸取范围扩大', icon: '◎', maxLevel: 5, desc: '经验与掉落物吸附范围 +20%' },
        bubbleSize:   { name: '泡泡体积变大', icon: '◉', maxLevel: 5, desc: '泡泡碰撞体积 +15%' },
        pierce:       { name: '泡泡穿透',    icon: '⇶', maxLevel: 5, desc: '泡泡可多穿透 1 个敌人' },
        bounce:       { name: '泡泡弹射',    icon: '⇴', maxLevel: 5, desc: '命中后弹射 1 次攻击下一敌人' },
        maxHp:        { name: '生命上限',    icon: '♡', maxLevel: 5, desc: '最大生命 +20' }
      },
      skill: {
        miniSlime: { name: '环绕小史莱姆', icon: '◔', maxLevel: 3, desc: '召唤环绕小史莱姆自动吐泡' },
        balloon:   { name: '环绕气球',    icon: '◯', maxLevel: 3, desc: '召唤环绕气球撞击敌人' },
        lightning: { name: '随机闪电',    icon: '✦', maxLevel: 3, desc: '每 3 秒对随机敌人降下闪电' },
        ring:      { name: '脚下光圈',    icon: '◐', maxLevel: 3, desc: '脚下生成持续伤害光圈' },
        laser:     { name: '定向激光',    icon: '≡', maxLevel: 3, desc: '正前方发射穿透激光' },
        jelly:     { name: '自爆果冻仔',  icon: '◗', maxLevel: 3, desc: '自爆果冻追踪敌人爆炸' },
        candy:     { name: '糖果雨',      icon: '❋', maxLevel: 3, desc: '周围随机范围降下糖果' },
        shockwave: { name: '果冻震荡波',  icon: '◧', maxLevel: 3, desc: '环形震荡波伤害并减速' },
        shield:    { name: '泡泡护盾',    icon: '◬', maxLevel: 3, desc: '环绕护盾碰撞并挡弹' },
        cannon:    { name: '浮游奶油炮',  icon: '▤', maxLevel: 3, desc: '自动瞄准的奶油炮台' },
        spike:     { name: '粘液地刺',    icon: '▲', maxLevel: 3, desc: '移动路径生成粘液地刺' },
        beam:      { name: '彩虹光束',    icon: '≋', maxLevel: 3, desc: '旋转彩虹光束扫射敌人' },
        sugarBall: { name: '弹跳糖球',    icon: '◓', maxLevel: 3, desc: '在敌人间弹跳的糖球' },
      jellyWheel:  { name: '巨型果冻飞轮', icon: '◍', maxLevel: 3, desc: '巨型飞轮环绕撞击敌人' },
      candyMeteor: { name: '糖果陨石',    icon: '❋', maxLevel: 3, desc: '敌人密集区降下糖果陨石' },
      jellyFountain:{ name: '果冻喷泉',   icon: '◔', maxLevel: 3, desc: '角色前方生成喷泉持续伤害' }
      },
      archetype: {
      }
    },

    // 原生强化逐级数值（growth 为每级乘数，perLevel 为每级增量）
    NATIVE: {
      bubbleCount:  { perLevel: 1 },
      bubbleSpeed:  { growth: 1.08 },
      bubbleDamage: { growth: 1.12 },
      moveSpeed:    { growth: 1.08 },
      xpGain:       { growth: 1.20 },
      magnet:       { growth: 1.20 },
      bubbleSize:   { growth: 1.15 },
      pierce:       { perLevel: 1 },
      bounce:       { perLevel: 1, range: 260 },
      maxHp:        { perLevel: 20 }
    },

    // 流派道具逐级数值
    ARCHETYPE: {},

    // 打击感反馈
    FEEL: {
      hitstopKill: 0.05,       // 仅击杀停顿（秒）
      flashTime: 0.08,         // 击杀闪白时长
      microShakeTime: 0.1,     // Boss 技能命中玩家的微震动时长
      microShakeAmp: 1,        // 微震动幅度（≤1px）
      dmgTextLife: 0.7,        // 伤害跳字存活
      dmgTextCap: 8,           // 同屏伤害跳字上限（超出合并）
      particleCap: 300,        // 粒子总数上限（超出丢最旧）
      knockbackSpeed: 140,     // 击杀击退速度
      knockbackLife: 0.25      // 击杀击退存活
    },

    // 召唤技能数值
    SKILLS: {
      orbit: { radius: 55, speed: 1.6 },          // 环绕半径与角速度
      miniSlime: { fireInterval: 1.2, range: 260, dmgMul: 0.5, bubbleSpeed: 260 },
      balloon: { radius: 80, hitCd: 0.5, damage: 12, knockback: 24 },
      lightning: { interval: 3, damage: 40 },
      ring: { baseRadius: 70, radiusGrowth: 1.25, tick: 0.8, damage: 6 },
      laser: { baseCd: 6, cdReduce: 1, damage: 60, length: 520, width: 24, visual: 0.22 },
      jelly:     { interval: 4, damage: [30, 45, 60], radius: [55, 70, 85], speed: 220, life: 2.5, max: 8 },
      candy:     { interval: [5, 4, 3], count: [4, 6, 8], damage: 15, minR: 120, maxR: 280 },
      shockwave: { cd: [6, 5.5, 5], radius: [240, 280, 320], damage: 40, slow: 0.3, slowDur: 1 },
      shield:    { radius: 46, speed: 2.2, hitCd: 0.5, damage: [8, 12, 16] },
      cannon:    { interval: [1.6, 1.3, 1.0], damage: 12, bulletSpeed: 320, life: 1.1, range: 380 },
      spike:     { distance: 60, life: [2, 3, 4], damage: [10, 14, 18], tick: 0.3, slow: 0.2, slowDur: 0.5, max: 15 },
      beam:      { cd: [8, 7, 6], dur: [1, 1.5, 2], width: 28, halfAngle: 0.07, length: 430, tick: 0.15, damage: 12 },
      sugarBall: { interval: 3, bounce: [3, 5, 7], damage: [25, 40, 55], bounceDmgMul: 1.2, range: 280, speed: 360, max: 8 },
      jellyWheel:   { radius: 70, speed: [1.0, 1.3, 1.6], hitCd: 0.4, damage: [20, 30, 40], wheelR: 22, knockback: 26 },
      candyMeteor:  { cd: [7, 6, 5], telegraph: 1.0, radius: [120, 150, 180], damage: [60, 80, 100], clusterR: 160, fallSpeed: 900 },
      jellyFountain:{ interval: 5, count: [1, 2, 3], dur: [2, 2.5, 3], radius: [70, 80, 90], tick: 0.4, damage: 12, ahead: 90 }
    },

    // 性能优化
    PERF: {
      cell: 120,            // 空间网格单元尺寸
      sleepMargin: 220,     // 视口休眠：视口外再 +220px
      farDist: 520,         // 远处降频阈值
      dropCapOrbs: 200,     // 经验球同屏上限
      dropCapItems: 40      // 爱心/宝箱同屏上限
    },

    // 小 Boss：冲撞 / 扇形泡泡弹 交替（行动节奏制）
    MINI_BOSS: {
      name: '小史莱姆王',
      hp: 2475, r: 44, speed: 101, dmg: 19,
      actionCd: 3.4,        // 每次行动后的间隔
      telegraph: 0.7,       // 蓄力预警时长
      dashSpeed: 340,       // 冲撞速度
      dashRange: 320,       // 冲撞距离（预警范围）
      tripleHpRatio: 1 / 3, // 血量降至该比例解锁三连冲撞
      dashPause: 0.35,      // 三连冲撞之间的停顿
      fanTelegraph: 0.8,    // 扇形泡泡弹蓄力
      fanCount: 10,         // 扇形泡泡数量
      fanCountEnraged: 16,  // 1/3 血后数量
      fanSpeed: 130,        // 扇形泡泡速度
      fanLife: 3.5,         // 扇形泡泡存在时间
      fanDmg: 10,           // 扇形泡泡伤害
      fanHalfAngle: 0.85,   // 扇形半角（弧度，约 49°）
      summonCd: 6,          // 召唤援军间隔（≤50% 血后 4）
      summonCdEnraged: 4,
      summonCount: 2,       // 召唤数量（≤50% 血后 4）
      summonCountEnraged: 4
    },

    // 最终 Boss：环形泡泡弹 + 蓄力跳砸 + 蓄力冲撞（循环行动）
    FINAL_BOSS: {
      name: '史莱姆大魔王',
      hp: 8850, r: 78, speed: 55, dmg: 29,
      actionCd: 3.4,        // 每次行动后的间隔
      cycle: ['ring', 'slam', 'charge'], // 技能循环顺序
      cyclePhase2: ['ring', 'slam', 'charge', 'barrage'], // 二阶段循环
      ringCount: 24,        // 环形弹数量
      ringSpeed: 120,       // 环形弹速度
      ringLife: 5,          // 环形弹存在时间
      ringDmg: 12,          // 环形弹伤害
      slamTelegraph: 0.7,   // 跳砸落点预警时长
      airTime: 0.7,         // 空中时间
      slamRadius: 190,      // 落地伤害半径
      slamDmg: 25,          // 落地伤害
      chargeTelegraph: 0.6, // 冲撞预警时长
      chargeSpeed: 420,     // 冲撞速度
      chargeRange: 380,     // 冲撞距离
      chargeDmg: 35,        // 冲撞伤害
      phase2Ratio: 0.5,     // 二阶段血量阈值
      phase2R: 85,          // 二阶段体型
      phase2SpeedMul: 1.25, // 二阶段移速倍率
      phase2CdMul: 0.8,     // 二阶段冷却倍率
      barrageCount: 10,     // 连续弹幕枚数
      barrageInterval: 0.15,// 弹幕间隔
      barrageSpeed: 260,    // 弹幕速度
      barrageDmg: 12,       // 弹幕伤害
      barrageJitter: 0.08,  // 弹幕散布
      summonCd: 8,          // 召唤飞行史莱姆间隔
      summonCount: 2
    }
  };

  /* ---------------- 剧情配置 ---------------- */
  const DIALOGUES = {
    intro: [
      { role: 'slime', text: '好多史莱姆啊…坚持 8 分钟打败大魔王！' }
    ],
    win: [
      { role: 'npc', name: '史莱姆大魔王', color: '#8e44ad', text: '呜哇…你居然打败了我！' },
      { role: 'slime', text: '嘿嘿，生命水晶碎片我拿走啦！' }
    ],
    lose: [
      { role: 'slime', text: '呜…被史莱姆淹没了' },
      { role: 'slime', text: '再试一次吧！' }
    ]
  };

  const GC = window.GameCommon;
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0;
  let player = null;
  let enemies = [];
  let orbs = [];
  let drops = [];
  let bubbles = [];
  let enemyBullets = [];
  let particles = [];
  let lightnings = [];
  let lasers = [];
  let xp = 0, level = 1;
  let elapsed = 0;
  let spawnTimer = 0;
  let miniSpawned = false, finalSpawned = false;
  let miniBoss = null, finalBoss = null;
  let running = false;
  let ended = false;
  let lastT = 0;
  let kills = 0;
  let shake = 0;
  let hitstop = 0;
  let microShake = 0;
  let dmgTexts = [];
  let dying = [];
  let spatialGrid = null;

  // 输入
  const keys = {};
  const joy = { active: false, dx: 0, dy: 0, mag: 0, id: null };
  const mouse = { x: 0, y: 0, active: false };

  /* ---------------- 画布与输入 ---------------- */
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function bindInput() {
    document.addEventListener('keydown', function (e) { keys[e.code] = true; });
    document.addEventListener('keyup', function (e) { keys[e.code] = false; });

    // PC 端：鼠标位置决定发射方向
    document.addEventListener('mousemove', function (e) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    });

    const joyEl = document.getElementById('joystick');
    const knob = document.getElementById('joyKnob');
    const meter = document.getElementById('joyCharge');
    const isTouch = ('ontouchstart' in window);
    if (isTouch) joyEl.style.display = 'block';

    joyEl.addEventListener('pointerdown', function (e) {
      if (joy.active) return;
      joy.active = true;
      joy.id = e.pointerId;
      joyEl.setPointerCapture(e.pointerId);
      moveJoy(e, joyEl, knob);
    });
    joyEl.addEventListener('pointermove', function (e) {
      if (joy.active && e.pointerId === joy.id) moveJoy(e, joyEl, knob);
    });
    const endJoy = function (e) {
      if (e.pointerId !== joy.id) return;
      joy.active = false;
      joy.dx = 0; joy.dy = 0;
      joy.mag = 0;
      joy.id = null;
      knob.style.transform = 'translate(-50%, -50%)';
      if (meter) meter.style.setProperty('--gc-stick-charge', '0');
    };
    joyEl.addEventListener('pointerup', endJoy);
    joyEl.addEventListener('pointercancel', endJoy);
  }

  function moveJoy(e, el, knob) {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    const max = rect.width / 2 - 18;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
    joy.dx = dx / max;
    joy.dy = dy / max;
    joy.mag = Math.min(1, Math.hypot(joy.dx, joy.dy));
    if (meter) meter.style.setProperty('--gc-stick-charge', String(joy.mag));
  }

  /* 当前发射方向：摇杆优先 > 鼠标 > 保留上次方向 */
  function aimDir() {
    if (joy.active && (joy.dx || joy.dy)) {
      const l = Math.hypot(joy.dx, joy.dy);
      return { x: joy.dx / l, y: joy.dy / l };
    }
    if (mouse.active) {
      const dx = mouse.x - W / 2;
      const dy = mouse.y - H / 2;
      const l = Math.hypot(dx, dy);
      if (l > 4) return { x: dx / l, y: dy / l };
    }
    return { x: player.aimX, y: player.aimY };
  }

  /* ---------------- 派生属性（由 owned 计数计算） ---------------- */
  function derived() {
    const o = player.owned;
    const b = CONFIG.BUBBLE;
    const s = CONFIG.SKILLS;
    const N = CONFIG.NATIVE;
    const n = function (id) { return o[id] || 0; };
    const ringLevel = o.ring || 0;
    return {
      bullets: 1 + (o.bubbleCount || 0),
      bubbleSpeed: b.speed * Math.pow(N.bubbleSpeed.growth, n('bubbleSpeed')),
      bubbleDamage: b.damage * Math.pow(N.bubbleDamage.growth, n('bubbleDamage')),
      moveSpeed: CONFIG.PLAYER.speed * Math.pow(N.moveSpeed.growth, n('moveSpeed')),
      xpMul: Math.pow(N.xpGain.growth, n('xpGain')),
      magnet: CONFIG.PLAYER.magnet * Math.pow(N.magnet.growth, n('magnet')),
      bubbleRadius: b.radius * Math.pow(N.bubbleSize.growth, n('bubbleSize')),
      pierce: o.pierce || 0,
      maxHp: CONFIG.PLAYER.hp + N.maxHp.perLevel * n('maxHp'),
      bounce: N.bounce.perLevel * n('bounce'),
      bounceRange: N.bounce.range,
      miniSlimes: o.miniSlime || 0,
      balloons: o.balloon || 0,
      lightning: o.lightning || 0,
      ringLevel: ringLevel,
      ringRadius: ringLevel > 0 ? s.ring.baseRadius * Math.pow(s.ring.radiusGrowth, ringLevel - 1) : 0,
      laserLevel: o.laser || 0,
      laserCd: (o.laser || 0) > 0 ? s.laser.baseCd - s.laser.cdReduce * ((o.laser || 0) - 1) : 0,
      jellyLevel: n('jelly'),
      candyLevel: n('candy'),
      shockLevel: n('shockwave'),
      shieldLevel: n('shield'),
      cannonLevel: n('cannon'),
      spikeLevel: n('spike'),
      beamLevel: n('beam'),
      sugarLevel: n('sugarBall'),
      wheelLevel: n('jellyWheel'),
      meteorLevel: n('candyMeteor'),
      fountainLevel: n('jellyFountain')
    };
  }

  /* 三类别道具统一元数据查找 */
  function upgradeMeta(id) {
    return CONFIG.UPGRADES.native[id] || CONFIG.UPGRADES.skill[id] || CONFIG.UPGRADES.archetype[id];
  }

  /* ---------------- 游戏流程 ---------------- */
  function resetGame() {
    player = {
      x: 0, y: 0, hp: CONFIG.PLAYER.hp, maxHp: CONFIG.PLAYER.hp,
      radius: CONFIG.PLAYER.radius,
      owned: {}, der: null,
      aimX: 1, aimY: 0,
      shotCd: 0, invuln: 0,
      lightningCd: 0, laserCd: 0, ringTick: 0,
      jellyCd: 1, candyCd: 2, shockCd: 3, beamCd: 4, sugarCd: 2,
      wheelCd: 0, meteorCd: 2, fountainCd: 1,
      moveDist: 0,
      slimes: [], balloons: [], shields: [], cannons: [],
      jellies: [], candies: [], shockwaves: [], spikes: [], beams: [], sugars: [],
      wheels: [], meteors: [], fountains: [],
      healPulse: 0
    };
    player.der = derived();
    player.maxHp = player.der.maxHp;
    syncOrbiters();
    enemies = []; orbs = []; drops = []; bubbles = [];
    enemyBullets = []; particles = []; lightnings = []; lasers = [];
    xp = 0; level = 1; elapsed = 0; spawnTimer = 0;
    miniSpawned = false; finalSpawned = false;
    miniBoss = null; finalBoss = null;
    kills = 0; ended = false; shake = 0;
    hitstop = 0; microShake = 0;
    dmgTexts = []; dying = [];
    spatialGrid = null;
    running = true;
    lastT = performance.now();
    updateBuildStrip();
    updateHud();
    showGuide();
    requestAnimationFrame(loop);
  }

  function syncOrbiters() {
    const slimeN = player.der.miniSlimes;
    const slimes = [];
    for (let i = 0; i < slimeN; i++) {
      slimes.push({ angle: (i / slimeN) * Math.PI * 2 + 0.6, cd: 0.3 + i * 0.15 });
    }
    player.slimes = slimes;

    const balloonN = player.der.balloons;
    const balloons = [];
    for (let i = 0; i < balloonN; i++) {
      balloons.push({ angle: (i / balloonN) * Math.PI * 2 + 1.2, cd: 0.2 });
    }
    player.balloons = balloons;

    const shieldN = player.der.shieldLevel > 0 ? 2 + player.der.shieldLevel : 0;
    const shields = [];
    for (let i = 0; i < shieldN; i++) {
      shields.push({ angle: (i / shieldN) * Math.PI * 2 + 0.8, cd: 0.1 });
    }
    player.shields = shields;

    const cannonN = player.der.cannonLevel;
    const cannons = [];
    for (let i = 0; i < cannonN; i++) {
      cannons.push({ angle: (i / cannonN) * Math.PI * 2 - Math.PI / 2, cd: 0.4 + i * 0.2 });
    }
    player.cannons = cannons;

    const wheelN = player.der.wheelLevel;
    const wheels = [];
    for (let i = 0; i < wheelN; i++) {
      wheels.push({ angle: (i / wheelN) * Math.PI * 2 + 0.4, cd: 0.2 });
    }
    player.wheels = wheels;
  }

  function showGuide() {
    const overlay = document.getElementById('guideOverlay');
    if (!overlay) return;
    const isTouch = ('ontouchstart' in window);
    document.getElementById('guideLine1').textContent = isTouch
      ? '摇杆控制移动 | 发射方向跟随移动方向'
      : 'WASD / 方向键移动 | 鼠标控制发射方向';
    setTimeout(function () {
      if (overlay.isConnected) {
        overlay.classList.add('fade');
        setTimeout(function () { if (overlay.isConnected) overlay.remove(); }, 1100);
      }
    }, CONFIG.GUIDE_MS);
  }

  /* ---------------- 生成与刷新 ---------------- */
  function enemyGrowth() {
    const g = CONFIG.ENEMY_GROWTH;
    function lerp(cfg) {
      const t = Math.min(elapsed, cfg.at);
      return cfg.start + (cfg.end - cfg.start) * (t / cfg.at);
    }
    return { hpMul: lerp(g.hp), speedMul: lerp(g.speed) };
  }

  function spawnEnemy() {
    if (enemies.length >= CONFIG.MAX_ENEMIES) return;
    const phase = Math.min(Math.floor(elapsed / 120), CONFIG.SPAWN.weights.length - 1);
    const weights = CONFIG.SPAWN.weights[phase];
    const types = ['normal', 'small', 'large', 'flying'];
    let r = Math.random(), pick = 0;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) { pick = i; break; }
    }
    const type = types[pick];
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.max(W, H) / 2 + 70;
    spawnEnemyOfType(type, player.x + Math.cos(ang) * dist, player.y + Math.sin(ang) * dist);
  }

  /* 严格同屏上限统一出口：常规生成与 Boss 召唤均走这里 */
  function trySpawnEnemy(type, x, y) {
    if (enemies.length >= CONFIG.MAX_ENEMIES) return;
    spawnEnemyOfType(type, x, y);
  }

  function spawnEnemyOfType(type, x, y) {
    const t = CONFIG.ENEMIES[type];
    if (!t) return;
    const g = enemyGrowth();
    const hp = Math.max(1, Math.round(t.hp * g.hpMul));
    enemies.push({
      type: type,
      x: x, y: y,
      hp: hp, maxHp: hp, r: t.r,
      speed: t.speed * (0.85 + Math.random() * 0.3) * g.speedMul,
      dmg: CONFIG.CONTACT_DAMAGE * t.dmgMul,
      color: t.color,
      wob: Math.random() * 6,
      hitFlash: 0,
      strafe: Math.random() < 0.5 ? -1 : 1,
      shotCd: 1 + Math.random() * 1.5
    });
  }

  function showBanner(text) {
    const banner = document.createElement('div');
    banner.className = 'boss-banner';
    banner.textContent = text;
    document.body.appendChild(banner);
    setTimeout(function () { banner.remove(); }, 2100);
    shake = Math.max(shake, 0.5);
  }

  function spawnMiniBoss() {
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.max(W, H) / 2 + 90;
    miniBoss = {
      x: player.x + Math.cos(ang) * dist,
      y: player.y + Math.sin(ang) * dist,
      hp: CONFIG.MINI_BOSS.hp, maxHp: CONFIG.MINI_BOSS.hp,
      r: CONFIG.MINI_BOSS.r, speed: CONFIG.MINI_BOSS.speed,
      baseSpeed: CONFIG.MINI_BOSS.speed, baseR: CONFIG.MINI_BOSS.r, baseCd: CONFIG.MINI_BOSS.actionCd,
      dmg: CONFIG.MINI_BOSS.dmg,
      state: 'idle', actionCd: 2, nextAction: 'dash',
      telegraphT: 0, dashT: 0, pauseT: 0,
      dashDir: { x: 0, y: 0 }, dashesLeft: 0,
      fanDir: { x: 0, y: 0 }, fanT: 0,
      tripleUnlocked: false, summonCd: 4, summonPhase2: false,
      hitFlash: 0, wob: 0
    };
    showBanner('小史莱姆王 出现了！');
    GC.playWin();
  }

  function spawnFinalBoss() {
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.max(W, H) / 2 + 110;
    finalBoss = {
      x: player.x + Math.cos(ang) * dist,
      y: player.y + Math.sin(ang) * dist,
      hp: CONFIG.FINAL_BOSS.hp, maxHp: CONFIG.FINAL_BOSS.hp,
      r: CONFIG.FINAL_BOSS.r, speed: CONFIG.FINAL_BOSS.speed,
      baseSpeed: CONFIG.FINAL_BOSS.speed, baseR: CONFIG.FINAL_BOSS.r, baseCd: CONFIG.FINAL_BOSS.actionCd,
      dmg: CONFIG.FINAL_BOSS.dmg,
      state: 'idle', actionCd: 3, nextIdx: 0,
      telegraphT: 0, airT: 0, slamX: 0, slamY: 0,
      dashDir: { x: 0, y: 0 }, dashT: 0,
      phase2: false, summonCd: 6,
      barrageT: 0, barrageShot: 0, barrageDir: { x: 0, y: 0 },
      hitFlash: 0, wob: 0
    };
    showBanner('史莱姆大魔王 出现了！');
    GC.playWin();
  }

  /* ---------------- 掉落 ---------------- */
  function dropLootAt(x, y, color) {
    const n = CONFIG.XP.orbsMin + Math.floor(Math.random() * (CONFIG.XP.orbsMax - CONFIG.XP.orbsMin + 1));
    for (let i = 0; i < n; i++) {
      if (orbs.length >= CONFIG.PERF.dropCapOrbs) orbs.shift();
      orbs.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y + (Math.random() - 0.5) * 26,
        r: 7, t: 0, v: CONFIG.XP.orbValue
      });
    }
    if (Math.random() < CONFIG.DROPS.heartChance) {
      if (drops.length >= CONFIG.PERF.dropCapItems) drops.shift();
      drops.push({ type: 'heart', x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 20, t: 0 });
    }
    if (Math.random() < CONFIG.DROPS.chestChance) {
      if (drops.length >= CONFIG.PERF.dropCapItems) drops.shift();
      drops.push({ type: 'chest', x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 20, t: 0 });
    }
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      if (particles.length >= CONFIG.FEEL.particleCap) particles.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 160;
      particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + Math.random() * 0.4, t: 0, color: color });
    }
  }

  /* 攻击音效：程序合成 + 最短间隔节流，防高频刷屏 */
  const sfxLast = {};
  function playAttackSfx(name, gap) {
    const now = performance.now();
    if (now - (sfxLast[name] || -1e9) < gap) return;
    sfxLast[name] = now;
    if (GC.synth) GC.synth(name);
  }

  /* ---------------- 升级 ---------------- */
  function xpNeed() {
    const t = CONFIG.XP.table;
    const idx = level - 1; // 表第 0 项 = 1→2 级所需
    if (idx < t.length) return t[idx];
    return t[t.length - 1] + CONFIG.XP.afterGrowth * (level - t.length);
  }

  function upgradePool() {
    const pool = [];
    Object.keys(CONFIG.UPGRADES.native).forEach(function (id) {
      const max = CONFIG.UPGRADES.native[id].maxLevel;
      const lv = player.owned[id] || 0;
      if (lv < max) {
        pool.push({ id: id, kind: 'native', level: lv, weight: 1 + (lv > 0 ? CONFIG.UPGRADE_WEIGHT_OWNED - 1 : 0) });
      }
    });
    Object.keys(CONFIG.UPGRADES.skill).forEach(function (id) {
      const max = CONFIG.UPGRADES.skill[id].maxLevel;
      const lv = player.owned[id] || 0;
      if (lv < max) {
        pool.push({ id: id, kind: 'skill', level: lv, weight: 1 + (lv > 0 ? CONFIG.UPGRADE_WEIGHT_OWNED - 1 : 0) });
      }
    });
    Object.keys(CONFIG.UPGRADES.archetype).forEach(function (id) {
      const max = CONFIG.UPGRADES.archetype[id].maxLevel;
      const lv = player.owned[id] || 0;
      if (lv < max) {
        pool.push({ id: id, kind: 'archetype', level: lv, weight: 1 + (lv > 0 ? CONFIG.UPGRADE_WEIGHT_OWNED - 1 : 0) });
      }
    });
    return pool;
  }

  function pickOptions() {
    const pool = upgradePool();
    const picks = [];
    while (picks.length < 3 && pool.length) {
      let total = 0;
      pool.forEach(function (p) { total += p.weight; });
      let r = Math.random() * total;
      let idx = 0;
      for (let i = 0; i < pool.length; i++) {
        r -= pool[i].weight;
        if (r <= 0) { idx = i; break; }
      }
      picks.push(pool.splice(idx, 1)[0]);
    }
    return picks;
  }

  function upgradeDesc(id, nextLevel) {
    const u = CONFIG.UPGRADES.skill[id];
    if (!u) {
      if (CONFIG.UPGRADES.archetype[id]) return archetypeDesc(id, nextLevel);
      return CONFIG.UPGRADES.native[id].desc;
    }
    const s = CONFIG.SKILLS;
    switch (id) {
      case 'miniSlime': return '召唤 ' + nextLevel + ' 只环绕小史莱姆自动吐泡';
      case 'balloon': return '召唤 ' + nextLevel + ' 个环绕气球撞击敌人';
      case 'lightning': return '每 3 秒落下 ' + nextLevel + ' 道闪电';
      case 'ring': return '光圈半径 +25%，每 0.8 秒伤害圈内敌人';
      case 'laser': return '激光冷却 ' + (s.laser.baseCd - s.laser.cdReduce * (nextLevel - 1)) + ' 秒';
      case 'jelly': return '召唤 ' + nextLevel + ' 只自爆果冻仔追踪敌人';
      case 'candy': return '每 ' + s.candy.interval[nextLevel - 1] + ' 秒降下 ' + s.candy.count[nextLevel - 1] + ' 颗糖果';
      case 'shockwave': return '每 ' + s.shockwave.cd[nextLevel - 1] + ' 秒释放环形震荡波';
      case 'shield': return '护盾泡泡 ' + (2 + nextLevel) + ' 个，碰撞伤害提升';
      case 'cannon': return '奶油炮台 ' + nextLevel + ' 门，发射间隔缩短';
      case 'spike': return '移动生成粘液地刺，持续时间 +1 秒';
      case 'beam': return '光束持续 ' + s.beam.dur[nextLevel - 1] + ' 秒，冷却 ' + s.beam.cd[nextLevel - 1] + ' 秒';
      case 'sugarBall': return '糖球弹跳 ' + s.sugarBall.bounce[nextLevel - 1] + ' 次，伤害提升';
      case 'jellyWheel': return '巨型飞轮 ' + nextLevel + ' 个，旋转速度加快';
      case 'candyMeteor': return '每 ' + s.candyMeteor.cd[nextLevel - 1] + ' 秒降下陨石，范围 ' + s.candyMeteor.radius[nextLevel - 1];
      case 'jellyFountain': return '喷泉 ' + s.jellyFountain.count[nextLevel - 1] + ' 处，持续 ' + s.jellyFountain.dur[nextLevel - 1] + ' 秒';
    }
    return u.desc;
  }

  function archetypeDesc(id, nextLevel) {
    return CONFIG.UPGRADES.archetype[id].desc;
  }

  function applyUpgrade(id) {
    const u = upgradeMeta(id);
    if (!u) return;
    const lv = player.owned[id] || 0;
    if (lv >= u.maxLevel) return; // 满级不可再叠加
    const prevMaxHp = player.maxHp;
    player.owned[id] = lv + 1;
    player.der = derived();
    player.maxHp = player.der.maxHp;
    if (id === 'maxHp') player.hp += player.der.maxHp - prevMaxHp;
    if (id === 'miniSlime' || id === 'balloon' || id === 'shield' || id === 'cannon' || id === 'jellyWheel') syncOrbiters();
    updateBuildStrip();
  }

  function levelUp() {
    level++;
    // 升级瞬间自动回满血 + 绿色回血光效
    player.hp = player.maxHp;
    player.healPulse = 1;
    burst(player.x, player.y, '#6fae4f', 10);
    running = false;
    showUpgradeChoices('升级啦！生命回满，选择一项强化');
    updateHud();
  }

  function showUpgradeChoices(title) {
    const picks = pickOptions();
    const mask = document.getElementById('upgradeMask');
    const box = document.getElementById('upgradeOptions');
    const h3 = mask.querySelector('h3');
    if (h3) h3.textContent = title;
    box.innerHTML = '';
    picks.forEach(function (p) {
      const u = upgradeMeta(p.id);
      const nextLevel = p.level + 1;
      const btn = document.createElement('button');
      btn.className = 'upgrade-opt';
      btn.innerHTML =
        '<span class="up-icon">' + u.icon + '</span>' +
        '<span class="up-info"><b>' + u.name + '</b>' +
        '<small class="up-lv">Lv.' + nextLevel + ' / ' + u.maxLevel + '</small>' +
        '<small>' + upgradeDesc(p.id, nextLevel) + '</small></span>';
      btn.addEventListener('click', function () {
        GC.playClick();
        applyUpgrade(p.id);
        mask.style.display = 'none';
        running = true;
        lastT = performance.now();
      });
      box.appendChild(btn);
    });
    mask.style.display = 'flex';
  }

  /* 宝箱：打开与升级一致的三选一面板 */
  function openChest() {
    running = false;
    showUpgradeChoices('宝箱开启！三选一');
  }

  /* ---------------- 目标查询 ---------------- */
  function aliveTargets() {
    const arr = [];
    enemies.forEach(function (e) { if (e.hp > 0) arr.push(e); });
    if (miniBoss && miniBoss.hp > 0) arr.push(miniBoss);
    if (finalBoss && finalBoss.hp > 0) arr.push(finalBoss);
    return arr;
  }

  /* 空间网格：每帧构建一次，范围内/最近敌人查询走网格 */
  function sleepDist() {
    return Math.max(W, H) / 2 + CONFIG.PERF.sleepMargin;
  }

  function buildSpatialGrid() {
    const cell = CONFIG.PERF.cell;
    spatialGrid = new Map();
    enemies.forEach(function (e) {
      if (e.hp <= 0 || e.asleep) return;
      const key = Math.floor(e.x / cell) + ',' + Math.floor(e.y / cell);
      let arr = spatialGrid.get(key);
      if (!arr) { arr = []; spatialGrid.set(key, arr); }
      arr.push(e);
    });
  }

  function queryEnemies(x, y, radius) {
    const cell = CONFIG.PERF.cell;
    const kx = Math.floor(x / cell), ky = Math.floor(y / cell);
    const span = Math.ceil(radius / cell) + 1;
    const out = [];
    for (let gx = kx - span; gx <= kx + span; gx++) {
      for (let gy = ky - span; gy <= ky + span; gy++) {
        const arr = spatialGrid.get(gx + ',' + gy);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          if (Math.hypot(e.x - x, e.y - y) <= radius + e.r) out.push(e);
        }
      }
    }
    return out;
  }

  function nearestEnemyFrom(x, y, maxDist, exclude) {
    // 超大范围（如糖球无边界索敌）回退全量扫描，避免网格键爆炸
    if (maxDist >= 99999) {
      let best = null, bd = maxDist;
      enemies.forEach(function (e) {
        if (e.hp <= 0 || (exclude && exclude.has(e))) return;
        const d = Math.hypot(e.x - x, e.y - y);
        if (d < bd) { bd = d; best = e; }
      });
      return best;
    }
    let best = null, bd = maxDist;
    const list = queryEnemies(x, y, maxDist);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (exclude && exclude.has(e)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function nearestEnemy(x, y, maxDist) {
    return nearestEnemyFrom(x, y, maxDist, null);
  }

  function randomTarget() {
    const arr = aliveTargets();
    if (!arr.length) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  /* ---------------- 击杀处理 ---------------- */
  function handleKill(t) {
    if (t === miniBoss) miniBossDefeated();
    else if (t === finalBoss) finalBossDefeated();
    else if (t.hp <= 0) enemyDefeated(t);
  }

  function enemyDefeated(e) {
    kills++;
    dropLootAt(e.x, e.y, e.color);
    burst(e.x, e.y, e.color, 8);
  }

  /* ---------------- 技能 ---------------- */
  function shootPlayerBubbles() {
    const d = player.der;
    const ang = Math.atan2(player.aimY, player.aimX);
    const spread = d.bullets > 1 ? CONFIG.BUBBLE.spread : 0;
    const start = (d.bullets - 1) / 2;
    const muzzle = player.radius + 8;
    for (let i = 0; i < d.bullets; i++) {
      const a = ang + (i - start) * spread;
      bubbles.push({
        x: player.x + Math.cos(ang) * muzzle,
        y: player.y + Math.sin(ang) * muzzle,
        vx: Math.cos(a) * d.bubbleSpeed,
        vy: Math.sin(a) * d.bubbleSpeed,
        r: d.bubbleRadius,
        dmg: d.bubbleDamage,
        pierce: d.pierce,
        bounce: d.bounce,
        hitSet: new Set(),
        life: CONFIG.BUBBLE.life,
        kind: 'player',
        traveled: 0
      });
    }
    playAttackSfx('shoot', 60);
  }

  function fireMiniSlime(s) {
    const M = CONFIG.SKILLS.miniSlime;
    const target = nearestEnemy(player.x, player.y, M.range);
    if (!target) return;
    const sx = player.x + Math.cos(s.angle) * CONFIG.SKILLS.orbit.radius;
    const sy = player.y + Math.sin(s.angle) * CONFIG.SKILLS.orbit.radius;
    const a = Math.atan2(target.y - sy, target.x - sx);
    bubbles.push({
      x: sx, y: sy,
      vx: Math.cos(a) * M.bubbleSpeed,
      vy: Math.sin(a) * M.bubbleSpeed,
      r: 5,
      dmg: player.der.bubbleDamage * M.dmgMul,
      pierce: 0,
      bounce: 0,
      hitSet: new Set(),
      life: 1.1,
      kind: 'slime',
      traveled: 0
    });
  }

  function castLightning() {
    const L = CONFIG.SKILLS.lightning;
    const t = randomTarget();
    if (!t) return;
    dealDamage(t, L.damage, { x: t.x, y: t.y, dir: { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 } });
    const fx = t.x + (Math.random() - 0.5) * 30;
    const fy = t.y - 240 - Math.random() * 60;
    const pts = [];
    const seg = 6;
    for (let i = 0; i <= seg; i++) {
      const tt = i / seg;
      pts.push({
        x: fx + (t.x - fx) * tt + (i > 0 && i < seg ? (Math.random() - 0.5) * 26 : 0),
        y: fy + (t.y - fy) * tt + (i > 0 && i < seg ? (Math.random() - 0.5) * 26 : 0)
      });
    }
    lightnings.push({ pts: pts, t: 0, life: 0.3 });
    burst(t.x, t.y, '#9b59b6', 6);
    playAttackSfx('zap', 80);
  }

  function fireLaser() {
    const L = CONFIG.SKILLS.laser;
    const ang = Math.atan2(player.aimY, player.aimX);
    lasers.push({ ang: ang, t: 0, life: L.visual });
    const dx = Math.cos(ang), dy = Math.sin(ang);
    aliveTargets().forEach(function (t) {
      const rx = t.x - player.x, ry = t.y - player.y;
      const proj = rx * dx + ry * dy;
      if (proj < 0 || proj > L.length) return;
      const perp = Math.abs(rx * dy - ry * dx);
      if (perp < L.width / 2 + t.r) {
        const dd = Math.hypot(t.x - player.x, t.y - player.y) || 1;
        dealDamage(t, L.damage, { x: t.x, y: t.y, dir: { x: (t.x - player.x) / dd, y: (t.y - player.y) / dd } });
      }
    });
    playAttackSfx('zap', 80);
  }

  /* ---------------- 新增召唤技能 ---------------- */
  function updateJellies(dt) {
    const lv = player.der.jellyLevel;
    if (lv <= 0) return;
    const J = CONFIG.SKILLS.jelly;
    player.jellyCd -= dt;
    if (player.jellyCd <= 0) {
      player.jellyCd = J.interval;
      for (let i = 0; i < lv; i++) {
        player.jellies.push({
          x: player.x + (Math.random() - 0.5) * 30,
          y: player.y + (Math.random() - 0.5) * 30,
          t: 0
        });
      }
      // 同屏上限：超出时最旧的立即爆炸
      while (player.jellies.length > J.max) {
        explodeJelly(player.jellies.shift());
      }
    }
    for (let i = player.jellies.length - 1; i >= 0; i--) {
      const j = player.jellies[i];
      j.t += dt;
      const tgt = nearestEnemy(j.x, j.y, 99999);
      if (tgt) {
        const d = Math.hypot(tgt.x - j.x, tgt.y - j.y) || 1;
        j.x += ((tgt.x - j.x) / d) * J.speed * dt;
        j.y += ((tgt.y - j.y) / d) * J.speed * dt;
        if (d < J.radius[lv - 1] * 0.4 + tgt.r) {
          explodeJelly(j);
          player.jellies.splice(i, 1);
          continue;
        }
      }
      if (j.t >= J.life) {
        explodeJelly(j);
        player.jellies.splice(i, 1);
      }
    }
  }

  function explodeJelly(j) {
    const lv = player.der.jellyLevel - 1;
    const J = CONFIG.SKILLS.jelly;
    aliveTargets().forEach(function (t) {
      if (Math.hypot(t.x - j.x, t.y - j.y) < J.radius[lv] + t.r) {
        const dd = Math.hypot(t.x - j.x, t.y - j.y) || 1;
        dealDamage(t, J.damage[lv], { x: t.x, y: t.y, dir: { x: (t.x - j.x) / dd, y: (t.y - j.y) / dd } });
      }
    });
    burst(j.x, j.y, '#ffd166', 12);
    playAttackSfx('explode', 100);
  }

  function updateCandies(dt) {
    const lv = player.der.candyLevel;
    if (lv <= 0) return;
    const C = CONFIG.SKILLS.candy;
    player.candyCd -= dt;
    if (player.candyCd <= 0) {
      player.candyCd = C.interval[lv - 1];
      const n = C.count[lv - 1];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = C.minR + Math.random() * (C.maxR - C.minR);
        player.candies.push({
          x: player.x + Math.cos(a) * r,
          startY: player.y - 340,
          landY: player.y + Math.sin(a) * r,
          t: 0,
          dur: 0.42
        });
      }
    }
    for (let i = player.candies.length - 1; i >= 0; i--) {
      const c = player.candies[i];
      c.t += dt;
      const p = Math.min(1, c.t / c.dur);
      c.y = c.startY + (c.landY - c.startY) * p;
      if (p >= 1) {
        const tgt = nearestEnemyFrom(c.x, c.y, 40, null);
        if (tgt) {
          dealDamage(tgt, C.damage, { x: tgt.x, y: tgt.y });
        }
        burst(c.x, c.y, '#ff8fab', 5);
        player.candies.splice(i, 1);
      }
    }
  }

  function updateShockwaves(dt) {
    const lv = player.der.shockLevel;
    if (lv <= 0) return;
    const S = CONFIG.SKILLS.shockwave;
    player.shockCd -= dt;
    if (player.shockCd <= 0) {
      player.shockCd = S.cd[lv - 1];
      player.shockwaves.push({ r: 0, maxR: S.radius[lv - 1], t: 0, dur: 0.6, hitSet: new Set() });
    }
    for (let i = player.shockwaves.length - 1; i >= 0; i--) {
      const w = player.shockwaves[i];
      w.t += dt;
      const p = Math.min(1, w.t / w.dur);
      w.r = w.maxR * p;
      aliveTargets().forEach(function (t) {
        if (w.hitSet.has(t) || t.hp <= 0) return;
        const d = Math.hypot(t.x - player.x, t.y - player.y);
        if (d >= w.r - 45 && d <= w.r + 8) {
          w.hitSet.add(t);
          const dd = Math.hypot(t.x - player.x, t.y - player.y) || 1;
          dealDamage(t, S.damage, { x: t.x, y: t.y, dir: { x: (t.x - player.x) / dd, y: (t.y - player.y) / dd } });
          t.slowMul = 1 - S.slow;
          t.slowT = S.slowDur;
        }
      });
      if (p >= 1) player.shockwaves.splice(i, 1);
    }
  }

  function updateShields(dt) {
    const lv = player.der.shieldLevel;
    if (lv <= 0) return;
    const S = CONFIG.SKILLS.shield;
    player.shields.forEach(function (s) {
      s.angle += S.speed * dt;
      s.cd -= dt;
      const sx = player.x + Math.cos(s.angle) * S.radius;
      const sy = player.y + Math.sin(s.angle) * S.radius;
      // 接触碰撞伤害
      if (s.cd <= 0) {
        const hit = nearestEnemyFrom(sx, sy, 14, null);
        if (hit) {
          s.cd = S.hitCd;
          const kd = Math.hypot(hit.x - sx, hit.y - sy) || 1;
          dealDamage(hit, S.damage[lv - 1], { x: hit.x, y: hit.y, dir: { x: (hit.x - sx) / kd, y: (hit.y - sy) / kd } });
          hit.x += ((hit.x - sx) / kd) * 14;
          hit.y += ((hit.y - sy) / kd) * 14;
          burst(sx, sy, '#4a90e2', 4);
        }
      }
      // 抵消敌方远程泡泡
      for (let i = enemyBullets.length - 1; i >= 0; i--) {
        const eb = enemyBullets[i];
        if (Math.hypot(eb.x - sx, eb.y - sy) < 12 + eb.r) {
          enemyBullets.splice(i, 1);
          burst(sx, sy, '#ffffff', 3);
        }
      }
    });
  }

  function updateCannons(dt) {
    const lv = player.der.cannonLevel;
    if (lv <= 0) return;
    const C = CONFIG.SKILLS.cannon;
    player.cannons.forEach(function (c) {
      c.cd -= dt;
      if (c.cd > 0) return;
      const cx = player.x + Math.cos(c.angle) * 70;
      const cy = player.y + Math.sin(c.angle) * 70;
      const tgt = nearestEnemyFrom(cx, cy, C.range, null);
      if (!tgt) return;
      c.cd = C.interval[lv - 1];
      const a = Math.atan2(tgt.y - cy, tgt.x - cx);
      bubbles.push({
        x: cx, y: cy,
        vx: Math.cos(a) * C.bulletSpeed,
        vy: Math.sin(a) * C.bulletSpeed,
        r: 6, dmg: C.damage,
        pierce: 0, bounce: 0, hitSet: new Set(),
        life: C.life, kind: 'cream', traveled: 0
      });
    });
  }

  function updateSpikes(dt, moving) {
    const lv = player.der.spikeLevel;
    if (lv <= 0) return;
    const S = CONFIG.SKILLS.spike;
    // 按累计移动距离生成，禁止连续生成
    if (moving && player.moveDist >= S.distance) {
      player.moveDist = 0;
      player.spikes.push({ x: player.x, y: player.y, life: S.life[lv - 1], tick: 0 });
      if (player.spikes.length > S.max) player.spikes.shift();
    }
    for (let i = player.spikes.length - 1; i >= 0; i--) {
      const sp = player.spikes[i];
      sp.life -= dt;
      sp.tick -= dt;
      if (sp.tick <= 0) {
        sp.tick = S.tick;
        enemies.forEach(function (e) {
          if (e.hp <= 0) return;
          if (Math.hypot(e.x - sp.x, e.y - sp.y) < 16 + e.r) {
            dealDamage(e, S.damage[lv - 1], { silent: true, x: e.x, y: e.y });
            e.slowMul = 1 - S.slow;
            e.slowT = S.slowDur;
          }
        });
      }
      if (sp.life <= 0) player.spikes.splice(i, 1);
    }
  }

  function updateBeams(dt) {
    const lv = player.der.beamLevel;
    if (lv <= 0) return;
    const B = CONFIG.SKILLS.beam;
    player.beamCd -= dt;
    if (player.beamCd <= 0) {
      player.beamCd = B.cd[lv - 1];
      player.beams.push({ ang: 0, t: 0, dur: B.dur[lv - 1], tick: 0 });
    }
    for (let i = player.beams.length - 1; i >= 0; i--) {
      const bm = player.beams[i];
      bm.t += dt;
      bm.ang = (bm.ang + (Math.PI * 2 / bm.dur) * dt) % (Math.PI * 2);
      bm.tick -= dt;
      if (bm.tick <= 0) {
        bm.tick = B.tick;
        aliveTargets().forEach(function (t) {
          const a = Math.atan2(t.y - player.y, t.x - player.x);
          let diff = Math.abs(a - bm.ang);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
        const d = Math.hypot(t.x - player.x, t.y - player.y);
        if (diff < B.halfAngle && d < B.length) {
          dealDamage(t, B.damage, { dot: true, x: t.x, y: t.y });
        }
        });
      }
      if (bm.t >= bm.dur) player.beams.splice(i, 1);
    }
  }

  function updateSugars(dt) {
    const lv = player.der.sugarLevel;
    if (lv <= 0) return;
    const S = CONFIG.SKILLS.sugarBall;
    player.sugarCd -= dt;
    if (player.sugarCd <= 0) {
      player.sugarCd = S.interval;
      const tgt = nearestEnemy(player.x, player.y, 99999);
      let a = Math.atan2(player.aimY, player.aimX);
      if (tgt) a = Math.atan2(tgt.y - player.y, tgt.x - player.x);
      player.sugars.push({
        x: player.x + Math.cos(a) * player.radius,
        y: player.y + Math.sin(a) * player.radius,
        vx: Math.cos(a) * S.speed,
        vy: Math.sin(a) * S.speed,
        dmg: S.damage[lv - 1],
        bounces: S.bounce[lv - 1],
        hitSet: new Set(),
        life: 1.6
      });
      // 同屏上限：超出时最旧的直接消失
      if (player.sugars.length > S.max) player.sugars.shift();
    }
    for (let i = player.sugars.length - 1; i >= 0; i--) {
      const s = player.sugars[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) { player.sugars.splice(i, 1); continue; }
      let hit = null;
      const near = queryEnemies(s.x, s.y, 9 + 30);
      for (let j = 0; j < near.length; j++) {
        const t = near[j];
        if (t.hp <= 0 || s.hitSet.has(t)) continue;
        if (Math.hypot(s.x - t.x, s.y - t.y) < t.r + 9) { hit = t; break; }
      }
      if (!hit && miniBoss && miniBoss.hp > 0 && !s.hitSet.has(miniBoss) &&
          Math.hypot(s.x - miniBoss.x, s.y - miniBoss.y) < miniBoss.r + 9) hit = miniBoss;
      if (!hit && finalBoss && finalBoss.hp > 0 && !s.hitSet.has(finalBoss) &&
          Math.hypot(s.x - finalBoss.x, s.y - finalBoss.y) < finalBoss.r + 9) hit = finalBoss;
      if (!hit) continue;
      s.hitSet.add(hit);
      const spd = Math.hypot(s.vx, s.vy) || 1;
      dealDamage(hit, s.dmg, { x: hit.x, y: hit.y, dir: { x: s.vx / spd, y: s.vy / spd } });
      burst(s.x, s.y, '#ff8fab', 5);
      if (s.bounces > 0) {
        s.bounces--;
        s.dmg *= S.bounceDmgMul;
        const nxt = nearestEnemyFrom(s.x, s.y, S.range, s.hitSet);
        if (nxt) {
          const a = Math.atan2(nxt.y - s.y, nxt.x - s.x);
          const sp = Math.hypot(s.vx, s.vy);
          s.vx = Math.cos(a) * sp;
          s.vy = Math.sin(a) * sp;
        }
      } else {
        player.sugars.splice(i, 1);
      }
    }
  }

  /* ---------------- 新增视觉技能 ---------------- */
  function updateWheels(dt) {
    const lv = player.der.wheelLevel;
    if (lv <= 0) return;
    const W = CONFIG.SKILLS.jellyWheel;
    player.wheels.forEach(function (w) {
      w.angle += W.speed[lv - 1] * dt;
      w.cd -= dt;
      const wx = player.x + Math.cos(w.angle) * W.radius;
      const wy = player.y + Math.sin(w.angle) * W.radius;
      if (w.cd <= 0) {
        const hit = nearestEnemyFrom(wx, wy, W.wheelR + 4, null);
        if (hit) {
          w.cd = W.hitCd;
          const kd = Math.hypot(hit.x - wx, hit.y - wy) || 1;
          dealDamage(hit, W.damage[lv - 1], { x: hit.x, y: hit.y, dir: { x: (hit.x - wx) / kd, y: (hit.y - wy) / kd } });
          hit.x += ((hit.x - wx) / kd) * W.knockback;
          hit.y += ((hit.y - wy) / kd) * W.knockback;
          burst(wx, wy, '#ffd166', 4);
        }
      }
    });
  }

  function updateMeteors(dt) {
    const lv = player.der.meteorLevel;
    if (lv <= 0) return;
    const M = CONFIG.SKILLS.candyMeteor;
    player.meteorCd -= dt;
    if (player.meteorCd <= 0) {
      player.meteorCd = M.cd[lv - 1];
      // 敌人密集区域：160px 邻域计数最高者
      let target = randomTarget();
      let bestCount = -1;
      enemies.forEach(function (e) {
        if (e.hp <= 0) return;
        let count = 0;
        enemies.forEach(function (o) {
          if (o.hp <= 0) return;
          if (Math.hypot(o.x - e.x, o.y - e.y) < M.clusterR) count++;
        });
        if (count > bestCount) { bestCount = count; target = e; }
      });
      const tx = target ? target.x : player.x + (Math.random() - 0.5) * 400;
      const ty = target ? target.y : player.y + (Math.random() - 0.5) * 400;
      player.meteors.push({ x: tx, y: ty, phase: 'telegraph', t: 0, lv: lv });
    }
    for (let i = player.meteors.length - 1; i >= 0; i--) {
      const m = player.meteors[i];
      m.t += dt;
      if (m.phase === 'telegraph') {
        if (m.t >= M.telegraph) {
          m.phase = 'fall';
          m.t = 0;
        }
      } else if (m.phase === 'fall') {
        const fallT = 500 / M.fallSpeed;
        if (m.t >= fallT) {
          const rad = M.radius[m.lv - 1];
          aliveTargets().forEach(function (t) {
            const d = Math.hypot(t.x - m.x, t.y - m.y);
            if (d < rad + t.r) {
              const dd = d || 1;
              dealDamage(t, M.damage[m.lv - 1], { x: t.x, y: t.y, dir: { x: (t.x - m.x) / dd, y: (t.y - m.y) / dd } });
            }
          });
          burst(m.x, m.y, '#ff8fab', 16);
          playAttackSfx('explode', 150);
          player.meteors.splice(i, 1);
        }
      }
    }
  }

  function updateFountains(dt) {
    const lv = player.der.fountainLevel;
    if (lv <= 0) return;
    const F = CONFIG.SKILLS.jellyFountain;
    player.fountainCd -= dt;
    if (player.fountainCd <= 0) {
      player.fountainCd = F.interval;
      const n = F.count[lv - 1];
      const base = Math.atan2(player.aimY, player.aimX);
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * 0.5;
        player.fountains.push({
          x: player.x + Math.cos(a) * F.ahead,
          y: player.y + Math.sin(a) * F.ahead,
          t: 0, dur: F.dur[lv - 1], tick: 0, lv: lv
        });
      }
    }
    for (let i = player.fountains.length - 1; i >= 0; i--) {
      const f = player.fountains[i];
      f.t += dt;
      f.tick -= dt;
      if (f.tick <= 0) {
        f.tick = F.tick;
        const rad = F.radius[f.lv - 1];
        enemies.forEach(function (e) {
          if (e.hp <= 0) return;
          if (Math.hypot(e.x - f.x, e.y - f.y) < rad + e.r) {
            dealDamage(e, F.damage, { silent: true, x: e.x, y: e.y });
          }
        });
        burst(f.x, f.y - 10, '#ffd166', 3);
      }
      if (f.t >= f.dur) player.fountains.splice(i, 1);
    }
  }

  /* ---------------- 更新 ---------------- */
  function update(dt) {
    if (!running || ended) return;
    // 命中停顿：冻结世界更新，画面照常绘制
    if (hitstop > 0) {
      hitstop -= dt;
      return;
    }
    elapsed += dt;

    // 瞄准方向
    const ad = aimDir();
    player.aimX = ad.x;
    player.aimY = ad.y;

    // 移动（保持原有手感）
    let mx = 0, my = 0;
    if (keys['KeyW'] || keys['ArrowUp']) my -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) my += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
    if (joy.active) { mx += joy.dx; my += joy.dy; }
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const moving = ml > 0;
    player.x += mx * player.der.moveSpeed * dt;
    player.y += my * player.der.moveSpeed * dt;
    if (moving) player.moveDist += Math.hypot(mx, my) * player.der.moveSpeed * dt;

    // 怪物刷新
    spawnTimer -= dt * 1000;
    if (spawnTimer <= 0) {
      const minute = Math.min(Math.floor(elapsed / 60), CONFIG.SPAWN.intervalMs.length - 1);
      spawnTimer = CONFIG.SPAWN.intervalMs[minute];
      const batch = CONFIG.SPAWN.batch[minute];
      for (let i = 0; i < batch; i++) {
        if (enemies.length >= CONFIG.MAX_ENEMIES) break;
        spawnEnemy();
      }
    }

    // Boss 出场
    if (!miniSpawned && elapsed >= CONFIG.MINI_BOSS_TIME) {
      miniSpawned = true;
      spawnMiniBoss();
    }
    if (!finalSpawned && elapsed >= CONFIG.DURATION) {
      finalSpawned = true;
      spawnFinalBoss();
    }

    // 每帧构建一次空间网格供碰撞/索敌查询
    buildSpatialGrid();

    // 主武器自动持续发射
    player.shotCd -= dt;
    if (player.shotCd <= 0) {
      player.shotCd = CONFIG.BUBBLE.fireInterval;
      shootPlayerBubbles();
    }

    // 环绕小史莱姆 / 气球
    const orbSpeed = CONFIG.SKILLS.orbit.speed;
    player.slimes.forEach(function (s) {
      s.angle += orbSpeed * dt;
      s.cd -= dt;
      if (s.cd <= 0) {
        s.cd = CONFIG.SKILLS.miniSlime.fireInterval;
        fireMiniSlime(s);
      }
    });
    player.balloons.forEach(function (b) {
      b.angle += orbSpeed * dt;
      b.cd -= dt;
      const bx = player.x + Math.cos(b.angle) * CONFIG.SKILLS.balloon.radius;
      const by = player.y + Math.sin(b.angle) * CONFIG.SKILLS.balloon.radius;
      if (b.cd <= 0) {
        const hit = nearestEnemyFrom(bx, by, 14, null);
        if (hit) {
          b.cd = CONFIG.SKILLS.balloon.hitCd;
          const kd = Math.hypot(hit.x - bx, hit.y - by) || 1;
          dealDamage(hit, CONFIG.SKILLS.balloon.damage, { x: hit.x, y: hit.y, dir: { x: (hit.x - bx) / kd, y: (hit.y - by) / kd } });
          hit.x += ((hit.x - bx) / kd) * CONFIG.SKILLS.balloon.knockback;
          hit.y += ((hit.y - by) / kd) * CONFIG.SKILLS.balloon.knockback;
          burst(bx, by, '#9b59b6', 4);
        }
      }
    });

    // 闪电
    if (player.der.lightning > 0) {
      player.lightningCd -= dt;
      if (player.lightningCd <= 0) {
        player.lightningCd = CONFIG.SKILLS.lightning.interval;
        for (let i = 0; i < player.der.lightning; i++) castLightning();
      }
    }

    // 脚下光圈
    if (player.der.ringLevel > 0) {
      player.ringTick -= dt;
      if (player.ringTick <= 0) {
        player.ringTick = CONFIG.SKILLS.ring.tick;
        const rr = player.der.ringRadius;
        enemies.forEach(function (e) {
          if (e.hp <= 0) return;
          if (Math.hypot(e.x - player.x, e.y - player.y) < rr + e.r) {
            const dd = Math.hypot(e.x - player.x, e.y - player.y) || 1;
            dealDamage(e, CONFIG.SKILLS.ring.damage, { x: e.x, y: e.y, dir: { x: (e.x - player.x) / dd, y: (e.y - player.y) / dd } });
          }
        });
      }
    }

    // 激光
    if (player.der.laserLevel > 0) {
      player.laserCd -= dt;
      if (player.laserCd <= 0) {
        player.laserCd = player.der.laserCd;
        fireLaser();
      }
    }

    // 新增召唤技能
    updateJellies(dt);
    updateCandies(dt);
    updateShockwaves(dt);
    updateShields(dt);
    updateCannons(dt);
    updateSpikes(dt, moving);
    updateBeams(dt);
    updateSugars(dt);
    updateWheels(dt);
    updateMeteors(dt);
    updateFountains(dt);

    // 玩家泡泡（网格碰撞 + Boss 单独判定）
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.traveled += Math.hypot(b.vx, b.vy) * dt;
      b.life -= dt;
      if (b.life <= 0) {
        bubbles.splice(i, 1);
        continue;
      }
      let alive = true;
      const near = queryEnemies(b.x, b.y, b.r + 30);
      for (let j = 0; j < near.length; j++) {
        const t = near[j];
        if (t.hp <= 0 || b.hitSet.has(t)) continue;
        if (Math.hypot(b.x - t.x, b.y - t.y) < t.r + b.r) {
          if (!hitBubbleTarget(b, t)) { bubbles.splice(i, 1); alive = false; break; }
        }
      }
      if (alive && miniBoss && miniBoss.hp > 0 && !b.hitSet.has(miniBoss) &&
          Math.hypot(b.x - miniBoss.x, b.y - miniBoss.y) < miniBoss.r + b.r) {
        if (!hitBubbleTarget(b, miniBoss)) { bubbles.splice(i, 1); alive = false; }
      }
      if (alive && finalBoss && finalBoss.hp > 0 && !b.hitSet.has(finalBoss) &&
          Math.hypot(b.x - finalBoss.x, b.y - finalBoss.y) < finalBoss.r + b.r) {
        if (!hitBubbleTarget(b, finalBoss)) { bubbles.splice(i, 1); }
      }
    }

    function hitBubbleTarget(b, t) {
      b.hitSet.add(t);
      const spd = Math.hypot(b.vx, b.vy) || 1;
      dealDamage(t, b.dmg, { dir: { x: b.vx / spd, y: b.vy / spd }, x: b.x, y: b.y });
      burst(b.x, b.y, t.color || '#d7e7f6', 4);
      if (b.pierce > 0) { b.pierce--; return true; }
      if (b.bounce > 0) {
        const nxt = nearestEnemyFrom(b.x, b.y, player.der.bounceRange, b.hitSet);
        if (nxt) {
          b.bounce--;
          const a = Math.atan2(nxt.y - b.y, nxt.x - b.x);
          const sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(a) * sp;
          b.vy = Math.sin(a) * sp;
          return true;
        }
      }
      return false;
    }

    // 敌人移动与接触伤害
    const sd = sleepDist();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const d = Math.hypot(player.x - e.x, player.y - e.y) || 0.01;
      // 视口外休眠：暂停 AI 与接触伤害，仅保留坐标；死亡清理仍执行
      if (d > sd) {
        e.asleep = true;
        e.hitFlash = Math.max(0, (e.hitFlash || 0) - dt);
        e.slowT = Math.max(0, (e.slowT || 0) - dt);
        if (e.hp <= 0) enemies.splice(i, 1);
        continue;
      }
      e.asleep = false;
      e.wob += dt * (e.type === 'small' ? 9 : 6);
      e.hitFlash = Math.max(0, (e.hitFlash || 0) - dt);
      e.slowT = Math.max(0, (e.slowT || 0) - dt);
      const sm = e.slowT > 0 ? (e.slowMul || 1) : 1;
      // 远处降频：移动方向每 2 帧计算一次
      const far = d > CONFIG.PERF.farDist;
      let tx, ty;
      if (far) {
        e.aiTick = (e.aiTick || 0) + 1;
        if (e.aiTick % 2 === 1) {
          tx = e.dirX || (player.x - e.x) / d;
          ty = e.dirY || (player.y - e.y) / d;
        } else {
          tx = (player.x - e.x) / d;
          ty = (player.y - e.y) / d;
          e.dirX = tx; e.dirY = ty;
        }
      } else {
        tx = (player.x - e.x) / d;
        ty = (player.y - e.y) / d;
        e.dirX = tx; e.dirY = ty;
      }
      if (e.type === 'flying') {
        // 保持距离 + 侧向游走，远处向玩家射击
        const keep = CONFIG.FLYING.keepDist;
        let vx = 0, vy = 0;
        if (d > keep + 60) {
          vx = tx; vy = ty;
        } else if (d < keep - 60) {
          vx = -tx; vy = -ty;
        } else {
          vx = -ty * e.strafe;
          vy = tx * e.strafe;
        }
        e.x += vx * e.speed * sm * dt;
        e.y += vy * e.speed * sm * dt;
        e.shotCd -= dt;
        if (e.shotCd <= 0 && d < 640) {
          e.shotCd = CONFIG.FLYING.shotInterval;
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          enemyBullets.push({
            x: e.x, y: e.y,
            vx: Math.cos(a) * CONFIG.FLYING.shotSpeed,
            vy: Math.sin(a) * CONFIG.FLYING.shotSpeed,
            r: CONFIG.FLYING.shotRadius,
            dmg: CONFIG.FLYING.shotDamage,
            life: CONFIG.FLYING.shotLife
          });
        }
      } else {
        e.x += tx * e.speed * sm * dt;
        e.y += ty * e.speed * sm * dt;
      }
      if (e.hp > 0 && d < player.radius + e.r && player.invuln <= 0) {
        hurtPlayer(e.dmg);
      }
      if (e.hp <= 0) enemies.splice(i, 1);
    }

    // 敌人子弹
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const eb = enemyBullets[i];
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      eb.life -= dt;
      if (eb.life <= 0) {
        enemyBullets.splice(i, 1);
        continue;
      }
      if (Math.hypot(eb.x - player.x, eb.y - player.y) < player.radius + eb.r && player.invuln <= 0) {
        hurtPlayer(eb.dmg, !!eb.boss);
        enemyBullets.splice(i, 1);
      }
    }

    // 小 Boss
    if (miniBoss && miniBoss.hp > 0) updateMiniBoss(dt);

    // 最终 Boss
    if (finalBoss && finalBoss.hp > 0) updateFinalBoss(dt);

    player.invuln = Math.max(0, player.invuln - dt);
    player.healPulse = Math.max(0, player.healPulse - dt * 1.2);

    // 经验球
    for (let i = orbs.length - 1; i >= 0; i--) {
      if (!running) continue; // 升级暂停后本帧不再吸取
      const o = orbs[i];
      o.t += dt;
      const dx = player.x - o.x, dy = player.y - o.y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const mag = player.der.magnet;
      // 超出视口休眠范围时跳过磁吸计算
      if (dist < mag && dist <= sleepDist()) {
        const sp = 60 + 460 * (1 - dist / mag);
        o.x += (dx / dist) * sp * dt;
        o.y += (dy / dist) * sp * dt;
      }
      if (dist < player.radius + 12) {
        gainXp(Math.round(o.v * player.der.xpMul));
        orbs.splice(i, 1);
      } else if (o.t > 25) {
        orbs.splice(i, 1);
      }
    }

    // 掉落物（爱心 / 宝箱）
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.t += dt;
      const dx = player.x - d.x, dy = player.y - d.y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const mag = player.der.magnet;
      if (dist < mag && dist <= sleepDist()) {
        const sp = 60 + 460 * (1 - dist / mag);
        d.x += (dx / dist) * sp * dt;
        d.y += (dy / dist) * sp * dt;
      }
      if (dist < player.radius + 14) {
        if (d.type === 'heart') {
          const healed = Math.min(CONFIG.DROPS.heartHeal, player.maxHp - player.hp);
          player.hp += healed;
          player.healPulse = 0.7;
          burst(player.x, player.y, '#6fae4f', 8);
          if (healed > 0) GC.toast('❤ 回复 ' + Math.round(healed) + ' 点生命！', 'good');
        } else if (d.type === 'chest') {
          openChest();
        }
        GC.playWin();
        drops.splice(i, 1);
        if (!running) break; // 宝箱面板暂停，其余掉落物下一帧再结算
      } else if (d.t > 25) {
        drops.splice(i, 1);
      }
    }

    // 粒子
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.t >= p.life) particles.splice(i, 1);
    }

    // 击杀击退残留
    for (let i = dying.length - 1; i >= 0; i--) {
      const d = dying[i];
      d.t += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.t >= d.life) dying.splice(i, 1);
    }

    // 伤害跳字
    for (let i = dmgTexts.length - 1; i >= 0; i--) {
      const d = dmgTexts[i];
      d.t += dt;
      d.y -= 36 * dt;
      if (d.t >= d.life) dmgTexts.splice(i, 1);
    }

    // 闪电特效计时
    for (let i = lightnings.length - 1; i >= 0; i--) {
      lightnings[i].t += dt;
      if (lightnings[i].t >= lightnings[i].life) lightnings.splice(i, 1);
    }

    // 激光特效计时
    for (let i = lasers.length - 1; i >= 0; i--) {
      lasers[i].t += dt;
      if (lasers[i].t >= lasers[i].life) lasers.splice(i, 1);
    }

    shake = Math.max(0, shake - dt * 1.4);
    microShake = Math.max(0, microShake - dt);
    updateHud();
  }

  function gainXp(v) {
    xp += v;
    if (xp >= xpNeed()) {
      xp -= xpNeed();
      levelUp();
    }
  }

  function hurtPlayer(dmg, bossSkill) {
    if (player.invuln > 0) return;
    player.hp -= Math.max(1, Math.round(dmg));
    player.invuln = 1;
    // 仅 Boss 大招命中玩家时保留 ≤1px、≤0.1s 的极轻微震动
    if (bossSkill) microShake = CONFIG.FEEL.microShakeTime;
    burst(player.x, player.y, '#e74c8b', 8);
    triggerHurtFlash();
    updateHud();
    if (player.hp <= 0) {
      player.hp = 0;
      onLose();
    }
  }

  function triggerHurtFlash() {
    const hf = document.getElementById('hurtFlash');
    if (!hf) return;
    hf.classList.remove('on');
    void hf.offsetWidth; // 重启动画
    hf.classList.add('on');
    setTimeout(function () { if (hf.isConnected) hf.classList.remove('on'); }, 180);
  }

  /* ---------------- 打击感与统一伤害出口 ---------------- */
  function addDmgText(x, y, val, crit, small) {
    // 同屏上限 8：超出时合并到最近的跳字，否则并入最早一个
    if (dmgTexts.length >= CONFIG.FEEL.dmgTextCap) {
      let best = null, bd = 80;
      dmgTexts.forEach(function (d) {
        const dist = Math.hypot(d.x - x, d.y - y);
        if (dist < bd) { bd = dist; best = d; }
      });
      const target = best || dmgTexts[0];
      if (target) {
        target.val += val;
        target.crit = target.crit || !!crit;
        target.t = 0;
      }
      return;
    }
    dmgTexts.push({ x: x, y: y, val: val, crit: !!crit, small: !!small, t: 0, life: CONFIG.FEEL.dmgTextLife });
  }

  function dealDamage(t, dmg, opts) {
    opts = opts || {};
    const final = Math.max(0, Math.round(dmg));
    if (opts.dir) t.kbDir = opts.dir;
    if (!opts.silent) addDmgText(t.x, t.y - t.r, final, false, opts.dot === true);
    t.hp -= final;
    if (t.hp <= 0) {
      playAttackSfx('kill', 80);
      // 仅击杀：0.05s 极短停顿 + 单次闪白 + 击退残留
      hitstop = Math.max(hitstop, CONFIG.FEEL.hitstopKill);
      t.hitFlash = CONFIG.FEEL.flashTime;
      if (t !== miniBoss && t !== finalBoss && !t._dyingAdded) {
        t._dyingAdded = true;
        const dir = opts.dir || { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 };
        dying.push({
          x: t.x, y: t.y, r: t.r, color: t.color, type: t.type,
          vx: dir.x * CONFIG.FEEL.knockbackSpeed,
          vy: dir.y * CONFIG.FEEL.knockbackSpeed,
          t: 0, life: CONFIG.FEEL.knockbackLife
        });
      }
      handleKill(t);
    } else if (!opts.silent && !opts.dot) {
      playAttackSfx('hit', 45);
    }
    return final;
  }

  /* ---------------- 小 Boss：蓄力冲撞 ---------------- */
  function updateMiniBoss(dt) {
    const b = miniBoss;
    const M = CONFIG.MINI_BOSS;
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    b.wob += dt * 2;

    if (!b.tripleUnlocked && b.hp <= b.maxHp * M.tripleHpRatio) {
      b.tripleUnlocked = true;
      GC.toast('小史莱姆王愤怒了！扇形泡泡更多、三连冲撞！', 'bad');
      b.actionCd = Math.min(b.actionCd, 1);
    }
    // 召唤援军（≤50% 血后数量与频率提升）
    if (!b.summonPhase2 && b.hp <= b.maxHp * 0.5) {
      b.summonPhase2 = true;
      GC.toast('小史莱姆王召集更多援军！', 'bad');
    }
    b.summonCd -= dt;
    if (b.summonCd <= 0) {
      b.summonCd = b.summonPhase2 ? M.summonCdEnraged : M.summonCd;
      const n = b.summonPhase2 ? M.summonCountEnraged : M.summonCount;
      for (let i = 0; i < n; i++) {
        trySpawnEnemy('normal', b.x + (Math.random() - 0.5) * 60, b.y + (Math.random() - 0.5) * 60);
      }
      burst(b.x, b.y, '#d7e7f6', 8);
    }

    if (b.state === 'idle') {
      const d = Math.hypot(player.x - b.x, player.y - b.y) || 0.01;
      b.x += ((player.x - b.x) / d) * b.speed * dt;
      b.y += ((player.y - b.y) / d) * b.speed * dt;
      if (d < player.radius + b.r && player.invuln <= 0) hurtPlayer(b.dmg, true);
      b.actionCd -= dt;
      if (b.actionCd <= 0) {
        if (b.nextAction === 'fan') {
          b.nextAction = 'dash';
          b.state = 'fanTelegraph';
          b.fanT = M.fanTelegraph;
          b.fanDir = { x: (player.x - b.x) / d, y: (player.y - b.y) / d };
        } else {
          b.nextAction = 'fan';
          b.state = 'telegraph';
          b.telegraphT = M.telegraph;
          b.dashDir = { x: (player.x - b.x) / d, y: (player.y - b.y) / d };
          b.dashesLeft = b.tripleUnlocked ? 3 : 1;
        }
      }
    } else if (b.state === 'fanTelegraph') {
      b.fanT -= dt;
      if (b.fanT <= 0) {
        fireFan(b);
        b.state = 'idle';
        b.actionCd = M.actionCd;
      }
    } else if (b.state === 'telegraph') {
      b.telegraphT -= dt;
      if (b.telegraphT <= 0) {
        b.state = 'dash';
        b.dashT = M.dashRange / M.dashSpeed;
      }
    } else if (b.state === 'dash') {
      b.x += b.dashDir.x * M.dashSpeed * dt;
      b.y += b.dashDir.y * M.dashSpeed * dt;
      b.dashT -= dt;
      if (Math.hypot(player.x - b.x, player.y - b.y) < player.radius + b.r && player.invuln <= 0) {
        hurtPlayer(b.dmg, true);
      }
      if (b.dashT <= 0) {
        b.dashesLeft--;
        if (b.dashesLeft > 0) {
          b.state = 'pause';
          b.pauseT = M.dashPause;
        } else {
          b.state = 'idle';
          b.actionCd = M.actionCd;
        }
      }
    } else if (b.state === 'pause') {
      b.pauseT -= dt;
      if (b.pauseT <= 0) {
        b.state = 'telegraph';
        b.telegraphT = M.telegraph;
        const d = Math.hypot(player.x - b.x, player.y - b.y) || 1;
        b.dashDir = { x: (player.x - b.x) / d, y: (player.y - b.y) / d };
      }
    }
  }

  function fireFan(b) {
    const M = CONFIG.MINI_BOSS;
    const count = b.tripleUnlocked ? M.fanCountEnraged : M.fanCount;
    const base = Math.atan2(b.fanDir.y, b.fanDir.x);
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) - 0.5 : 0;
      const a = base + t * M.fanHalfAngle * 2;
      enemyBullets.push({
        x: b.x, y: b.y,
        vx: Math.cos(a) * M.fanSpeed,
        vy: Math.sin(a) * M.fanSpeed,
        r: 7, dmg: M.fanDmg, life: M.fanLife, ring: false, boss: true
      });
    }
  }

  /* ---------------- 最终 Boss：环形泡泡弹 + 蓄力跳砸 ---------------- */
  function updateFinalBoss(dt) {
    const b = finalBoss;
    const F = CONFIG.FINAL_BOSS;
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    b.wob += dt * 1.5;

    // 二阶段：血量 ≤50% 触发狂暴
    if (!b.phase2 && b.hp <= b.maxHp * F.phase2Ratio) {
      b.phase2 = true;
      b.r = F.phase2R;
      b.speed = b.baseSpeed * F.phase2SpeedMul;
      b.nextIdx = 0;
      GC.toast('史莱姆大魔王狂暴了！', 'bad');
      burst(b.x, b.y, '#8e44ad', 20);
    }
    // 召唤飞行史莱姆援军
    b.summonCd -= dt;
    if (b.summonCd <= 0) {
      b.summonCd = F.summonCd;
      for (let i = 0; i < F.summonCount; i++) {
        trySpawnEnemy('flying', b.x + (Math.random() - 0.5) * 80, b.y + (Math.random() - 0.5) * 80);
      }
      burst(b.x, b.y, '#eadcf7', 8);
    }

    const cd = b.baseCd * (b.phase2 ? F.phase2CdMul : 1);

    if (b.state === 'idle') {
      const d = Math.hypot(player.x - b.x, player.y - b.y) || 0.01;
      b.x += ((player.x - b.x) / d) * b.speed * dt;
      b.y += ((player.y - b.y) / d) * b.speed * dt;
      if (d < player.radius + b.r && player.invuln <= 0) hurtPlayer(b.dmg, true);
      b.actionCd -= dt;
      if (b.actionCd <= 0) {
        const cycle = b.phase2 ? F.cyclePhase2 : F.cycle;
        const next = cycle[b.nextIdx % cycle.length];
        b.nextIdx++;
        if (next === 'ring') {
          fireRing(b);
          b.actionCd = cd;
        } else if (next === 'slam') {
          b.state = 'slamTelegraph';
          b.telegraphT = F.slamTelegraph;
          b.slamX = player.x;
          b.slamY = player.y;
        } else if (next === 'charge') {
          b.state = 'chargeTelegraph';
          b.telegraphT = F.chargeTelegraph;
          b.dashDir = { x: (player.x - b.x) / d, y: (player.y - b.y) / d };
        } else {
          // 连续弹幕
          b.state = 'barrage';
          b.barrageT = F.barrageCount * F.barrageInterval;
          b.barrageShot = 0;
          b.barrageDir = { x: (player.x - b.x) / d, y: (player.y - b.y) / d };
        }
      }
    } else if (b.state === 'slamTelegraph') {
      b.telegraphT -= dt;
      if (b.telegraphT <= 0) {
        b.state = 'air';
        b.airT = F.airTime;
      }
    } else if (b.state === 'air') {
      b.airT -= dt;
      if (b.airT <= 0) {
        b.state = 'idle';
        b.actionCd = cd;
        b.x = b.slamX;
        b.y = b.slamY;
        if (Math.hypot(player.x - b.slamX, player.y - b.slamY) < F.slamRadius) {
          hurtPlayer(F.slamDmg, true);
        }
        burst(b.slamX, b.slamY, '#8e44ad', 20);
      }
    } else if (b.state === 'chargeTelegraph') {
      b.telegraphT -= dt;
      if (b.telegraphT <= 0) {
        b.state = 'chargeDash';
        b.dashT = F.chargeRange / F.chargeSpeed;
      }
    } else if (b.state === 'chargeDash') {
      b.x += b.dashDir.x * F.chargeSpeed * dt;
      b.y += b.dashDir.y * F.chargeSpeed * dt;
      b.dashT -= dt;
      if (Math.hypot(player.x - b.x, player.y - b.y) < player.radius + b.r && player.invuln <= 0) {
        hurtPlayer(F.chargeDmg, true);
      }
      if (b.dashT <= 0) {
        b.state = 'idle';
        b.actionCd = cd;
      }
    } else if (b.state === 'barrage') {
      b.barrageShot -= dt;
      if (b.barrageShot <= 0) {
        b.barrageShot = F.barrageInterval;
        const a = Math.atan2(b.barrageDir.y, b.barrageDir.x) + (Math.random() - 0.5) * F.barrageJitter * 2;
        enemyBullets.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * F.barrageSpeed,
          vy: Math.sin(a) * F.barrageSpeed,
          r: 6, dmg: F.barrageDmg, life: 2.2, ring: false, boss: true
        });
      }
      b.barrageT -= dt;
      if (b.barrageT <= 0) {
        b.state = 'idle';
        b.actionCd = cd;
      }
    }
  }

  function fireRing(b) {
    const F = CONFIG.FINAL_BOSS;
    for (let i = 0; i < F.ringCount; i++) {
      const a = (i / F.ringCount) * Math.PI * 2;
      enemyBullets.push({
        x: b.x, y: b.y,
        vx: Math.cos(a) * F.ringSpeed,
        vy: Math.sin(a) * F.ringSpeed,
        r: 8, dmg: F.ringDmg, life: F.ringLife, ring: true, boss: true
      });
    }
  }

  function miniBossDefeated() {
    const b = miniBoss;
    burst(b.x, b.y, '#e67e22', 30);
    shake = 0.7;
    for (let i = 0; i < 8; i++) {
      orbs.push({ x: b.x + (Math.random() - 0.5) * 50, y: b.y + (Math.random() - 0.5) * 50, r: 8, t: 0, v: CONFIG.XP.orbValue });
    }
    drops.push({ type: 'heart', x: b.x, y: b.y, t: 0 });
    drops.push({ type: 'chest', x: b.x + 18, y: b.y + 6, t: 0 });
    GC.toast('击败小史莱姆王！获得大量奖励！', 'good');
    GC.playWin();
    miniBoss = null;
  }

  function finalBossDefeated() {
    burst(finalBoss.x, finalBoss.y, '#8e44ad', 40);
    shake = 1;
    ended = true;
    running = false;
    setTimeout(function () {
      GC.showDialogue(DIALOGUES.win, function () {
        GC.addFragment('seal_survivor');
        GC.goToPage('../../hall.html', false);
      });
    }, 600);
  }

  /* ---------------- 绘制 ---------------- */
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 14);
    }
    if (microShake > 0) {
      ctx.translate((Math.random() - 0.5) * CONFIG.FEEL.microShakeAmp * 2, (Math.random() - 0.5) * CONFIG.FEEL.microShakeAmp * 2);
    }
    ctx.translate(W / 2 - player.x, H / 2 - player.y);

    drawGrid();
    orbs.forEach(drawOrb);
    drops.forEach(drawDrop);
    // 敌人批量绘制：样式提升到循环外，休眠敌人跳过
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < enemies.length; i++) {
      if (!enemies[i].asleep) drawEnemy(enemies[i]);
    }
    dying.forEach(drawDying);
    if (miniBoss && miniBoss.hp > 0) drawMiniBoss();
    if (finalBoss && finalBoss.hp > 0) drawFinalBoss();
    enemyBullets.forEach(drawEnemyBullet);
    bubbles.forEach(drawBubble);
    drawOrbiters();
    drawRing();
    drawSpikes();
    drawShockwaves();
    drawCandies();
    drawJellies();
    drawSugars();
    drawShields();
    drawCannons();
    drawWheels();
    drawMeteors();
    drawFountains();
    drawPlayer();
    drawBeams();
    lasers.forEach(drawLaser);
    lightnings.forEach(drawLightning);
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
    dmgTexts.forEach(drawDmgText);

    ctx.restore();
  }

  function drawDying(d) {
    const p = d.t / d.life;
    ctx.globalAlpha = 1 - p;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = d.color;
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.8;
    ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawDmgText(d) {
    const p = d.t / d.life;
    ctx.globalAlpha = 1 - p;
    ctx.font = d.crit ? '800 17px system-ui' : (d.small ? '600 11px system-ui' : '600 13px system-ui');
    ctx.fillStyle = d.crit ? '#2d6fd6' : (d.small ? '#7a746c' : '#1a1a1a');
    ctx.textAlign = 'center';
    ctx.fillText(String(d.val), d.x, d.y);
    ctx.globalAlpha = 1;
  }

  function drawGrid() {
    const gs = 60;
    const sx = Math.floor((player.x - W / 2) / gs) * gs;
    const sy = Math.floor((player.y - H / 2) / gs) * gs;
    ctx.strokeStyle = 'rgba(26,26,26,0.07)';
    ctx.lineWidth = 1;
    for (let x = sx; x < player.x + W / 2 + gs; x += gs) {
      ctx.beginPath(); ctx.moveTo(x, sy); ctx.lineTo(x, sy + H + gs * 2); ctx.stroke();
    }
    for (let y = sy; y < player.y + H / 2 + gs; y += gs) {
      ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + W + gs * 2, y); ctx.stroke();
    }
  }

  function drawOrb(o) {
    if (Math.hypot(o.x - player.x, o.y - player.y) > sleepDist()) return;
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r + Math.sin(o.t * 6) * 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#cfe6ff';
    ctx.strokeStyle = '#4a90e2';
    ctx.lineWidth = 1.5;
    ctx.fill(); ctx.stroke();
  }

  function drawDrop(d) {
    if (Math.hypot(d.x - player.x, d.y - player.y) > sleepDist()) return;
    const bob = Math.sin(d.t * 5) * 3;
    ctx.save();
    ctx.translate(d.x, d.y + bob);
    if (d.t > 20 && Math.floor(d.t * 8) % 2 === 0) ctx.globalAlpha = 0.35;
    if (d.type === 'heart') {
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.bezierCurveTo(-9, -3, -5, -12, 0, -4);
      ctx.bezierCurveTo(5, -12, 9, -3, 0, 6);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#e74c8b';
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
    } else {
      ctx.strokeStyle = '#e0a800';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-9, -3, 18, 12);
      ctx.beginPath(); ctx.moveTo(-9, -3); ctx.lineTo(9, -3); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -3, 3.2, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 4, 1.6, 0, Math.PI * 2); ctx.fillStyle = '#e0a800'; ctx.fill();
    }
    ctx.restore();
  }

  function drawEnemy(e) {
    const bounce = Math.sin(e.wob) * 2;
    ctx.beginPath();
    ctx.arc(e.x, e.y + bounce * 0.4, e.r, 0, Math.PI * 2);
    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
    ctx.fill(); ctx.stroke();

    if (e.type === 'flying') {
      // 翅膀
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(e.x - e.r + 2, e.y - 3); ctx.quadraticCurveTo(e.x - e.r - 12, e.y - 14, e.x - e.r - 4, e.y - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(e.x + e.r - 2, e.y - 3); ctx.quadraticCurveTo(e.x + e.r + 12, e.y - 14, e.x + e.r + 4, e.y - 2); ctx.stroke();
    }

    // 眼睛与嘴
    const eyeR = e.type === 'large' ? 3 : 2.2;
    const eyeDy = -2 + bounce * 0.4;
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(e.x - e.r * 0.3, e.y + eyeDy, eyeR, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(e.x + e.r * 0.3, e.y + eyeDy, eyeR, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(e.x, e.y + 6 + bounce * 0.4, e.r * 0.18, 0, Math.PI);
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.6; ctx.stroke();

    // 大型史莱姆：生气眉毛
    if (e.type === 'large') {
      ctx.beginPath();
      ctx.moveTo(e.x - e.r * 0.55, e.y - 8);
      ctx.lineTo(e.x - e.r * 0.08, e.y - 5);
      ctx.moveTo(e.x + e.r * 0.55, e.y - 8);
      ctx.lineTo(e.x + e.r * 0.08, e.y - 5);
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // 大型史莱姆血条
    if (e.maxHp > 10) {
      const w = e.r * 2;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1;
      ctx.fillRect(e.x - w / 2, e.y - e.r - 8, w, 4); ctx.strokeRect(e.x - w / 2, e.y - e.r - 8, w, 4);
      ctx.fillStyle = '#e56b8a';
      ctx.fillRect(e.x - w / 2 + 0.5, e.y - e.r - 7.5, (w - 1) * Math.max(0, e.hp / e.maxHp), 3);
    }

  }

  function drawMiniBoss() {
    const b = miniBoss;
    const M = CONFIG.MINI_BOSS;
    const wob = Math.sin(b.wob) * 3;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = b.hitFlash > 0 ? '#ffffff' : 'rgba(230,126,34,0.30)';
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 3;
    ctx.fill(); ctx.stroke();

    // 王冠
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(b.x - 22, b.y - b.r + 6);
    ctx.lineTo(b.x - 22, b.y - b.r - 12);
    ctx.lineTo(b.x - 9, b.y - b.r - 2);
    ctx.lineTo(b.x, b.y - b.r - 14);
    ctx.lineTo(b.x + 9, b.y - b.r - 2);
    ctx.lineTo(b.x + 22, b.y - b.r - 12);
    ctx.lineTo(b.x + 22, b.y - b.r + 6);
    ctx.stroke();

    // 愤怒表情
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(b.x - 16, b.y - 6 + wob * 0.2, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(b.x + 16, b.y - 6 + wob * 0.2, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(b.x, b.y + 12, 6, 0, Math.PI);
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b.x - 26, b.y - 16);
    ctx.lineTo(b.x - 10, b.y - 12);
    ctx.moveTo(b.x + 26, b.y - 16);
    ctx.lineTo(b.x + 10, b.y - 12);
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 蓄力预警：方向箭头 + 冲撞范围
    if (b.state === 'telegraph' || b.state === 'pause') {
      const pulse = 0.5 + Math.sin(elapsed * 18) * 0.25;
      const ex = b.x + b.dashDir.x * M.dashRange;
      const ey = b.y + b.dashDir.y * M.dashRange;
      ctx.save();
      // 冲撞范围带
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.dashDir.y, b.dashDir.x));
      ctx.globalAlpha = pulse * 0.45;
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(0, -b.r, M.dashRange, b.r * 2);
      ctx.restore();
      // 方向线 + 箭头
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = '#c0392b';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.setLineDash([]);
      const an = Math.atan2(b.dashDir.y, b.dashDir.x);
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(an) * 18, ey + Math.sin(an) * 18);
      ctx.lineTo(ex + Math.cos(an - 2.4) * 22, ey + Math.sin(an - 2.4) * 22);
      ctx.lineTo(ex + Math.cos(an + 2.4) * 22, ey + Math.sin(an + 2.4) * 22);
      ctx.closePath();
      ctx.fillStyle = '#c0392b';
      ctx.fill();
      ctx.restore();
    }

    // 扇形泡泡弹蓄力预警
    if (b.state === 'fanTelegraph') {
      const pulse = 0.5 + Math.sin(elapsed * 18) * 0.25;
      const base = Math.atan2(b.fanDir.y, b.fanDir.x);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = '#e67e22';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + Math.cos(base - M.fanHalfAngle) * 320, b.y + Math.sin(base - M.fanHalfAngle) * 320);
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + Math.cos(base + M.fanHalfAngle) * 320, b.y + Math.sin(base + M.fanHalfAngle) * 320);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x, b.y, 320, base - M.fanHalfAngle, base + M.fanHalfAngle);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFinalBoss() {
    const b = finalBoss;
    const F = CONFIG.FINAL_BOSS;
    let ox = 0, oy = 0, shadow = null;
    if (b.state === 'air') {
      const progress = 1 - b.airT / F.airTime;
      oy = -Math.sin(Math.PI * progress) * 180;
      shadow = { x: b.slamX, y: b.slamY };
    }

    // 落点预警
    if (b.state === 'slamTelegraph') {
      const pulse = 0.5 + Math.sin(elapsed * 16) * 0.25;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(b.slamX, b.slamY, F.slamRadius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(192,57,43,0.12)';
      ctx.fill();
      ctx.strokeStyle = '#c0392b';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (shadow) {
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, 46, 16, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(26,26,26,0.18)';
      ctx.fill();
    }

    ctx.save();
    ctx.translate(b.x, b.y + oy);
    const wob = Math.sin(b.wob) * 3;

    // 顶部尖刺
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 2.6;
    for (let i = -2; i <= 2; i++) {
      const bx = i * 24;
      ctx.beginPath();
      ctx.moveTo(bx - 7, -b.r + 10);
      ctx.lineTo(bx, -b.r - 14);
      ctx.lineTo(bx + 7, -b.r + 10);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fillStyle = b.hitFlash > 0 ? '#ffffff' : 'rgba(142,68,173,0.28)';
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 3.5;
    ctx.fill(); ctx.stroke();

    // 蓄力冲撞预警（紫色范围带）
    if (b.state === 'chargeTelegraph' || b.state === 'chargeDash') {
      const pulse = 0.5 + Math.sin(elapsed * 18) * 0.25;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.dashDir.y, b.dashDir.x));
      ctx.globalAlpha = pulse * 0.45;
      ctx.fillStyle = '#8e44ad';
      ctx.fillRect(0, -b.r, F.chargeRange, b.r * 2);
      ctx.restore();
    }

    // 怒目
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(-28, -8 + wob * 0.2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(28, -8 + wob * 0.2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 18, 8, 0, Math.PI);
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-44, -20);
    ctx.lineTo(-20, -15);
    ctx.moveTo(44, -20);
    ctx.lineTo(20, -15);
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.restore();
  }

  function drawEnemyBullet(eb) {
    ctx.beginPath();
    ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
    ctx.fillStyle = eb.ring ? 'rgba(142,68,173,0.25)' : 'rgba(232,160,181,0.30)';
    ctx.strokeStyle = eb.ring ? '#8e44ad' : '#e8a0b5';
    ctx.lineWidth = 2;
    ctx.fill(); ctx.stroke();
  }

  function drawBubble(b) {
    let fill = 'rgba(74,144,226,0.28)', stroke = '#4a90e2';
    if (b.kind === 'cream') { fill = 'rgba(249,231,207,0.55)'; stroke = '#c98a4b'; }
    else if (b.kind === 'slime') { fill = 'rgba(74,144,226,0.20)'; stroke = '#7aa8e8'; }
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, Math.max(1.2, b.r * 0.18), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fill();
  }

  function drawOrbiters() {
    const orb = CONFIG.SKILLS.orbit;
    player.slimes.forEach(function (s) {
      const sx = player.x + Math.cos(s.angle) * orb.radius;
      const sy = player.y + Math.sin(s.angle) * orb.radius;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(74,144,226,0.30)';
      ctx.strokeStyle = '#4a90e2';
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(sx - 2.5, sy - 1, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 2.5, sy - 1, 1.5, 0, Math.PI * 2); ctx.fill();
    });
    player.balloons.forEach(function (b) {
      const bx = player.x + Math.cos(b.angle) * CONFIG.SKILLS.balloon.radius;
      const by = player.y + Math.sin(b.angle) * CONFIG.SKILLS.balloon.radius;
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.lineTo(bx, by - 8);
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.strokeStyle = '#9b59b6';
      ctx.lineWidth = 2;
      ctx.fill(); ctx.stroke();
    });
  }

  function drawRing() {
    if (player.der.ringLevel <= 0) return;
    const rr = player.der.ringRadius;
    ctx.beginPath();
    ctx.arc(player.x, player.y, rr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(155,89,182,0.07)';
    ctx.fill();
    ctx.strokeStyle = '#9b59b6';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawJellies() {
    player.jellies.forEach(function (j) {
      ctx.beginPath();
      ctx.arc(j.x, j.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,209,102,0.45)';
      ctx.strokeStyle = '#e0a800';
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(j.x - 2.2, j.y - 1, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(j.x + 2.2, j.y - 1, 1.3, 0, Math.PI * 2); ctx.fill();
    });
  }

  function drawCandies() {
    player.candies.forEach(function (c) {
      const p = Math.min(1, c.t / c.dur);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(p * 3);
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,143,171,0.5)';
      ctx.strokeStyle = '#e74c8b';
      ctx.lineWidth = 1.6;
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, -3); ctx.lineTo(-2, 0); ctx.lineTo(-6, 3);
      ctx.moveTo(6, -3); ctx.lineTo(2, 0); ctx.lineTo(6, 3);
      ctx.strokeStyle = '#e74c8b';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawShockwaves() {
    player.shockwaves.forEach(function (w) {
      ctx.beginPath();
      ctx.arc(player.x, player.y, w.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(155,89,182,0.10)';
      ctx.fill();
      ctx.strokeStyle = '#9b59b6';
      ctx.lineWidth = 3;
      ctx.stroke();
    });
  }

  function drawShields() {
    player.shields.forEach(function (s) {
      const sx = player.x + Math.cos(s.angle) * CONFIG.SKILLS.shield.radius;
      const sy = player.y + Math.sin(s.angle) * CONFIG.SKILLS.shield.radius;
      ctx.beginPath();
      ctx.arc(sx, sy, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(74,144,226,0.30)';
      ctx.strokeStyle = '#4a90e2';
      ctx.lineWidth = 2;
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx - 3, sy - 3, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
    });
  }

  function drawCannons() {
    player.cannons.forEach(function (c) {
      const cx = player.x + Math.cos(c.angle) * 70;
      const cy = player.y + Math.sin(c.angle) * 70;
      const tgt = nearestEnemyFrom(cx, cy, CONFIG.SKILLS.cannon.range, null);
      const a = tgt ? Math.atan2(tgt.y - cy, tgt.x - cx) : c.angle + Math.PI;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(3, -3); ctx.lineTo(15, -3); ctx.lineTo(15, 3); ctx.lineTo(3, 3);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    });
  }

  function drawWheels() {
    const W = CONFIG.SKILLS.jellyWheel;
    player.wheels.forEach(function (w) {
      const wx = player.x + Math.cos(w.angle) * W.radius;
      const wy = player.y + Math.sin(w.angle) * W.radius;
      ctx.beginPath();
      ctx.arc(wx, wy, W.wheelR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,209,102,0.30)';
      ctx.strokeStyle = '#e0a800';
      ctx.lineWidth = 3;
      ctx.fill(); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = w.angle * 2 + i * Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + Math.cos(a) * W.wheelR * 0.8, wy + Math.sin(a) * W.wheelR * 0.8);
        ctx.strokeStyle = '#e0a800';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    });
  }

  function drawMeteors() {
    const M = CONFIG.SKILLS.candyMeteor;
    player.meteors.forEach(function (m) {
      if (m.phase === 'telegraph') {
        const pulse = 0.5 + Math.sin(elapsed * 14) * 0.25;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.arc(m.x, m.y, M.radius[m.lv - 1], 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,143,171,0.12)';
        ctx.fill();
        ctx.strokeStyle = '#e74c8b';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        const p = Math.min(1, m.t / (500 / M.fallSpeed));
        ctx.beginPath();
        ctx.arc(m.x, m.y - 500 + p * 500, 16, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,143,171,0.55)';
        ctx.strokeStyle = '#e74c8b';
        ctx.lineWidth = 2.5;
        ctx.fill(); ctx.stroke();
      }
    });
  }

  function drawFountains() {
    player.fountains.forEach(function (f) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,209,102,0.35)';
      ctx.strokeStyle = '#e0a800';
      ctx.lineWidth = 2;
      ctx.fill(); ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const ph = (f.t * 2 + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(f.x + Math.sin((f.t * 6 + i) * 2) * 8, f.y - 26 - ph * 22, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd166';
        ctx.fill();
      }
    });
  }

  function drawSpikes() {
    player.spikes.forEach(function (sp) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.3, Math.min(1, sp.life / 0.6));
      ctx.translate(sp.x, sp.y);
      ctx.beginPath();
      ctx.moveTo(-6, 4); ctx.lineTo(0, -6); ctx.lineTo(6, 4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(111,174,79,0.35)';
      ctx.strokeStyle = '#6fae4f';
      ctx.lineWidth = 1.6;
      ctx.fill(); ctx.stroke();
      ctx.restore();
    });
  }

  function drawBeams() {
    player.beams.forEach(function (bm) {
      const B = CONFIG.SKILLS.beam;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(bm.ang);
      ctx.globalAlpha = Math.max(0, 1 - bm.t / bm.dur);
      ctx.fillStyle = 'rgba(255,99,132,0.10)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, B.length, -B.halfAngle, B.halfAngle);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ff6b81';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(-B.halfAngle) * B.length, Math.sin(-B.halfAngle) * B.length);
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(B.halfAngle) * B.length, Math.sin(B.halfAngle) * B.length);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,209,102,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(B.length, 0);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawSugars() {
    player.sugars.forEach(function (s) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,143,171,0.45)';
      ctx.strokeStyle = '#e74c8b';
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e74c8b';
      ctx.beginPath(); ctx.arc(s.x - 2.5, s.y - 2, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s.x + 2.5, s.y - 2, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s.x, s.y + 2.5, 1.2, 0, Math.PI * 2); ctx.fill();
    });
  }

  function drawPlayer() {
    const p = player;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(74,144,226,0.25)';
    ctx.strokeStyle = '#4a90e2';
    ctx.lineWidth = 2.5;
    ctx.fill();
    if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // 眼睛朝向瞄准方向
    const ex = p.aimX * 3, ey = p.aimY * 3;
    ctx.beginPath(); ctx.arc(p.x - 8 + ex, p.y - 5 + ey, 3, 0, Math.PI * 2); ctx.fillStyle = '#1a1a1a'; ctx.fill();
    ctx.beginPath(); ctx.arc(p.x + 8 + ex, p.y - 5 + ey, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, p.y + 9, 5, 0, Math.PI); ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2; ctx.stroke();

    // 升级回满血光效
    if (p.healPulse > 0) {
      const r = 30 + (1 - p.healPulse) * 90;
      ctx.globalAlpha = p.healPulse * 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = '#6fae4f';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawLaser(l) {
    const L = CONFIG.SKILLS.laser;
    const alpha = Math.max(0, 1 - l.t / l.life);
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(l.ang);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(142,68,173,0.25)';
    ctx.fillRect(0, -L.width / 2, L.length, L.width);
    ctx.fillStyle = '#9b59b6';
    ctx.fillRect(0, -1.5, L.length, 3);
    ctx.restore();
  }

  function drawLightning(l) {
    const alpha = Math.max(0, 1 - l.t / l.life);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(l.pts[0].x, l.pts[0].y);
    for (let i = 1; i < l.pts.length; i++) ctx.lineTo(l.pts[i].x, l.pts[i].y);
    ctx.strokeStyle = '#9b59b6';
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(l.pts[l.pts.length - 1].x, l.pts[l.pts.length - 1].y, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(155,89,182,0.55)';
    ctx.fill();
    ctx.restore();
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    document.getElementById('hpFill').style.width = Math.max(0, player.hp / player.maxHp * 100) + '%';
    document.getElementById('hpLabel').textContent = 'HP ' + Math.max(0, Math.round(player.hp));
    const need = xpNeed();
    document.getElementById('xpFill').style.width = Math.min(100, xp / need * 100) + '%';
    document.getElementById('xpLabel').textContent = 'Lv.' + level;
    const m = Math.floor(elapsed / 60);
    const s = Math.floor(elapsed % 60);
    document.getElementById('timerEl').textContent = m + ':' + (s < 10 ? '0' : '') + s;
    document.getElementById('killEl').textContent = '击败 ' + kills;
    syncBossBars();
  }

  function syncBossBars() {
    const wrap = document.getElementById('bossBars');
    if (!wrap) return;
    if (miniBoss && miniBoss.hp > 0) ensureBossBar(wrap, 'mini', CONFIG.MINI_BOSS.name, '#e67e22', miniBoss);
    else removeBossBar('mini');
    if (finalBoss && finalBoss.hp > 0) ensureBossBar(wrap, 'final', CONFIG.FINAL_BOSS.name, '#8e44ad', finalBoss);
    else removeBossBar('final');
    wrap.style.display = (miniBoss || finalBoss) ? 'flex' : 'none';
  }

  function ensureBossBar(wrap, key, name, color, boss) {
    let el = document.getElementById('bossBar-' + key);
    if (!el) {
      el = document.createElement('div');
      el.className = 'boss-bar';
      el.id = 'bossBar-' + key;
      el.innerHTML = '<span class="boss-bar-name"></span><div class="boss-bar-track"><div class="boss-bar-fill"></div></div>';
      wrap.appendChild(el);
    }
    el.querySelector('.boss-bar-name').textContent = name;
    const fill = el.querySelector('.boss-bar-fill');
    fill.style.width = Math.max(0, boss.hp / boss.maxHp * 100) + '%';
    fill.style.background = color;
  }

  function removeBossBar(key) {
    const el = document.getElementById('bossBar-' + key);
    if (el) el.remove();
  }

  function updateBuildStrip() {
    const el = document.getElementById('buildStrip');
    if (!el || !player) return;
    el.innerHTML = '';
    Object.keys(player.owned).forEach(function (id) {
      const n = player.owned[id];
      if (!n) return;
      const u = upgradeMeta(id);
      if (!u) return;
      let cls = '';
      if (CONFIG.UPGRADES.skill[id]) cls = ' skill';
      else if (CONFIG.UPGRADES.archetype[id]) cls = ' arche';
      const badge = document.createElement('div');
      badge.className = 'build-badge' + cls;
      badge.innerHTML = '<span class="build-icon">' + u.icon + '</span><span class="build-n">' + n + '</span>';
      badge.title = u.name + ' Lv.' + n + '/' + u.maxLevel;
      el.appendChild(badge);
    });
  }

  /* ---------------- 主循环 ---------------- */
  function loop(now) {
    requestAnimationFrame(loop);
    if (!player) return;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    update(dt);
    draw();
  }

  /* ---------------- 胜负 ---------------- */
  function onLose() {
    if (ended) return;
    ended = true;
    running = false;
    setTimeout(function () {
      GC.showDialogue(DIALOGUES.lose, function () {
        GC.confirmDialog({
          title: '被史莱姆淹没了！',
          desc: '坚持到 8 分钟并击败史莱姆大魔王即可通关，再战一次？',
          confirmText: '再来一次',
          cancelText: '返回大厅',
          onConfirm: function () { location.reload(); },
          onCancel: function () { GC.goToPage('../../hall.html', false); }
        });
      });
    }, 500);
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    GC.initPage({ back: true });
    // 受击红边覆盖层
    const hf = document.createElement('div');
    hf.id = 'hurtFlash';
    hf.className = 'hurt-flash';
    document.body.appendChild(hf);
    resize();
    window.addEventListener('resize', resize);
    bindInput();
    GC.showDialogue(DIALOGUES.intro, function () {
      GC.toast('方向瞄准射击！坚持 8 分钟打败大魔王！', 'good');
      resetGame();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

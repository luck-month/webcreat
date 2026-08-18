/* ============================================================
   parkour.js - 果冻糖果大冒险（Q版果冻超级玛丽横版闯关）
   单关 4 小节连贯通关（纯游玩约 5 分钟）：
     第1段 糖果平原   0-1 分钟   教学平缓
     第2段 奶霜山谷   1-2.5 分钟 平台/深坑/乌龟/食人花
     第3段 果冻断层   2.5-4 分钟 飞弹/分支/密集礼盒
     第4段 冲刺终点   4-5 分钟   窄台/交叉飞弹/旗杆
   操作：←→/AD 移动，空格/↑/W 单次跳跃，K/X/泡泡键 吐泡泡
   机制：顶礼盒 / 踩踏敌人 / 龟壳踢飞连锁 / 泡泡攻击 /
           检查点小旗复活 / 3 条命 / 糖豆仅局内统计
   物理：逐轴积分 + 扫掠落地 + 斜坡 + 头撞方块 + 移动平台
   ============================================================ */
(function () {
  'use strict';

  const GC = window.GameCommon;
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0;
  let groundY = 0;
  let level = null;
    let running = false;
    let ended = false;
    let lastT = 0;
    let startAt = 0;
  let jumpQueued = false;
  let jumpHeld = false;
  let bubbleQueued = false;
    const keys = {};
  const stick = { x: 0, y: 0, mag: 0, active: false };

  const TILE = 40;
  const INK = '#1a1a1a';

  /* ================= CONFIG：所有可调数值统一收纳 ================= */
  const CONFIG = {
    TILE: TILE,
    MOVE: { cap: 260, accel: 720, decel: 1500, turn: 2200, airDrag: 40 },
    PLAYER: {
      gravity: 2200, maxFall: 1050,
      jump: -820, holdGravityMul: 0.8, tapCut: 0.55,
      coyote: 0.10, jumpBuffer: 0.14,
      rSmall: 15, rBig: 22,
      invuln: 1.4, stompBounce: -430, stompBounceHeld: -560,
      airAccelMul: 0.6, airCapMul: 0.85
    },
    HURT: { stun: 0.22, knockX: 160, knockY: -260 },
    ENEMY_FEEL: {
      roller: { speed: 55 },
      koopa: { speed: 42, shellSpeed: 430 },
      flower: { hidden: 2.0, out: 1.7 },
      missile: { speed: 250 },
      flyer: { speed: 60, r: 12, bob: 10 }
    },
    LIVES: { start: 3, max: 3 },
    STAR_TIME: 8,
    FIREBAR: { speed: 2.2, r: 26, segs: 5 },
    MISSILE: { interval: 2.1, r: 16, life: 7 },
    BUBBLE: { speed: 320, cd: 0.28, r: 8, bounces: 2, bounce: -220, buoy: 140, life: 2.6 },
    ITEM: { mushroomSpeed: 75, popVy: -320 },
    SECTIONS: [
      { x0: 0,     x1: 8480,  name: '1-1 平原', bgm: 'start' },
      { x0: 8480,  x1: 16480, name: '1-2 山丘', bgm: 'start' },
      { x0: 16480, x1: 24280, name: '1-3 天空', bgm: 'hard' },
      { x0: 24280, x1: 32280, name: '1-4 丘陵', bgm: 'end' }
      ]
    };

  const DIALOGUES = {
    intro: [
      { role: 'slime', text: '欢迎来到果冻糖果王国！' },
      { role: 'slime', text: '穿过 4 段甜蜜关卡，登上棒棒糖旗杆，就能拿到疾风跑鞋碎片！' },
      { role: 'slime', text: '←→ / A·D 移动 · 空格单次跳跃 · 顶礼盒 · 踩怪头顶无伤 · 小心别掉进深坑！' }
    ],
    win: [
      { role: 'slime', text: '登顶成功！果冻糖果王国感谢你～' },
      { role: 'slime', text: '疾风跑鞋碎片到手！太阳花还戴上了小皇冠！' }
    ]
  };

  /* ---------------- 工具 ---------------- */
  function $id(id) { return document.getElementById(id); }
  function circleRect(c, r, rect) {
    const nx = Math.max(rect.x, Math.min(c.x, rect.x + rect.w));
    const ny = Math.max(rect.y, Math.min(c.y, rect.y + rect.h));
    return Math.hypot(c.x - nx, c.y - ny) <= r;
  }
  function overlapX(e, plat, tol) {
    tol = tol || 0;
    return e.x + e.r > plat.x - tol && e.x - e.r < plat.x + plat.w + tol;
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }
  function isOnScreen(x) {
    return Math.abs(x - (level.camX + W / 2)) <= W / 2 + 80;
  }
  function sectionFor(x) {
    for (let i = CONFIG.SECTIONS.length - 1; i >= 0; i--) {
      if (x >= CONFIG.SECTIONS[i].x0) return i;
    }
    return 0;
  }

  /* ================= 关卡构建 ================= */

  function buildLevel() {
    const L = {
      w: 32280,
      plats: [], gifts: [], crates: [], coins: [], pipes: [],
      enemiesDef: [], launchers: [], flowers: [], checkpoints: [], flag: null,
      fireBars: [], spikes: [],
      enemies: [], missiles: [], bubbles: [], shells: [], items: [], particles: [],
      beans: 0, hp: CONFIG.LIVES.start,
      camX: 0, time: 0, shakeT: 0, hitStop: 0,
      lastSection: 0, respawnX: 100, flagState: null, winShown: false
    };
    const g = function (x0, x1) {
      L.plats.push({ x: x0, y: groundY, w: x1 - x0, h: 200, kind: 'ground', oneWay: false });
    };
    const block = function (x, top, kind, w, h, extra) {
      w = w || 1; h = h || 1;
      const gx = Math.round(x / TILE) * TILE;
      const b = Object.assign({
        x: gx, y: groundY - (top + h) * TILE, w: w * TILE, h: h * TILE,
        kind: kind, oneWay: false
      }, extra || {});
      L.plats.push(b);
      if (kind === 'gift') L.gifts.push(b);
      if (kind === 'crate') {
        b.gone = false;
        b.state = 0;
        b.t = 0;
        L.crates.push(b);
      }
      return b;
    };
    const movePlat = function (x, top, w, axis, range, speed, phase) {
      const gx = Math.round(x / TILE) * TILE;
      const y = groundY - (top + 1) * TILE;
      const p = {
        x: gx, y: y, w: w * TILE, h: 22, kind: 'move', oneWay: true,
        baseX: gx, baseY: y, move: { axis: axis, range: range, speed: speed, phase: phase || 0 },
        prevX: gx, prevY: y
      };
      L.plats.push(p);
      return p;
    };
    const coinRow = function (x, n, top) {
      const gx = Math.round(x / TILE) * TILE;
      for (let i = 0; i < n; i++) {
        L.coins.push({ x: gx + i * TILE + 20, y: groundY - top * TILE - 20, got: false, t: i * 0.7 });
      }
    };
    const roller = function (x, minX, maxX, yOff) {
      L.enemiesDef.push({ type: 'roller', x: x, minX: minX, maxX: maxX, dir: -1, yOff: yOff || 0 });
    };
    const koopa = function (x, minX, maxX, yOff) {
      L.enemiesDef.push({ type: 'koopa', x: x, minX: minX, maxX: maxX, dir: -1, yOff: yOff || 0 });
    };
    const flyer = function (x, minX, maxX, yOff) {
      L.enemiesDef.push({ type: 'flyer', x: x, minX: minX, maxX: maxX, dir: -1, yOff: yOff || 2 });
    };
    const pipe = function (x, h, opts) {
      opts = opts || {};
      const gx = Math.round(x / TILE) * TILE;
      const p = {
        x: gx, y: groundY - h * TILE, w: TILE * 2, h: h * TILE,
        kind: 'pipe', oneWay: false, flower: !!opts.flower
      };
      L.plats.push(p);
      L.pipes.push(p);
      if (p.flower) L.flowers.push({ x: gx + TILE, y: p.y, r: 16, state: 'hidden', t: 1.2, phase: 0, dead: false, deathT: 0 });
      return p;
    };
    const launcher = function (x, top, dir) {
      const gx = Math.round(x / TILE) * TILE;
      L.launchers.push({ x: gx + TILE / 2, y: groundY - top * TILE - 14, dir: dir || -1, cd: 1.2 });
    };
    const checkpoint = function (x, yTop) {
      L.checkpoints.push({ x: Math.round(x / TILE) * TILE, y: yTop != null ? yTop : groundY, active: false });
    };
    const fireBar = function (x, y, opts) {
      opts = opts || {};
      L.fireBars.push({ x: x, y: y, a: 0, segs: opts.segs || CONFIG.FIREBAR.segs, dir: opts.dir || 1 });
    };
    const spike = function (x, w, yTop) {
      const gx = Math.round(x / TILE) * TILE;
      L.spikes.push({ x: gx, y: (yTop != null ? yTop : groundY) - 14, w: w, h: 14 });
    };

    /* ================= 1-1 平原（0-8480，经典开局） ================= */
    g(0, 1520);
    block(440, 2, 'hard', 2);                          // 起点双砖 + 糖豆
    coinRow(440, 3, 3);
    block(600, 2, 'gift', 1, 1, { item: 'coin' });     // 礼盒组
    block(640, 2, 'hard');
    block(680, 2, 'hard');
    coinRow(600, 4, 4);
    block(1000, 2, 'hard', 2);
    coinRow(1000, 3, 3);
    block(880, 2, 'gift', 1, 1, { item: 'coin' });      // 抬高：大号可站底下顶箱
    block(920, 2, 'gift', 1, 1, { item: 'mushroom' });
    coinRow(1160, 5, 3);
    roller(840, 760, 920);
    roller(1120, 1040, 1200);
    roller(1380, 1320, 1480);
    g(1520, 3480);
    block(1720, 2, 'hard');                            // 三段小阶梯
    block(1760, 3, 'hard');
    block(1800, 2, 'hard');
    coinRow(1720, 3, 3);
    pipe(2080, 2);
    block(2240, 2, 'hard', 3);
    coinRow(2240, 4, 4);
    roller(2280, 2200, 2400);
    block(2560, 2, 'gift', 1, 1, { item: 'star' });     // 抬高：大号可站底下顶箱
    block(2600, 2, 'hard');
    block(2640, 2, 'hard');
    block(2680, 2, 'gift', 1, 1, { item: 'coin' });
    coinRow(2560, 4, 3);
    roller(2560, 2480, 2640);
    roller(2640, 2560, 2720);
    pipe(2800, 2);
    koopa(2840, 2740, 2960);
    pipe(3080, 3, { flower: true });
    roller(3000, 2920, 3120);
    roller(3200, 3120, 3280);
    block(3360, 2, 'hard', 2);
    coinRow(3360, 3, 3);
    roller(3400, 3300, 3460);
    g(3680, 6360);                               // 坑1：3480-3680
    pipe(3960, 3);
    block(3760, 2, 'gift', 1, 1, { item: 'mushroom' });
    block(3800, 2, 'hard');
    roller(3520, 3400, 3620);
    roller(3920, 3840, 4040);
    roller(4080, 4000, 4200);
    // —— 中段大空档填充（4200-6360）——
    block(4400, 2, 'hard', 2);
    block(4440, 3, 'hard');
    block(4480, 2, 'hard', 2);
    coinRow(4400, 5, 4);
    roller(4600, 4520, 4720);
    roller(4880, 4800, 5000);
    block(5000, 2, 'gift', 1, 1, { item: 'star' });
    block(5040, 2, 'hard');
    block(5080, 2, 'hard');
    coinRow(5000, 4, 4);
    block(5240, 3, 'hard', 3);
    coinRow(5240, 4, 5);
    roller(5320, 5240, 5440);
    roller(5600, 5520, 5720);
    block(5600, 2, 'hard', 4);
    coinRow(5600, 5, 4);
    roller(5880, 5800, 6000);
    block(6000, 2, 'gift', 1, 1, { item: 'life' });
    block(6040, 2, 'hard');
    block(6080, 2, 'hard');
    roller(6160, 6080, 6280);
    pipe(6320, 2);
    g(6480, 8480);                               // 坑2：6360-6480
    block(6680, 2, 'hard', 2);
    coinRow(6680, 3, 3);
    roller(6600, 6520, 6720);
    roller(6840, 6760, 6960);
    coinRow(7040, 4, 3);
    roller(7240, 7160, 7360);
    block(7680, 0, 'hard');                      // 终点阶梯 1-2-3-4-4-3-2-1
    block(7720, 1, 'hard');
    block(7760, 2, 'hard');
    block(7800, 3, 'hard');
    block(7840, 3, 'hard');
    block(7880, 2, 'hard');
    block(7920, 1, 'hard');
    block(7960, 0, 'hard');
    checkpoint(8360);                            // 1-1 终点存档旗

    /* ================= 1-2 山丘（8480-16480，管道迷宫平铺化） ================= */
    g(8480, 16480);
    block(8700, 2, 'hard', 2);
    coinRow(8700, 3, 3);
    roller(8800, 8720, 8920);
    block(9000, 4, 'hard', 6, 1);                // 砖块天花板装饰
    pipe(9000, 1);
    block(9400, 2, 'hard', 2);
    coinRow(9400, 4, 4);
    roller(9300, 9200, 9400);
    koopa(9400, 9300, 9500);
    pipe(9600, 2);
    block(9800, 3, 'hard', 2);
    coinRow(9800, 3, 5);
    roller(9900, 9800, 10000);
    pipe(10400, 3);
    block(10200, 2, 'hard', 2);
    coinRow(10200, 3, 4);
    roller(10700, 10600, 10800);
    block(10800, 2, 'hard', 2);
    coinRow(10800, 3, 4);
    roller(10900, 10800, 11000);
    pipe(11400, 4);
    block(11000, 2, 'hard', 3);
    coinRow(11000, 4, 4);
    koopa(11600, 11500, 11700);
    block(11800, 3, 'hard', 2);
    coinRow(11800, 3, 5);
    roller(11800, 11700, 11900);
    block(12000, 2, 'hard', 2);
    coinRow(12000, 3, 4);
    roller(12100, 12000, 12200);
    block(12400, 2, 'hard', 2);
    coinRow(12400, 3, 4);
    koopa(12600, 12500, 12700);
    block(13200, 0, 'hard');                     // 经典阶梯砖柱
    block(13240, 1, 'hard');
    block(13280, 2, 'hard');
    block(13320, 3, 'hard');
    coinRow(13200, 4, 5);
    roller(13400, 13300, 13500);
    block(13600, 2, 'hard', 2);
    coinRow(13600, 3, 3);
    roller(13700, 13600, 13800);
    block(14000, 2, 'hard', 4);                          // 抬高：大号净高适配
    coinRow(14000, 5, 3);
    roller(14200, 14100, 14300);
    block(14600, 2, 'hard', 3);                          // 尾段大空档填充
    coinRow(14600, 5, 4);
    roller(14700, 14600, 14800);
    block(15000, 2, 'hard', 2);
    coinRow(15000, 4, 3);
    roller(15200, 15100, 15300);
    koopa(15400, 15300, 15500);
    block(15600, 2, 'gift', 1, 1, { item: 'mushroom' });
    coinRow(15600, 3, 3);
    block(15800, 0, 'hard');                     // 终点阶梯 + 存档旗
    block(15840, 1, 'hard');
    block(15880, 2, 'hard');
    block(15920, 3, 'hard');
    block(15960, 3, 'hard');
    block(16000, 2, 'hard');
    block(16040, 1, 'hard');
    block(16080, 0, 'hard');
    checkpoint(16400);

    /* ================= 1-3 天空（16480-24280，全关无地面） ================= */
    block(16600, 2, 'hard', 3);                     // 浮台统一加宽至 3 格
    block(16880, 3, 'hard', 3);
    block(17160, 2, 'hard', 3);
    block(17440, 3, 'hard', 3);
    block(17720, 2, 'hard', 3);
    block(18000, 3, 'hard', 3);
    block(18280, 2, 'hard', 3);
    block(18560, 4, 'hard', 3);
    block(18840, 2, 'hard', 3);
    block(19120, 4, 'hard', 3);
    block(19400, 3, 'hard', 3);
    block(19680, 2, 'hard', 3);
    block(19960, 3, 'hard', 3);
    block(20240, 2, 'hard', 3);
    block(20520, 2, 'hard', 3);
    block(20800, 4, 'hard', 3);
    block(21080, 2, 'hard', 3);
    block(21360, 2, 'hard', 3);
    block(21640, 3, 'hard', 3);
    block(21920, 2, 'hard', 3);
    block(22200, 2, 'hard', 3);
    block(22480, 3, 'hard', 3);
    block(22760, 2, 'hard', 3);
    block(23040, 4, 'hard', 3);
    block(23320, 3, 'hard', 3);
    coinRow(16880, 4, 5);
    coinRow(17440, 3, 5);
    coinRow(18560, 4, 6);
    coinRow(19120, 3, 6);
    coinRow(20800, 4, 6);
    coinRow(21640, 3, 5);
    coinRow(23040, 4, 6);
    flyer(17000, 16800, 17200, 3);               // 飞天怪 4 只（低速巡航）
    flyer(18200, 18000, 18400, 3);
    flyer(19800, 19600, 20000, 3);
    flyer(21400, 21200, 21600, 3);
    koopa(16880, 16760, 17000, 4);               // 乌龟 2 只（站平台顶，yOff=4）
    koopa(19960, 19840, 20080, 4);
    fireBar(17900, groundY - 160, { segs: 1, dir: 1 });   // 旋转火球 ×3
    fireBar(20700, groundY - 200, { segs: 1, dir: -1 });
    fireBar(22380, groundY - 160, { segs: 1, dir: 1 });
    pipe(22900, 2);                               // 终点区水管
    pipe(23100, 3);
    block(23520, 1, 'hard', 3);                  // 终点砖阶 1-4 逐级上升
    block(23640, 2, 'hard', 3);
    block(23760, 3, 'hard', 3);
    block(23880, 4, 'hard', 3);
    block(24000, 0, 'hard', 4);                  // 终点落地平台（顶面 gy-40，修浮空旗）
    checkpoint(24120, groundY - 40);

    /* ================= 1-4 丘陵（24280-32280，胜利旗） ================= */
    // 五坑统一收窄至 160px：25480-25640 / 26680-26840 / 27880-28040 / 29080-29240 / 30280-30440
    g(24280, 25480);
    g(25640, 26680);
    g(26840, 27880);
    g(28040, 29080);
    g(29240, 30280);
    g(30440, 32280);
    // 问号+砖块组
    block(24600, 2, 'gift', 1, 1, { item: 'coin' });
    block(24640, 2, 'hard');
    block(24680, 2, 'hard');
    block(26200, 2, 'gift', 1, 1, { item: 'star' });
    block(26240, 2, 'hard');
    block(26280, 2, 'hard');
    block(27400, 2, 'hard', 3);
    coinRow(27400, 3, 4);
    block(28200, 2, 'hard', 3);
    coinRow(28200, 3, 4);
    block(29800, 2, 'hard', 2);
    coinRow(29800, 4, 3);
    // 2 高墙柱
    block(25200, 0, 'hard');
    block(25200, 1, 'hard');
    // 坑前缘与坑内过渡小平台
    block(25400, 2, 'hard', 2);
    block(25560, 2, 'hard', 2);                   // 坑1 过渡
    block(26760, 2, 'hard', 2);                   // 坑2 过渡（原 26800 平移）
    block(29160, 2, 'hard', 2);                   // 坑4 过渡
    // 坑底地刺（仅坑底，不放悬崖边/落脚平台）
    spike(25520, 80, groundY + 60);
    spike(26760, 80, groundY + 60);
    spike(29160, 80, groundY + 60);
    // 火焰棒与旋转火球
    fireBar(25000, groundY - 160);
    fireBar(28500, groundY - 200);
    fireBar(26400, groundY - 180);
    fireBar(30600, groundY - 160);
    fireBar(27000, groundY - 160, { segs: 1, dir: 1 });
    fireBar(29400, groundY - 180, { segs: 1, dir: -1 });
    // 怪物
    roller(24600, 24500, 24700);
    roller(25000, 24900, 25100);
    roller(26000, 25900, 26100);
    koopa(25800, 25700, 25900);
    koopa(27000, 26900, 27100);
    roller(27200, 27100, 27300);
    roller(27600, 27500, 27700);
    roller(28400, 28300, 28500);
    koopa(28800, 28700, 28900);
    roller(29600, 29500, 29700);
    roller(30000, 29900, 30100);
    roller(30600, 30500, 30700);
    coinRow(27000, 4, 3);
    coinRow(29600, 4, 3);
    flyer(27600, 27400, 27800, 3);
    flyer(30000, 29800, 30200, 3);
    coinRow(30600, 5, 3);
    block(31600, 0, 'hard');
    block(31640, 1, 'hard');
    block(31680, 2, 'hard');
    block(31720, 3, 'hard');
    block(31760, 3, 'hard');
    block(31800, 2, 'hard');
    block(31840, 1, 'hard');
    block(31880, 0, 'hard');
    L.flag = { x: 32160, y: groundY - 7 * TILE, h: 7 * TILE };

    return L;
  }

  function spawnEnemies() {
    const list = level.enemiesDef.map(function (def) {
      const r = def.type === 'flyer' ? CONFIG.ENEMY_FEEL.flyer.r : 16;
      const y = groundY - (def.yOff || 0) * TILE - r;
      return {
        type: def.type, x: def.x, y: y, r: r,
        minX: def.minX, maxX: def.maxX, dir: def.dir,
        state: def.type === 'koopa' ? 'walk' : 'idle',
        vx: 0, vy: 0, onGround: false, dead: false, deathT: 0,
        squashT: 0, t: Math.random() * 6, shellT: 0, baseY: y
      };
    });
    list.forEach(fixEnemySpawn);
    return list;
  }

  /* 出生卡位修正：若怪物被实心方块包裹，自动把脚底吸附到所在方块顶面（飞怪除外） */
  function fixEnemySpawn(e) {
    if (e.type === 'flyer') return;
    const solids = level.plats.filter(function (p) { return !p.oneWay && !p.gone && p.kind !== 'move'; });
    for (let i = 0; i < solids.length; i++) {
      const p = solids[i];
      if (e.x + e.r > p.x && e.x - e.r < p.x + p.w &&
          e.y + e.r > p.y + 2 && e.y - e.r < p.y + p.h) {
        e.y = p.y - e.r;
        e.baseY = e.y;
        return;
      }
    }
  }

  function buildRun() {
    level = buildLevel();
    level.enemies = spawnEnemies();
    level.player = {
      x: 100, y: groundY - CONFIG.PLAYER.rSmall, r: CONFIG.PLAYER.rSmall,
      vx: 0, vy: 0, onGround: false, facing: 1,
      state: 'small', starT: 0, invuln: 1.0,
      coyoteT: 0, jumpBufT: 0, jumped: false,
      runT: 0, squashT: 0,
        hitStun: 0, jumpCut: false, bigFlashT: 0,
      dead: false, deathT: 0, bubbleCd: 0
    };
    level.camX = 0;
    level.lastSection = 0;
    level.respawnX = 100;
    level.flagState = null;
    level.winShown = false;
    startAt = performance.now();
    showBanner(CONFIG.SECTIONS[0].name);
    updateHud();
  }

  function resetRun() {
    ended = false;
    running = true;
    buildRun();
  }

  /* ================= 玩家输入辅助 ================= */
  function mxInput() {
    let mx = 0;
    if (keys['KeyA'] || keys['ArrowLeft'] || stick.x < -0.15) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight'] || stick.x > 0.15) mx += 1;
    if (stick.active) mx = stick.x;
    return mx;
  }

  /* 头顶满跳高度（约 150px）范围内是否存在实心方块底部 */
  function hasOverheadBlock(plats) {
    const p = level.player;
    const headY = p.y - p.r;
    for (let i = 0; i < plats.length; i++) {
      const plat = plats[i];
      if (plat.oneWay || plat.gone) continue;
      if (overlapX(p, plat, 0)) {
        const bottom = plat.y + plat.h;
        if (bottom > headY - 150 && bottom <= headY + 2) return true;
      }
    }
    return false;
  }

  /* ================= 玩家物理 ================= */
  function roomPlats() {
    return level.plats;
  }
  function roomW() {
    return level.w;
  }
  /* 斜坡顶部高度：按 x 在平台范围内插值（45°） */
  function updateMovingPlatforms(dt, plats) {
    plats.forEach(function (plat) {
      if (!plat.move) return;
      plat.prevX = plat.x;
      plat.prevY = plat.y;
      const t = level.time * plat.move.speed + (plat.move.phase || 0);
      const off = Math.sin(t) * plat.move.range;
      if (plat.move.axis === 'x') plat.x = plat.baseX + off;
      else plat.y = plat.baseY + off;
    });
  }

  function rideMovingPlatform(plats) {
    const p = level.player;
    if (!p.onGround) return;
    for (let i = 0; i < plats.length; i++) {
      const plat = plats[i];
      if (!plat.move) continue;
      if (Math.abs(p.y + p.r - plat.y) < 2.5 && overlapX(p, plat, 0)) {
        p.x += plat.x - plat.prevX;
        p.y += plat.y - plat.prevY;
        p.x = Math.max(p.r, Math.min(roomW() - p.r, p.x));
        break;
      }
    }
  }

  function bumpBlock(plat) {
    if (plat.kind === 'gift' && !plat.used) {
      plat.used = true;
      plat.bumpT = 0.4;
      spawnItem(plat, plat.item);
      updateHud();
    }
  }

  function updatePlayer(dt) {
    const p = level.player;
    const plats = roomPlats();
    const rw = roomW();
    if (p.dead) {
      p.deathT += dt;
      return;
    }

    // 受击硬直：锁定输入，仅保留击退与重力
    if (p.hitStun > 0) {
      p.hitStun = Math.max(0, p.hitStun - dt);
      p.vx *= Math.max(0, 1 - 5 * dt);
      p.vy += CONFIG.PLAYER.gravity * dt;
      p.vy = Math.min(p.vy, CONFIG.PLAYER.maxFall);
      p.y += p.vy * dt;
      p.x += p.vx * dt;
      p.x = Math.max(p.r, Math.min(rw - p.r, p.x));
      p.invuln = Math.max(0, p.invuln - dt);
        p.starT = Math.max(0, p.starT - dt);
        return;
      }

      const rawMx = mxInput();
      if (rawMx && !p.dead) p.facing = rawMx > 0 ? 1 : -1;

      // 输入缓冲与单次跳跃（空中再按无效，需落地后起跳）
    if (jumpQueued) { p.jumpBufT = CONFIG.PLAYER.jumpBuffer; jumpQueued = false; }
    if (p.onGround) {
      p.coyoteT = CONFIG.PLAYER.coyote;
    } else {
      p.coyoteT = Math.max(0, p.coyoteT - dt);
    }
      if (p.jumpBufT > 0) {
        p.jumpBufT -= dt;
        if (p.onGround || p.coyoteT > 0) {
          p.vy = CONFIG.PLAYER.jump;
          p.onGround = false; p.coyoteT = 0; p.jumpBufT = 0;
          p.jumped = true; p.jumpCut = false;
          p.squashT = 0.16;
          // 起跳 X 轴吸附：仅当头顶满跳范围内无实心方块底部时才吸附，
          // 方块下方起跳不产生任何横向爆发（与平地物理公式一致但无附加冲量）
          if (rawMx !== 0 && !hasOverheadBlock(plats)) p.vx = rawMx * CONFIG.MOVE.cap;
          GC.synth('jump');
        }
      }

    // 可变跳高：短按松键 → 上升速度立即衰减；长按上升期重力减半
    if (!jumpHeld && p.vy < 0 && !p.jumpCut) {
      p.vy *= CONFIG.PLAYER.tapCut;
      p.jumpCut = true;
    }
    const gravMul = (jumpHeld && p.vy < 0) ? CONFIG.PLAYER.holdGravityMul : 1;

    const baseR = (p.state === 'big' || p.state === 'bubble') ? CONFIG.PLAYER.rBig : CONFIG.PLAYER.rSmall;
    p.r = baseR;

      // 水平速度：地面平滑加减速（马里奥曲线）；空中保留惯性 + 微量左右微调
      const air = !p.onGround;
      if (air) {
        if (rawMx !== 0) {
          const airTarget = rawMx * CONFIG.MOVE.cap;
          const airRate = CONFIG.MOVE.accel * CONFIG.PLAYER.airAccelMul;
          if (p.vx < airTarget) p.vx = Math.min(airTarget, p.vx + airRate * dt);
          else if (p.vx > airTarget) p.vx = Math.max(airTarget, p.vx - airRate * dt);
        }
        // 空中轻微空气阻力：无输入时速度缓慢衰减，落点更可控
        if (p.vx !== 0) {
          const drag = Math.sign(p.vx) * CONFIG.MOVE.airDrag * dt;
          if (Math.abs(p.vx) <= Math.abs(drag)) p.vx = 0;
          else p.vx -= drag;
        }
        p.vx = Math.max(-CONFIG.MOVE.cap, Math.min(CONFIG.MOVE.cap, p.vx));
      } else {
        const target = rawMx * CONFIG.MOVE.cap;
        let rate;
        if (rawMx !== 0 && p.vx !== 0 && Math.sign(rawMx) !== Math.sign(p.vx)) rate = CONFIG.MOVE.turn;
        else rate = rawMx !== 0 ? CONFIG.MOVE.accel : CONFIG.MOVE.decel;
        if (p.vx < target) p.vx = Math.min(target, p.vx + rate * dt);
        else if (p.vx > target) p.vx = Math.max(target, p.vx - rate * dt);
        if (Math.abs(p.vx - target) < 2) p.vx = target;
        p.vx = Math.max(-CONFIG.MOVE.cap, Math.min(CONFIG.MOVE.cap, p.vx));
      }

    // 垂直（长按跳高重力）
    if (!p.onGround) {
      p.vy += CONFIG.PLAYER.gravity * gravMul * dt;
      p.vy = Math.min(p.vy, CONFIG.PLAYER.maxFall);
    }

    // 水平移动 + 墙体夹紧
    p.x += p.vx * dt;
    plats.forEach(function (plat) {
      if (plat.oneWay || plat.gone) return;
      // 脚底贴住/高于平台顶时视为站立在平台上，不做侧面推挤
      if (p.y + p.r <= plat.y + 2) return;
      if (circleRect(p, p.r, plat)) {
        if (p.vx > 0) p.x = plat.x - p.r;
        else if (p.vx < 0) p.x = plat.x + plat.w + p.r;
        p.vx = 0;
      }
    });
    p.x = Math.max(p.r, Math.min(rw - p.r, p.x));

    // 移动平台先更新
    updateMovingPlatforms(dt, plats);

    // 垂直积分 + 扫掠落地 + 头撞方块（无边缘吸附、无反弹冲量）
    const prevBottom = p.y + p.r;
    const prevTop = p.y - p.r;
    p.y += p.vy * dt;
    p.onGround = false;
    for (let i = 0; i < plats.length; i++) {
      const plat = plats[i];
      if (plat.gone) continue;
      if (p.vy >= 0 && overlapX(p, plat, 0)) {
        const nb = p.y + p.r;
        if (prevBottom <= plat.y + 6 && nb >= plat.y) {
          p.y = plat.y - p.r;
          p.vy = 0;
          p.onGround = true;
        }
      }
      if (p.vy < 0 && !plat.oneWay && overlapX(p, plat, 0)) {
        const blockBottom = plat.y + plat.h;
        // 最小穿透回推：顶边夹到方块底边，vy=0，无反弹冲量、无整体位移
        if (prevTop >= blockBottom - 8 && p.y - p.r <= blockBottom + 4) {
          p.y = blockBottom + p.r;
          p.vy = 0;
          p.hitStun = 0;             // 清除击退残留，起跳手感与地面一致
          // 注意：不修改 vx —— 方块底部起跳无任何横向爆发冲量
          bumpBlock(plat);
          if (plat.kind === 'gift' || plat.kind === 'hard' || plat.kind === 'pipe' || plat.kind === 'crate') GC.synth('block');
        }
      }
      }
      rideMovingPlatform(plats);

      // 落地挤压
    if (p.onGround && p.vy === 0) p.squashT = Math.max(0, p.squashT - dt);

    // 计时器
    p.invuln = Math.max(0, p.invuln - dt);
    p.starT = Math.max(0, p.starT - dt);
    p.bubbleCd = Math.max(0, p.bubbleCd - dt);
    p.bigFlashT = Math.max(0, p.bigFlashT - dt);
    p.runT += Math.abs(p.vx) * dt;

    // 泡泡（泡泡果冻形态）
      if (bubbleQueued && (p.state === 'bubble' || p.starT > 0)) {
      bubbleQueued = false;
      if (p.bubbleCd <= 0) {
        p.bubbleCd = CONFIG.BUBBLE.cd;
        level.bubbles.push({
          x: p.x + p.facing * (p.r + 8), y: p.y - 2,
          vx: p.facing * CONFIG.BUBBLE.speed, vy: -50,
          r: CONFIG.BUBBLE.r, life: CONFIG.BUBBLE.life, bounces: CONFIG.BUBBLE.bounces
        });
          GC.playClick();
      }
    } else if (bubbleQueued) {
      bubbleQueued = false;
    }

    // 旗杆
    if (level.flag && !level.flagState && p.x + p.r > level.flag.x) {
      triggerFlag();
    }
      // 掉坑
      if (p.y > groundY + 320) {
        level.hp = 0;
        die('掉进深坑了…');
      }
  }

  /* ================= 方块 / 道具 ================= */
  function spawnItem(plat, item) {
    const cx = plat.x + plat.w / 2;
    if (item === 'coin') {
      addBeans(3);
      burst(cx, plat.y - TILE * 0.5, '#ffd76a', 12);
      return;
    }
    level.items.push({
      type: item, x: cx, y: plat.y - TILE * 0.5, r: 13,   // 锚点位于礼盒顶面上方半格
      vy: CONFIG.ITEM.popVy, vx: 0, state: 'pop', t: 0, onGround: false
    });
  }

  function applyItem(type) {
    const p = level.player;
    if (type === 'mushroom') {
      if (p.state === 'small') {
        p.state = 'big';
        p.r = CONFIG.PLAYER.rBig;
        p.bigFlashT = 0.5;
        burst(p.x, p.y, '#bfe6f5', 16);
        GC.toast('大号胖果冻！抗一次伤害', 'good');
      } else {
        gainLife();
        GC.toast('已是大号，转化为小花果冻 +1 命！', 'good');
      }
      GC.synth('big');
    } else if (type === 'flower') {
      p.state = 'bubble';
      GC.toast('泡泡果冻！按 K 吐泡泡', 'good');
      GC.synth('fire');
    } else if (type === 'star') {
      p.starT = CONFIG.STAR_TIME;
      GC.toast('闪光果冻！短暂无敌', 'good');
      GC.synth('invincible');
    } else if (type === 'life') {
      gainLife();
      GC.toast('小花果冻 +1 命！', 'good');
      GC.synth('big');
    }
    burst(p.x, p.y, '#bfe6f5', 12);
    updateHud();
  }

  function gainLife() {
    level.hp = Math.min(CONFIG.LIVES.max, level.hp + 1);
    updateHud();
  }

  function addBeans(n) {
    level.beans += n;
    updateHud();
  }

  function updateItems(dt) {
    const p = level.player;
    for (let i = level.items.length - 1; i >= 0; i--) {
      const it = level.items[i];
      it.t += dt;
      if (it.state === 'pop') {
        it.vy += CONFIG.PLAYER.gravity * dt;
        it.y += it.vy * dt;
        let landed = false;
        const prevBottom = it.y + it.r - it.vy * dt;
        roomPlats().forEach(function (plat) {
          if (landed || plat.gone) return;
          if (it.vy >= 0 && overlapX(it, plat, 0) && prevBottom <= plat.y + 4 && it.y + it.r >= plat.y) {
            it.y = plat.y - it.r;
            it.vy = 0;
            landed = true;
          }
        });
        if (landed) {
          it.state = 'walk';
          it.vx = (level.player.x >= it.x ? 1 : -1) * CONFIG.ITEM.mushroomSpeed;
        }
      } else if (it.state === 'walk') {
        it.x += it.vx * dt;
        it.vy += CONFIG.PLAYER.gravity * dt;
        const prevBottom = it.y + it.r;
        it.y += it.vy * dt;
        it.onGround = false;
        roomPlats().forEach(function (plat) {
          if (plat.gone) return;
          if (it.vy >= 0 && overlapX(it, plat, 0) && prevBottom <= plat.y + 4 && it.y + it.r >= plat.y) {
            it.y = plat.y - it.r;
            it.vy = 0;
            it.onGround = true;
          }
        });
        if (it.onGround && it.vy === 0) {
          const ahead = it.x + it.vx * 0.2 + it.r;
          const behind = it.x + it.vx * 0.2 - it.r;
          const onPlat = roomPlats().some(function (plat) {
            if (plat.gone) return false;
            return it.onGround && ahead > plat.x && ahead < plat.x + plat.w && Math.abs(it.y + it.r - plat.y) < 8;
          });
          if (!onPlat) it.vx *= -1;
        }
      } else if (it.state === 'idle') {
        it.y += Math.sin(it.t * 3) * 0.4;
      }
      if (it.state !== 'pop' && Math.hypot(p.x - it.x, p.y - it.y) < p.r + it.r) {
        applyItem(it.type);
        level.items.splice(i, 1);
      }
    }
  }

  function updateCoins(dt) {
    const p = level.player;
    const coins = level.coins;
    coins.forEach(function (c) {
      if (c.got) return;
      c.t += dt;
      if (Math.hypot(p.x - c.x, p.y - c.y) < p.r + 14) {
        c.got = true;
        addBeans(1);
        burst(c.x, c.y, '#ffd76a', 8);
        GC.playClick();
      }
    });
  }

  function updateCrates(dt) {
    const p = level.player;
    level.crates.forEach(function (c) {
      if (c.gone) return;
      const standing = p.onGround && !p.dead &&
        p.y + p.r >= c.y - 2 && p.y + p.r <= c.y + 10 &&
        p.x + p.r > c.x + 4 && p.x - p.r < c.x + c.w - 4;
      if (standing) {
        c.state = 1;
        c.t += dt;
        if (c.t >= 0.32) {
          c.gone = true;
          c.state = 2;
          burst(c.x + c.w / 2, c.y, '#f3c9a4', 12);
        }
      } else if (c.state === 1) {
        c.t = 0;
        c.state = 0;
      }
    });
  }

  /* ================= 敌人 ================= */
  function edgeAhead(e, plats, dir) {
    const feetX = e.x + dir * (e.r + 8);
    const feetY = e.y + e.r + 10;
    return plats.some(function (plat) {
      if (plat.gone || plat.oneWay) return false;
      return feetX > plat.x && feetX < plat.x + plat.w &&
             feetY > plat.y - 2 && feetY < plat.y + 60;
    });
  }

  function updateEnemies(dt) {
    const plats = roomPlats();
    const p = level.player;
      level.enemies.forEach(function (e) {
        if (e.dead) { e.deathT += dt; return; }
        e.t += dt;
        e.squashT = Math.max(0, e.squashT - dt);
        if (e.type === 'flower') return; // 花苞由 updateFlowers 处理
        if (e.type === 'flyer') { updateFlyer(e, dt); return; }
        if (e.type === 'koopa' && e.state === 'shell') return;
        if (e.type === 'koopa' && e.state === 'slide') {
          e.x += e.dir * CONFIG.ENEMY_FEEL.koopa.shellSpeed * dt;
          if (e.x <= e.r || e.x >= roomW() - e.r) {
            e.x = Math.max(e.r, Math.min(roomW() - e.r, e.x));
            e.dir *= -1;
            GC.playClick();
        }
        return;
      }
        // 步行类：滚动小果冻怪 / 行走乌龟（独立速度）
        e.vx = e.dir * (e.type === 'roller' ? CONFIG.ENEMY_FEEL.roller.speed : CONFIG.ENEMY_FEEL.koopa.speed);
        e.x += e.vx * dt;
        if (e.x <= e.minX + e.r || !edgeAhead(e, plats, e.dir)) e.dir *= -1;
        if (e.x >= e.maxX - e.r) e.dir = -1;
      });

      // 飞天果冻怪：低速匀速巡航 + 正弦轻浮（对标马里奥飞鱼）
      function updateFlyer(e, dt) {
        const st = CONFIG.ENEMY_FEEL.flyer;
        e.x += e.dir * st.speed * dt;
        e.y = e.baseY + Math.sin(e.t * 1.5) * st.bob;
        if (e.x <= e.minX + e.r || e.x >= e.maxX - e.r) e.dir *= -1;
        e.x = Math.max(e.minX + e.r, Math.min(e.maxX - e.r, e.x));
      }

    // 龟壳踢飞连锁
    level.enemies.forEach(function (e) {
      if (e.dead || e.type !== 'koopa' || e.state !== 'slide') return;
      level.enemies.forEach(function (t) {
        if (t === e || t.dead || t.type === 'flower') return;
        if (Math.hypot(e.x - t.x, e.y - t.y) < e.r + t.r) {
          killEnemy(t, false);
          burst(t.x, t.y, '#c9a0dc', 10);
        }
      });
      if (!p.dead && p.invuln <= 0 && p.starT <= 0 &&
          Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r) {
        hurtPlayer(e.x, e.y);
      }
    });
    level.enemies = level.enemies.filter(function (e) { return !(e.dead && e.deathT > 0.4); });
  }

  function updateFlowers(dt) {
    const p = level.player;
    level.flowers.forEach(function (f) {
      if (f.dead) { f.deathT += dt; return; }
      f.t -= dt;
      if (f.state === 'hidden' && f.t <= 0) { f.state = 'rise'; f.t = 0.35; }
      else if (f.state === 'rise') {
        if (f.t <= 0) { f.state = 'out'; f.t = 1.7; }
      } else if (f.state === 'out') {
        if (f.t <= 0) { f.state = 'sink'; f.t = 0.35; }
        if (!p.dead && p.invuln <= 0 && p.starT <= 0 &&
            Math.hypot(p.x - f.x, p.y - (f.y - 10)) < p.r + f.r + 4) {
          hurtPlayer(f.x, f.y);
        }
      } else if (f.state === 'sink') {
        if (f.t <= 0) { f.state = 'hidden'; f.t = 2.0; }
      }
    });
  }

  function updateLaunchers(dt) {
    level.launchers.forEach(function (l) {
      l.cd -= dt;
      if (l.cd <= 0) {
        l.cd = CONFIG.MISSILE.interval + Math.random() * 0.6;
        level.missiles.push({
          x: l.x, y: l.y, vx: l.dir * CONFIG.ENEMY_FEEL.missile.speed, vy: 0,
          r: CONFIG.MISSILE.r, life: CONFIG.MISSILE.life, dir: l.dir, t: 0
        });
      }
    });
  }

  function updateMissiles(dt) {
    const p = level.player;
    for (let i = level.missiles.length - 1; i >= 0; i--) {
      const m = level.missiles[i];
      m.t += dt;
      m.life -= dt;
      m.x += m.vx * dt;
      if (m.life <= 0 || m.x < -40 || m.x > level.w + 40) {
        level.missiles.splice(i, 1);
        continue;
      }
        if (!p.dead && Math.hypot(p.x - m.x, p.y - m.y) < p.r + m.r) {
          const stomped = p.vy > 40 && p.y < m.y;
          if (stomped) {
            killEnemy(m, true);
            p.vy = CONFIG.PLAYER.stompBounce;
            p.vx = 0;   // 踩踏飞弹同样清零 X 轴
            level.missiles.splice(i, 1);
        } else if (p.invuln <= 0 && p.starT <= 0) {
          hurtPlayer(m.x, m.y);
          level.missiles.splice(i, 1);
        }
      }
    }
  }

  function updateBubbles(dt) {
    const plats = roomPlats();
    for (let i = level.bubbles.length - 1; i >= 0; i--) {
      const bub = level.bubbles[i];
      bub.life -= dt;
      bub.vy += (CONFIG.PLAYER.gravity - CONFIG.BUBBLE.buoy) * dt; // 缓慢上浮
      bub.x += bub.vx * dt;
      bub.y += bub.vy * dt;
      let hit = false;
      if (bub.life <= 0 || bub.x < -20 || bub.x > level.w + 20 || bub.y > groundY + 100) {
        level.bubbles.splice(i, 1);
        continue;
      }
      plats.forEach(function (plat) {
        if (hit || plat.gone) return;
        if (circleRect(bub, bub.r, plat)) {
          hit = true;
          if (bub.bounces > 0 && bub.vy > 0 && plat.y - bub.y < 18) {
            bub.vy = CONFIG.BUBBLE.bounce;
            bub.bounces--;
            bub.y = plat.y - bub.r;
          } else {
            burst(bub.x, bub.y, '#4a90e2', 8);
            level.bubbles.splice(i, 1);
          }
        }
      });
      if (hit && level.bubbles[i] === undefined) continue;
      level.enemies.forEach(function (e) {
        if (e.dead || e.type === 'flower' && e.state === 'hidden') return;
        if (Math.hypot(bub.x - e.x, bub.y - (e.y - (e.type === 'flower' ? 10 : 0))) < bub.r + e.r + 3) {
          killEnemy(e, true);
          burst(bub.x, bub.y, '#4a90e2', 10);
          level.bubbles.splice(i, 1);
        }
      });
      for (let j = level.missiles.length - 1; j >= 0; j--) {
        const mm = level.missiles[j];
        if (Math.hypot(bub.x - mm.x, bub.y - mm.y) < bub.r + mm.r) {
          burst(mm.x, mm.y, '#4a90e2', 10);
          level.missiles.splice(j, 1);
          level.bubbles.splice(i, 1);
          break;
        }
      }
      for (let j = level.flowers.length - 1; j >= 0; j--) {
        const fl = level.flowers[j];
        if (fl.dead || fl.state !== 'out') continue;
        if (Math.hypot(bub.x - fl.x, bub.y - (fl.y - 10)) < bub.r + fl.r + 3) {
          fl.dead = true;
          fl.deathT = 0;
          burst(bub.x, bub.y, '#4a90e2', 12);
          level.bubbles.splice(i, 1);
          break;
        }
      }
    }
  }

  /* ---------------- 旋转火焰棒（1-4 城堡机关） ---------------- */
  function updateFireBars(dt) {
    const p = level.player;
    if (p.dead || p.invuln > 0 || p.starT > 0) return;
    level.fireBars.forEach(function (fb) {
      fb.a += CONFIG.FIREBAR.speed * dt * fb.dir;
      const st = CONFIG.FIREBAR;
      for (let i = 0; i < fb.segs; i++) {
        const a = fb.a + i / fb.segs * Math.PI * 2;
        const sx = fb.x + Math.cos(a) * st.r;
        const sy = fb.y + Math.sin(a) * st.r;
        if (Math.hypot(p.x - sx, p.y - sy) < p.r + 10) {
          hurtPlayer(sx, sy);
          break;
        }
      }
    });
  }

  function drawFireBars() {
    const st = CONFIG.FIREBAR;
    level.fireBars.forEach(function (fb) {
      ctx.save();
      ctx.translate(fb.x, fb.y);
      ctx.rotate(fb.a);
      for (let i = 0; i < fb.segs; i++) {
        const a = i / fb.segs * Math.PI * 2;
        const sx = Math.cos(a) * st.r;
        const sy = Math.sin(a) * st.r;
        ctx.beginPath();
        ctx.arc(sx, sy, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#ff8fb0';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(sx - 3, sy - 3, 2.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });
  }

  /* ---------------- 地面尖刺地刺 ---------------- */
  function updateSpikes() {
    const p = level.player;
    if (p.dead || p.invuln > 0 || p.starT > 0) return;
    level.spikes.forEach(function (sp) {
      if (circleRect(p, p.r, sp)) hurtPlayer(sp.x + sp.w / 2, sp.y);
    });
  }

  function drawSpikes() {
    const step = 14;
    level.spikes.forEach(function (sp) {
      const n = Math.ceil(sp.w / step);
      for (let i = 0; i < n; i++) {
        const x0 = sp.x + i * step;
        ctx.beginPath();
        ctx.moveTo(x0, sp.y + sp.h);
        ctx.lineTo(x0 + step / 2, sp.y);
        ctx.lineTo(x0 + step, sp.y + sp.h);
        ctx.closePath();
        ctx.fillStyle = '#ffd76a';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();
      }
    });
  }

  function killEnemy(e, squash) {
    if (e.dead) return;
    e.dead = true;
    e.deathT = 0;
    e.squashT = squash ? 0 : 0.25;
    burst(e.x, e.y, '#ffb37e', 10);
    if (e.type === 'koopa') GC.synth('stomp');
    else if (e.type === 'flower') GC.synth('stomp');
    else GC.synth('stomp');
  }

  function stompEnemy(e) {
    const p = level.player;
    if (e.type === 'flower') {
      hurtPlayer(e.x, e.y);
      return;
    }
      if (e.type === 'koopa') {
        if (e.state === 'walk') {
          e.state = 'shell';
          e.squashT = 0.2;
          GC.synth('stomp');
        } else if (e.state === 'shell') {
          e.state = 'slide';
          e.dir = p.facing;
          GC.synth('shell');
          burst(e.x, e.y, '#c9a0dc', 6);
        } else if (e.state === 'slide') {
          e.state = 'shell';
          GC.synth('stomp');
        }
        return;
      }
      killEnemy(e, true);
    }

  function updateContacts() {
    const p = level.player;
    if (p.dead) return;
    level.enemies.forEach(function (e) {
      if (e.dead) return;
      if (e.type === 'flower') {
        if (e.state === 'out' && Math.hypot(p.x - e.x, p.y - (e.y - 10)) < p.r + e.r + 4 &&
            p.invuln <= 0 && p.starT <= 0) {
          hurtPlayer(e.x, e.y);
        }
        return;
      }
      const prevBottom = p.y + p.r - p.vy * dtSince(p);
      // 三层碰撞分区：顶部全域（上半部分）安全踩踏 / 两侧+底部伤害
      const feetOverlap = Math.abs(p.x - e.x) < e.r + p.r * 0.8;
        if (p.vy > 40 && feetOverlap && prevBottom <= e.y && p.y + p.r >= e.y - e.r) {
          stompEnemy(e);
          p.vy = jumpHeld ? CONFIG.PLAYER.stompBounceHeld : CONFIG.PLAYER.stompBounce;
          p.vx = 0;   // 踩踏弹跳只保留竖直 Y 轴冲量，清零 X 轴附加速度
          return;
        }
      if (Math.hypot(p.x - e.x, p.y - e.y) >= p.r + e.r) return;
      if (p.starT > 0) {
        killEnemy(e, true);
      } else if (p.invuln <= 0) {
        // 侧面/底部触碰怪物本体才扣血
        hurtPlayer(e.x, e.y);
      }
    });
  }

  let lastStepDt = 0.016;
  function dtSince() { return lastStepDt; }

  /* ================= 受伤 / 生命 / 检查点 ================= */
  function hurtPlayer(sx, sy) {
    const p = level.player;
    if (p.dead || p.invuln > 0 || p.starT > 0) return;
    GC.synth('hurt');
    level.hp--;
    // 大号/泡泡形态：第一次命中瞬间缩回原始小号
    if (p.state === 'big' || p.state === 'bubble') {
      p.state = 'small';
      p.r = CONFIG.PLAYER.rSmall;
    }
    p.invuln = CONFIG.PLAYER.invuln;
    p.hitStun = CONFIG.HURT.stun;
    p.vx = (p.x > sx ? 1 : -1) * CONFIG.HURT.knockX;
    p.vy = CONFIG.HURT.knockY;
    burst(p.x, p.y, '#e74c8b', 10);
    updateHud();
    if (level.hp <= 0) {
      level.hp = 0;
      die('生命耗尽');
    }
  }

  function die(reason) {
    const p = level.player;
    if (p.dead) return;
    p.dead = true;
    p.deathT = 0;
    updateHud();
    GC.synth('fall');
    GC.toast(reason, 'bad');
  }

  function respawn() {
    const p = level.player;
    p.dead = false;
    p.deathT = 0;
    level.hp = CONFIG.LIVES.start;
    p.state = 'small';
    p.r = CONFIG.PLAYER.rSmall;
      p.starT = 0;
      p.vx = 0; p.vy = 0;
      p.x = level.respawnX;
      // 复活落地锁定：在复活点找最低实心平台顶面，角色脚底直接站上去
      let topY = null;
      const solids = level.plats.filter(function (pl) { return !pl.oneWay && !pl.gone && pl.kind !== 'move'; });
      for (let i = 0; i < solids.length; i++) {
        const pl = solids[i];
        if (pl.y <= groundY && p.x + p.r > pl.x && p.x - p.r < pl.x + pl.w) {
          if (topY === null || pl.y > topY) topY = pl.y;
        }
      }
      // 复活位置略微上提（-6px），落地自然下坠贴合支撑面，避免概率穿地板
      p.y = (topY === null ? groundY : topY) - p.r - 6;
      p.onGround = false;
      p.invuln = 1.5;
    level.enemies = spawnEnemies();
    level.missiles = [];
    level.bubbles = [];
    level.shells = [];
    level.items = [];
    level.launchers.forEach(function (l) { l.cd = 1.2 + Math.random(); });
    level.crates.forEach(function (c) { c.gone = false; c.state = 0; c.t = 0; });
    level.camX = Math.max(0, p.x - W * 0.3);
    showBanner('在检查点复活了');
    updateHud();
  }

  function updateDeath(dt) {
    const p = level.player;
    if (!p.dead) return;
    p.deathT += dt;
    if (p.deathT >= 0.9) {
      respawn();
    }
  }

  /* ================= 旗杆 / 结算 ================= */
  function triggerFlag() {
    if (level.flagState || ended) return;
    level.flagState = 'slide';
    const p = level.player;
    p.vx = 0;
      p.x = level.flag.x - 10;
      GC.stopSynthBgm();
      GC.synth('slide');
  }

  function updateFlag(dt) {
    if (!level.flagState) return;
    const p = level.player;
    if (level.flagState === 'slide') {
      p.y = Math.min(groundY - p.r, p.y + 320 * dt);
      p.vy = 0;
      if (p.y >= groundY - p.r - 1) {
        level.flagState = 'done';
        winGame();
      }
    }
  }

  function winGame() {
    if (ended || level.winShown) return;
    ended = true;
    level.winShown = true;
      running = false;
      const first = !GC.hasSkin('parkour_sunflower');
      GC.addFragment('seal_parkour');
      GC.unlockSkin('parkour_sunflower');
      GC.synth('win');
      GC.showDialogue(DIALOGUES.win, function () {
      showSettlePanel(first);
    });
  }

  function showSettlePanel(first) {
    $id('settleBeans').textContent = String(level.beans);
    $id('settleTime').textContent = fmtTime(performance.now() - startAt);
    $id('settleLives').textContent = String(level.hp);
    $id('settleFirst').style.display = first ? 'block' : 'none';
    $id('settleMask').hidden = false;
  }

  /* ================= 粒子 ================= */
  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      if (level.particles.length >= 140) level.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 140;
      level.particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
        life: 0.4 + Math.random() * 0.35, t: 0, color: color
      });
    }
  }

  function updateParticles(dt) {
    for (let i = level.particles.length - 1; i >= 0; i--) {
      const pr = level.particles[i];
      pr.t += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.vy += 420 * dt;
      if (pr.t >= pr.life) level.particles.splice(i, 1);
    }
  }

  /* ================= 主更新 ================= */
  function update(dt) {
    if (!running || ended || !level) return;
    level.time += dt;
    level.shakeT = Math.max(0, level.shakeT - dt);
    if (level.hitStop > 0) { level.hitStop -= dt; return; }

    updateDeath(dt);
    updatePlayer(dt);
    if (level.flagState) updateFlag(dt);
    updateCoins(dt);
    updateCrates(dt);
    updateItems(dt);
    updateEnemies(dt);
    updateFlowers(dt);
      updateLaunchers(dt);
      updateMissiles(dt);
      updateBubbles(dt);
      updateFireBars(dt);
      updateSpikes();
      updateContacts();
    updateParticles(dt);
    updateCamera(dt);
    updateSection();
    updateHud();
  }

  function updateCamera(dt) {
    const p = level.player;
    const rw = roomW();
    const maxCam = Math.max(0, rw - W);
    const target = Math.max(0, Math.min(maxCam, p.x - W * 0.35));
    // 死区 2px：静止时相机完全不动，避免微抖；移动时平滑插值
    if (Math.abs(target - level.camX) < 2) {
      level.camX = target;
    } else {
      level.camX += (target - level.camX) * Math.min(1, dt * 10);
    }
    level.camX = Math.max(0, Math.min(maxCam, level.camX));
  }

  function updateSection() {
    const idx = sectionFor(level.player.x);
        if (idx !== level.lastSection) {
          level.lastSection = idx;
          showBanner(CONFIG.SECTIONS[idx].name);
        }
      level.checkpoints.forEach(function (cp) {
        if (!cp.active && level.player.x > cp.x) {
          cp.active = true;
              level.respawnX = cp.x + 10;
              cp.flashT = 0.5;
              burst(cp.x, (cp.y != null ? cp.y : groundY) - 30, '#ff8fb0', 14);
              GC.synth('flag');
        }
      });
      level.checkpoints.forEach(function (cp) {
        if (cp.flashT > 0) cp.flashT = Math.max(0, cp.flashT - 1 / 60);
      });
  }

  /* ================= HUD ================= */
  function updateHud() {
    if (!level) return;
    const p = level.player;
    const hp = Math.max(0, level.hp);
    $id('livesEl').textContent = '❤'.repeat(hp) + '🖤'.repeat(Math.max(0, CONFIG.LIVES.max - hp));
    $id('beansEl').textContent = '糖豆 ' + level.beans;
      $id('sectionEl').textContent = CONFIG.SECTIONS[sectionFor(p.x)].name;
    const buffEl = $id('buffEl');
    let buff = '';
    if (p.starT > 0) buff = '☆ 无敌 ' + Math.ceil(p.starT) + 's';
    else if (p.state === 'bubble') buff = '🫧 泡泡攻击';
    else if (p.state === 'big') buff = '🍄 大号';
    if (buff) {
      buffEl.style.display = 'block';
      buffEl.textContent = buff;
    } else {
      buffEl.style.display = 'none';
    }
  }

  function showBanner(text) {
    const b = document.createElement('div');
    b.className = 'section-banner';
    b.textContent = text;
    document.body.appendChild(b);
    setTimeout(function () { b.remove(); }, 1500);
  }

  /* ================= 绘制：背景 ================= */
  function drawBackground() {
    const cam = level.camX;
    // 天空
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#dff2ff');
    grad.addColorStop(0.55, '#f4fbff');
    grad.addColorStop(1, '#fff7e6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 远景：棉花糖云（视差 0.12）
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeStyle = 'rgba(26,26,26,0.10)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 16; i++) {
      const wx = ((i * 733) % 4200) * 1.0;
      const x = wx * 0.12 - cam * 0.12 + i * 260 % W;
      const y = 60 + ((i * 197) % 160);
      const s = 26 + ((i * 89) % 34);
      if (x < -80 || x > W + 80) continue;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.7, 0, Math.PI * 2);
      ctx.arc(x + s * 0.7, y + s * 0.12, s * 0.55, 0, Math.PI * 2);
      ctx.arc(x - s * 0.7, y + s * 0.12, s * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 远景：奶霜远山（视差 0.3）
    ctx.strokeStyle = 'rgba(255,214,106,0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    const baseY = H * 0.42;
    for (let sx = -40; sx <= W + 40; sx += 16) {
      const wx = sx + cam * 0.3;
      const y = baseY + Math.sin(wx * 0.006) * 44 + Math.sin(wx * 0.014 + 2) * 16;
      if (sx === -40) ctx.moveTo(sx, y); else ctx.lineTo(sx, y);
    }
    ctx.stroke();

    // 远景：糖果小树（视差 0.22）
    for (let i = 0; i < 18; i++) {
      const wx = ((i * 421) % 4600);
      const x = wx * 0.22 - cam * 0.22;
      const y = H * 0.48 + ((i * 61) % 70);
      const s = 10 + ((i * 37) % 12);
      if (x < -60 || x > W + 60) continue;
      ctx.strokeStyle = 'rgba(26,26,26,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 26); ctx.stroke();
      ctx.fillStyle = i % 2 ? 'rgba(255,182,193,0.85)' : 'rgba(191,230,245,0.85)';
      ctx.strokeStyle = 'rgba(26,26,26,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y - 8, s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + s * 0.7, y - 2, s * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(x - s * 0.7, y - 2, s * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  /* ================= 绘制：地形与物体 ================= */
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPlats(plats) {
    plats.forEach(function (plat) {
      if (plat.gone) return;
      if (plat.kind === 'ground') drawGround(plat);
      else if (plat.kind === 'hard') drawHardBlock(plat);
      else if (plat.kind === 'gift') drawGiftBlock(plat);
      else if (plat.kind === 'crate') drawCrate(plat);
        else if (plat.kind === 'pipe') drawPipe(plat);
        else if (plat.kind === 'move') drawMovePlat(plat);
      });
    }

  function drawGround(plat) {
    // 糖霜地皮
    ctx.fillStyle = '#f8ecd4';
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
    // 顶部糖霜波浪
    ctx.fillStyle = '#ffd76a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(plat.x, plat.y + 13);
    for (let x = plat.x; x <= plat.x + plat.w; x += 20) {
      ctx.lineTo(x + 10, plat.y + 2);
      ctx.lineTo(x + 20, plat.y + 13);
    }
    ctx.lineTo(plat.x + plat.w, plat.y + 13);
    ctx.lineTo(plat.x + plat.w, plat.y);
    ctx.lineTo(plat.x, plat.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 内部纹理
    ctx.strokeStyle = 'rgba(26,26,26,0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(plat.x + 8, plat.y + 26); ctx.lineTo(plat.x + plat.w - 8, plat.y + 26); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(plat.x + 8, plat.y + 52); ctx.lineTo(plat.x + plat.w - 8, plat.y + 52); ctx.stroke();
    // 小糖果装饰
    for (let x = plat.x + 14; x < plat.x + plat.w - 10; x += 48) {
      ctx.fillStyle = 'rgba(255,182,193,0.55)';
      ctx.beginPath(); ctx.arc(x, plat.y + 10, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(191,230,245,0.55)';
      ctx.beginPath(); ctx.arc(x + 22, plat.y + 10, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawHardBlock(plat) {
    const shake = plat.shakeT ? Math.sin(plat.shakeT * 40) * 3 : 0;
    ctx.save();
    ctx.translate(shake, 0);
    ctx.fillStyle = '#ffb6c1';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    roundRect(plat.x, plat.y, plat.w, plat.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    roundRect(plat.x + 6, plat.y + 6, plat.w - 12, plat.h - 12, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(26,26,26,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(plat.x + plat.w * 0.3, plat.y + 3); ctx.lineTo(plat.x + plat.w * 0.3, plat.y + plat.h - 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(plat.x + plat.w * 0.7, plat.y + 3); ctx.lineTo(plat.x + plat.w * 0.7, plat.y + plat.h - 3); ctx.stroke();
    ctx.restore();
  }

  function drawGiftBlock(plat) {
    if (plat.used) {
      ctx.fillStyle = '#e3d5b8';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
      ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
      return;
    }
    const bob = plat.bumpT > 0 ? Math.sin(plat.bumpT * 30) * 4 : Math.sin(level.time * 2.2 + plat.x * 0.01) * 1.5;
    ctx.save();
    ctx.translate(0, bob);
    ctx.fillStyle = '#ffd76a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    roundRect(plat.x, plat.y, plat.w, plat.h, 5);
    ctx.fill();
    ctx.stroke();
    // 礼盒缎带
    ctx.strokeStyle = '#ff8fb0';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(plat.x + plat.w / 2, plat.y + 3); ctx.lineTo(plat.x + plat.w / 2, plat.y + plat.h - 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(plat.x + 3, plat.y + plat.h / 2); ctx.lineTo(plat.x + plat.w - 3, plat.y + plat.h / 2); ctx.stroke();
    // 问号
    ctx.fillStyle = INK;
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', plat.x + plat.w / 2, plat.y + plat.h / 2 + 1);
    ctx.restore();
  }

  function drawCrate(plat) {
    const shake = plat.state === 1 ? (Math.random() - 0.5) * 4 : 0;
    ctx.save();
    ctx.translate(shake, 0);
    ctx.fillStyle = '#f3c9a4';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
    ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
    ctx.strokeStyle = 'rgba(26,26,26,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(plat.x + 4, plat.y + 4); ctx.lineTo(plat.x + plat.w - 4, plat.y + plat.h - 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(plat.x + plat.w - 4, plat.y + 4); ctx.lineTo(plat.x + 4, plat.y + plat.h - 4); ctx.stroke();
    ctx.restore();
  }

  function drawPipe(plat) {
    // 卷卷奶油软管
    const grad = ctx.createLinearGradient(plat.x, 0, plat.x + plat.w, 0);
    grad.addColorStop(0, '#fff3e0');
    grad.addColorStop(0.5, '#ffe7c4');
    grad.addColorStop(1, '#ffd9a8');
    ctx.fillStyle = grad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    roundRect(plat.x, plat.y, plat.w, plat.h, 8);
    ctx.fill();
    ctx.stroke();
    // 顶部凸缘
    ctx.fillStyle = '#ffe7c4';
    roundRect(plat.x - 4, plat.y - 5, plat.w + 8, 10, 4);
    ctx.fill();
    ctx.stroke();
    // 奶油螺旋纹
    ctx.strokeStyle = 'rgba(255,178,126,0.9)';
    ctx.lineWidth = 2;
    const steps = Math.floor(plat.h / 26);
    for (let i = 0; i < steps; i++) {
      const yy = plat.y + 12 + i * 26;
      ctx.beginPath();
      ctx.moveTo(plat.x + 6, yy);
      ctx.quadraticCurveTo(plat.x + plat.w / 2, yy - 8, plat.x + plat.w - 6, yy);
      ctx.stroke();
    }
  }

  function drawMovePlat(plat) {
    ctx.fillStyle = '#cfeaff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    roundRect(plat.x, plat.y, plat.w, plat.h, 8);
    ctx.fill();
    ctx.stroke();
    // 机关视觉提示：顶缘微弱高亮
    ctx.strokeStyle = 'rgba(74,144,226,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plat.x + 8, plat.y + 2);
    ctx.lineTo(plat.x + plat.w - 8, plat.y + 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(plat.x + plat.w * 0.3, plat.y + 5, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(plat.x + plat.w * 0.7, plat.y + 5, 3, 0, Math.PI * 2); ctx.fill();
    // 轨道
    ctx.strokeStyle = 'rgba(26,26,26,0.35)';
    ctx.lineWidth = 1.5;
    if (plat.move.axis === 'x') {
      ctx.beginPath(); ctx.moveTo(plat.baseX - plat.move.range - 6, plat.y + plat.h + 6);
      ctx.lineTo(plat.baseX + plat.move.range + plat.w + 6, plat.y + plat.h + 6); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(plat.x + plat.w + 6, plat.baseY - plat.move.range - 6);
      ctx.lineTo(plat.x + plat.w + 6, plat.baseY + plat.move.range + 6); ctx.stroke();
    }
  }

  function drawCoins(coins) {
    coins.forEach(function (c) {
      if (c.got) return;
      const bob = Math.sin(c.t * 3) * 3;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd76a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-3, -2, 2.6, 1.8, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
      ctx.restore();
    });
  }

  function drawCheckpoints() {
    level.checkpoints.forEach(function (cp) {
      if (!cp.active && level.player.x > cp.x - 80) return;
      const bob = Math.sin(level.time * 2.2 + cp.x * 0.01) * 3; // 呼吸浮动
      ctx.save();
      ctx.translate(cp.x, (cp.y != null ? cp.y : groundY) + bob);
      // 糖霜底座
      ctx.fillStyle = '#ffd76a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(18, 0);
      ctx.lineTo(12, -8);
      ctx.lineTo(-12, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 奶油色旗杆
      ctx.strokeStyle = '#ffe7c4';
      ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -46); ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -46); ctx.stroke();
      // 红白小旗
      const fl = cp.active ? '#ff6f91' : '#b9b4ae';
      ctx.fillStyle = fl;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.lineTo(24, -40);
      ctx.lineTo(0, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (cp.active) {
        const glow = cp.flashT > 0 ? cp.flashT * 2 : 0.3 + Math.sin(level.time * 5) * 0.1;
        ctx.strokeStyle = 'rgba(255,143,176,' + Math.min(0.85, 0.3 + glow * 0.5).toFixed(2) + ')';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(8, -40, 14 + glow * 5, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    });
  }

  function drawFlag() {
    if (!level.flag) return;
    const f = level.flag;
    ctx.save();
    // 旗杆：红白条纹
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.fillRect(f.x, f.y, 10, f.h);
    ctx.strokeRect(f.x, f.y, 10, f.h);
    ctx.fillStyle = '#ff6f91';
    for (let y = f.y + 10; y < groundY; y += 24) {
      ctx.fillRect(f.x, y, 10, 12);
    }
    // 顶部棒棒糖
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(f.x + 5, f.y - 8, 16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.strokeStyle = '#ff8fb0';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(f.x + 5, f.y - 8, 9, 0, Math.PI * 1.5); ctx.stroke();
    // 旗子
    ctx.fillStyle = '#ffd76a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y + 4);
    ctx.lineTo(f.x - 44, f.y + 16);
    ctx.lineTo(f.x, f.y + 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawItems() {
    level.items.forEach(function (it) {
      ctx.save();
      ctx.translate(it.x, it.y);
      drawItemIcon(it.type, it.r, it.t);
      ctx.restore();
    });
  }

  function drawItemIcon(type, r, t) {
    const bob = Math.sin(t * 3) * 2;
      ctx.translate(0, bob);
      if (type === 'mushroom') {
        // 圆润果冻糖果蘑菇：奶白菌柄 + 浅蓝菌盖 + 淡粉圆点，无五官
        ctx.beginPath();
        ctx.ellipse(0, r * 0.42, r * 0.62, r * 0.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#fff8ea';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.12, r * 0.96, r * 0.6, 0, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = '#bfe6f5';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.fill(); ctx.stroke();
        // 淡粉圆点装饰
        ctx.fillStyle = '#ffb6c1';
        ctx.beginPath(); ctx.arc(-r * 0.42, -r * 0.3, r * 0.13, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0, -r * 0.46, r * 0.13, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.44, -r * 0.28, r * 0.13, 0, Math.PI * 2); ctx.fill();
        // 极小高光点
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath(); ctx.arc(-r * 0.52, -r * 0.52, r * 0.08, 0, Math.PI * 2); ctx.fill();
      } else if (type === 'flower') {
        // 泡泡果冻
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(Math.cos(a) * r * 1.05, Math.sin(a) * r * 0.85, r * 0.4, r * 0.18, a, 0, Math.PI * 2);
          ctx.fillStyle = '#bfe6f5';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.3;
          ctx.fill(); ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(74,144,226,0.30)';
        ctx.fill();
        ctx.strokeStyle = '#4a90e2';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.beginPath(); ctx.arc(-r * 0.28, -r * 0.32, r * 0.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fill();
        dotEyes(0, -2, r * 0.24);
        smile(0, r * 0.35, r * 0.4);
    } else if (type === 'star') {
      // 闪光果冻（星星）
      ctx.save();
      ctx.rotate(Math.sin(t * 4) * 0.2);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? r * 1.15 : r * 0.55;
        const a = i / 10 * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffd76a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
      ctx.restore();
      dotEyes(0, 0, r * 0.18);
    } else if (type === 'life') {
      // 小花果冻
      topFlower(0, -r * 0.9, r * 0.8);
      jellyBlob(0, 2, r * 0.9, '#ffe9a8');
      dotEyes(0, -1, r * 0.22);
      smile(0, r * 0.35, r * 0.38);
    }
  }

  function drawEnemies() {
    level.enemies.forEach(function (e) {
      if (e.type === 'flower') return;
      ctx.save();
      ctx.translate(e.x, e.y);
      let sy = 1, sx = 1;
      if (e.dead) {
        sy = Math.max(0.14, 1 - e.deathT * 3);
        sx = 2 - sy;
        ctx.globalAlpha = Math.max(0, 1 - e.deathT * 2.2);
      } else if (e.squashT > 0) {
        sy = Math.max(0.45, 1 - e.squashT * 1.6);
        sx = 2 - sy;
      }
      ctx.scale(sx * (e.dir >= 0 ? 1 : -1), sy);
        if (e.type === 'flyer') {
          // 飞天果冻怪：低速巡航 + 小翅膀
          ctx.fillStyle = 'rgba(74,144,226,0.30)';
          ctx.strokeStyle = '#4a90e2';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          const flap = Math.sin(level.time * 8) * 2;
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.moveTo(-e.r * 0.6, -e.r * 0.5); ctx.lineTo(-e.r * 1.2, -e.r * 0.8 - flap); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(e.r * 0.6, -e.r * 0.5); ctx.lineTo(e.r * 1.2, -e.r * 0.8 - flap); ctx.stroke();
          ctx.fillStyle = INK;
          ctx.beginPath(); ctx.arc(-e.r * 0.3, -e.r * 0.15, e.r * 0.14, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(e.r * 0.3, -e.r * 0.15, e.r * 0.14, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(0, e.r * 0.18, e.r * 0.24, 0.2, Math.PI - 0.2); ctx.stroke();
        } else if (e.type === 'roller') {
        // 滚动小果冻怪
        ctx.rotate(-(e.dir >= 0 ? e.x : -e.x) * 0.01 + level.time * 2);
        ctx.beginPath();
        ctx.arc(0, 0, e.r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffb37e';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(26,26,26,0.4)';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(-e.r * 0.8, -e.r * 0.4); ctx.lineTo(e.r * 0.8, -e.r * 0.4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-e.r * 0.8, e.r * 0.4); ctx.lineTo(e.r * 0.8, e.r * 0.4); ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(-e.r * 0.32, -e.r * 0.12, e.r * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(e.r * 0.32, -e.r * 0.12, e.r * 0.16, 0, Math.PI * 2); ctx.fill();
        smile(0, e.r * 0.3, e.r * 0.34);
      } else if (e.type === 'koopa') {
        if (e.state === 'shell' || e.state === 'slide') {
          // 带壳果冻团子（缩壳）
          ctx.beginPath();
          ctx.arc(0, 0, e.r * 0.95, Math.PI, 0);
          ctx.closePath();
          ctx.fillStyle = '#c9a0dc';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.fill(); ctx.stroke();
          ctx.strokeStyle = 'rgba(26,26,26,0.5)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(0, -2, e.r * 0.5, Math.PI * 0.9, Math.PI * 0.1); ctx.stroke();
          if (e.state === 'slide') {
            ctx.strokeStyle = 'rgba(26,26,26,0.45)';
            ctx.beginPath(); ctx.moveTo(-e.r * 1.4, -e.r * 0.4); ctx.lineTo(-e.r * 1.0, -e.r * 0.4); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-e.r * 1.4, 0); ctx.lineTo(-e.r * 0.9, 0); ctx.stroke();
          }
        } else {
          // 行走：身体 + 壳
          ctx.beginPath();
          ctx.ellipse(0, e.r * 0.35, e.r * 0.85, e.r * 0.55, 0, 0, Math.PI * 2);
          ctx.fillStyle = '#ffe9a8';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.fill(); ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, -e.r * 0.3, e.r * 0.62, Math.PI, 0);
          ctx.closePath();
          ctx.fillStyle = '#c9a0dc';
          ctx.fill(); ctx.stroke();
          ctx.strokeStyle = 'rgba(26,26,26,0.5)';
          ctx.beginPath(); ctx.arc(0, -e.r * 0.34, e.r * 0.32, Math.PI * 0.85, Math.PI * 0.15); ctx.stroke();
          ctx.fillStyle = INK;
          ctx.beginPath(); ctx.arc(-e.r * 0.3, e.r * 0.25, e.r * 0.12, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(e.r * 0.3, e.r * 0.25, e.r * 0.12, 0, Math.PI * 2); ctx.fill();
          smile(0, e.r * 0.6, e.r * 0.26);
        }
      } else if (e.type === 'missile') {
        // 糖豆飞弹
        ctx.rotate(e.dir > 0 ? 0 : Math.PI);
        ctx.beginPath();
        ctx.ellipse(0, 0, e.r * 1.25, e.r * 0.7, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#ff6f91';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(-e.r * 0.35, -e.r * 0.22, e.r * 0.12, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(e.r * 0.35, -e.r * 0.22, e.r * 0.12, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(0, e.r * 0.12, e.r * 0.22, 0.15, Math.PI - 0.15); ctx.stroke();
        // 尾焰
        ctx.strokeStyle = '#ffd76a';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(-e.r * 1.25, 0); ctx.lineTo(-e.r * 1.9, 0); ctx.stroke();
      }
      ctx.restore();
    });
  }

  function drawFlowers() {
    level.flowers.forEach(function (f) {
      if (f.dead) {
        if (f.deathT > 0.45) return;
        ctx.globalAlpha = Math.max(0, 1 - f.deathT / 0.45);
      }
      let h = 0;
      if (f.state === 'rise') h = (0.35 - f.t) / 0.35;
      else if (f.state === 'out') h = 1;
      else if (f.state === 'sink') h = f.t / 0.35;
      const bloomY = f.y + 26 - h * 30;
      // 茎
      ctx.strokeStyle = '#6fae4f';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(f.x, f.y + 40); ctx.lineTo(f.x, bloomY + 8); ctx.stroke();
      // 花苞
      ctx.save();
      ctx.translate(f.x, bloomY);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 12, Math.sin(a) * 12, 8, 5, a, 0, Math.PI * 2);
        ctx.fillStyle = '#ff8fb0';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.fill(); ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe9a8';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(-3.5, -1.5, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(3.5, -1.5, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(0, 2.5, 3, 0.2, Math.PI - 0.2); ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = 1;
      });
    }

  function drawMissiles() {
    level.missiles.forEach(function (m) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.dir > 0 ? 0 : Math.PI);
      // 尾焰
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-m.r * 1.25, 0); ctx.lineTo(-m.r * (1.7 + Math.sin(level.time * 20) * 0.4), 0); ctx.stroke();
      // 糖豆弹体
      ctx.beginPath();
      ctx.ellipse(0, 0, m.r * 1.25, m.r * 0.7, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ff6f91';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
      // 脸
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(-m.r * 0.35, -m.r * 0.22, m.r * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(m.r * 0.35, -m.r * 0.22, m.r * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, m.r * 0.12, m.r * 0.22, 0.15, Math.PI - 0.15); ctx.stroke();
      ctx.restore();
    });
  }

  function drawBubbles() {
    level.bubbles.forEach(function (bub) {
      ctx.save();
      ctx.translate(bub.x, bub.y);
      ctx.globalAlpha = Math.min(1, bub.life / 0.4);
      ctx.beginPath();
      ctx.arc(0, 0, bub.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(74,144,226,0.30)';
      ctx.fill();
      ctx.strokeStyle = '#4a90e2';
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-bub.r * 0.3, -bub.r * 0.35, bub.r * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
      ctx.restore();
    });
  }

  /* ---------------- 果冻绘制助手（与 farm 塔防同一美术语言） ---------------- */
  function jellyBlob(cx, cy, r, fill) {
    ctx.beginPath();
    ctx.moveTo(cx - r, cy + r * 0.45);
    ctx.quadraticCurveTo(cx - r * 1.02, cy - r * 0.9, cx, cy - r * 0.95);
    ctx.quadraticCurveTo(cx + r * 1.02, cy - r * 0.9, cx + r, cy + r * 0.45);
    ctx.quadraticCurveTo(cx, cy + r * 1.25, cx - r, cy + r * 0.45);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    // 高光
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.5, r * 0.22, Math.PI * 0.9, Math.PI * 1.7); ctx.stroke();
  }

  function topFlower(cx, cy, s) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * s, cy + Math.sin(a) * s * 0.9, s * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb6c1';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.3;
      ctx.fill(); ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  function dotEyes(cx, cy, s) {
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(cx - s * 1.3, cy, s, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + s * 1.3, cy, s, 0, Math.PI * 2); ctx.fill();
  }

  function smile(cx, cy, w) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, w, 0.2, Math.PI - 0.2); ctx.stroke();
  }

  function drawPlayer() {
    const p = level.player;
    if (p.dead && p.deathT > 0.35) return;
    let sx = 1, sy = 1;
    if (p.squashT > 0) { sy = 0.86; sx = 1.16; }
    else if (!p.onGround) { sy = 1.1; sx = 0.92; }
    else if (Math.abs(p.vx) > 10) { sy = 0.96 + Math.sin(p.runT * 0.09) * 0.04; sx = 1.04; }
    if (p.dead) { sy = Math.max(0.2, 1 - p.deathT * 2); sx = 2 - sy; }
    const r = p.r;
    const blink = p.invuln > 0 && Math.floor(p.invuln * 10) % 2 === 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(sx * p.facing, sy);
    if (blink) ctx.globalAlpha = 0.45;

    // 与割草/肉鸽统一的浅蓝史莱姆本体
    let fill = 'rgba(74,144,226,0.25)';
      if (p.starT > 0) {
        const hues = ['#ffd76a', '#ffb6c1', '#bfe6f5'];
        fill = hues[Math.floor(level.time * 7) % 3] + '55';
      }

      // 大号/泡泡形态：等比例放大 + 外发光柔光
      if (p.state === 'big' || p.state === 'bubble') {
        const glowR = r * (1.45 + Math.sin(level.time * 4) * 0.05);
        ctx.beginPath();
        ctx.arc(0, 0, glowR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(74,144,226,0.16)';
        ctx.fill();
        if (p.bigFlashT > 0) {
          ctx.beginPath();
          ctx.arc(0, 0, glowR + (1 - p.bigFlashT) * 26, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(191,230,245,' + Math.min(0.5, p.bigFlashT).toFixed(2) + ')';
          ctx.fill();
        }
      }

      // 身体：圆形史莱姆（半透明蓝 + 深蓝描边）
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (p.invuln > 0 && Math.floor(p.invuln * 10) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#4a90e2';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 黑色豆豆眼 + 微笑
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.18, r * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.32, -r * 0.18, r * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, r * 0.12, r * 0.32, 0.2, Math.PI - 0.2); ctx.stroke();

    // 泡泡形态：头顶小泡泡标记
    if (p.state === 'bubble') {
      ctx.strokeStyle = '#bfe6f5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r * 0.85, -r * 0.85, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-r * 0.7, -r * 0.9, 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles() {
    level.particles.forEach(function (pr) {
      ctx.globalAlpha = Math.max(0, 1 - pr.t / pr.life);
      ctx.beginPath(); ctx.arc(pr.x, pr.y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = pr.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  function draw() {
    if (!level) return;
    const cam = level.camX;
    ctx.clearRect(0, 0, W, H);
    drawBackground();

    ctx.save();
    if (level.shakeT > 0) ctx.translate((Math.random() - 0.5) * 6, 0);
    ctx.translate(-cam, 0);

    drawPlats(roomPlats());
    drawCoins(level.coins);
    drawCheckpoints();
      drawFlag();
      drawFlowers();
      drawFireBars();
      drawSpikes();
      drawItems();
    drawEnemies();
    drawMissiles();
    drawBubbles();
    drawPlayer();
    drawParticles();

    ctx.restore();
  }

  /* ================= 主循环 ================= */
  function loop(now) {
    requestAnimationFrame(loop);
    if (!level) return;
    const dt = Math.min(0.033, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    lastStepDt = dt;
    update(dt);
    draw();
  }

  /* ================= 键盘 ================= */
  function onKeyDown(e) {
    keys[e.code] = true;
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.code) !== -1) e.preventDefault();
    if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') { jumpQueued = true; jumpHeld = true; }
    if (e.code === 'KeyK' || e.code === 'KeyX') bubbleQueued = true;
  }
  function onKeyUp(e) {
    keys[e.code] = false;
    if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
      jumpHeld = false;
    }
  }

  /* ================= 触屏 ================= */
  function bindJoystick() {
    const joy = document.getElementById('joystick');
    const knob = document.getElementById('joyKnob');
    if (!joy) return;
    const R = 42;
    let pid = null;
    function rect() { return joy.getBoundingClientRect(); }
    function setFrom(e) {
      const cx = rect().left + rect().width / 2;
      const cy = rect().top + rect().height / 2;
      const dx = e.clientX - cx, dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      const k = Math.min(1, d / R);
      const nx = d === 0 ? 0 : dx / d;
      const ny = d === 0 ? 0 : dy / d;
      knob.style.transform = 'translate(' + (nx * R * k) + 'px,' + (ny * R * k) + 'px)';
      stick.x = nx * k; stick.y = ny * k; stick.mag = k;
      stick.active = k > 0.12;
    }
    function reset() {
      pid = null;
      stick.x = 0; stick.y = 0; stick.mag = 0; stick.active = false;
      knob.style.transform = 'translate(0,0)';
    }
    joy.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      try { joy.setPointerCapture(e.pointerId); } catch (err) {}
      pid = e.pointerId;
      setFrom(e);
    });
    joy.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid) return;
      e.preventDefault();
      setFrom(e);
    });
    joy.addEventListener('pointerup', function (e) {
      if (e.pointerId !== pid) return;
      reset();
    });
    joy.addEventListener('pointercancel', function (e) {
      if (e.pointerId !== pid) return;
      reset();
    });
  }

  function bindChargeStick() {
    const joy = document.getElementById('joystick');
    const knob = document.getElementById('joyKnob');
    const meter = document.getElementById('joyCharge');
    if (!joy || !knob) return;
    GC.createChargeStick({
      root: joy,
      knob: knob,
      meter: meter,
      onChange: function (s) {
        stick.x = s.x * s.mag;
        stick.y = s.y * s.mag;
        stick.mag = s.mag;
        stick.active = s.active;
      },
      onEnd: function () {
        stick.x = 0;
        stick.y = 0;
        stick.mag = 0;
        stick.active = false;
      }
    });
  }

  function bindBtn(id, action) {
    const el = document.getElementById(id);
    if (!el) return;
    const handlers = {
      jump: function () { jumpQueued = true; jumpHeld = true; },
      bubble: function () { bubbleQueued = true; },
    };
    const fn = handlers[action];
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (fn) fn();
    });
    el.addEventListener('pointerup', function () {
      if (action === 'jump') jumpHeld = false;
    });
  }

  function bindTouch() {
    if (!('ontouchstart' in window) && !(navigator.maxTouchPoints > 0)) return;
    document.getElementById('touchControls').style.display = 'flex';
      bindChargeStick();
      bindBtn('tcJump', 'jump');
      bindBtn('tcBubble', 'bubble');
  }

  /* ================= 初始化 ================= */
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    groundY = H * 0.72;
  }

  function init() {
    GC.initPage({ back: true });
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
      bindTouch();
    $id('settleAgain').addEventListener('click', function () {
      $id('settleMask').hidden = true;
      GC.playClick();
      resetRun();
    });
    $id('settleBack').addEventListener('click', function () {
      GC.playClick();
      GC.goToPage('../../hall.html', false);
    });
    GC.showDialogue(DIALOGUES.intro, function () {
      GC.toast('←→/A·D 移动 · 空格单跳 · K 吐泡泡 · 顶礼盒 · 踩怪头顶无伤', 'good');
      buildRun();
      running = true;
      ended = false;
      lastT = performance.now();
      requestAnimationFrame(loop);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ---------------- 调试钩子（供 QA 冒烟测试使用，不影响玩法） ---------------- */
  window.__parkourDebug = {
    getLevel: function () { return level; },
    isEnded: function () { return ended; },
    isTransitioning: function () { return false; },
    step: function (dt) {
      if (!level) return;
      lastStepDt = dt || 0.016;
      update(lastStepDt);
    },
    draw: function () { draw(); },
    jump: function () { jumpQueued = true; jumpHeld = true; },
    releaseJump: function () {
      jumpHeld = false;
      if (level && level.player && level.player.vy < -220) level.player.vy = -220;
    },
    bubble: function () { bubbleQueued = true; },
    press: function (code, down) { keys[code] = !!down; },
    setPlayer: function (x, y) {
      if (level) { level.player.x = x; level.player.y = y; level.player.vx = 0; level.player.vy = 0; }
    },
    setState: function (s) {
      if (level) { level.player.state = s; level.player.r = (s === 'big' || s === 'bubble') ? CONFIG.PLAYER.rBig : CONFIG.PLAYER.rSmall; }
    },
    addBeans: function (n) { if (level) addBeans(n); },
    synth: function (name) { GC.synth(name); },
    spawnFlyer: function (x, minX, maxX, yOff) {
      if (!level) return;
      level.enemies.push({
        type: 'flyer', x: x, y: groundY - (yOff != null ? yOff : 2) * TILE - CONFIG.ENEMY_FEEL.flyer.r,
        r: CONFIG.ENEMY_FEEL.flyer.r, minX: minX != null ? minX : x - 80, maxX: maxX != null ? maxX : x + 80,
        dir: -1, state: 'idle', vx: 0, vy: 0, onGround: false, dead: false, deathT: 0,
        squashT: 0, t: 0, shellT: 0, baseY: groundY - (yOff != null ? yOff : 2) * TILE - CONFIG.ENEMY_FEEL.flyer.r
      });
    },
    setHp: function (n) {
      if (level) { level.hp = Math.max(0, Math.min(CONFIG.LIVES.max, n)); updateHud(); }
    },
    die: function () { if (level) die('调试死亡'); },
    teleportX: function (x) {
      if (!level) return;
      const p = level.player;
      p.x = x; p.y = groundY - p.r; p.vx = 0; p.vy = 0;
      level.camX = Math.max(0, Math.min(level.w - W, x - W * 0.35));
      level.checkpoints.forEach(function (cp) {
        if (x > cp.x && !cp.active) { cp.active = true; level.respawnX = cp.x + 10; }
      });
    },
    teleportSection: function (idx) {
      if (!level) return;
      const sec = CONFIG.SECTIONS[idx];
      this.teleportX(sec.x0 + 40);
      level.lastSection = idx;
    },
    activateCheckpoints: function () {
      level.checkpoints.forEach(function (cp) { cp.active = true; });
    },
    triggerFlag: function () {
      if (level && level.flag) { level.player.x = level.flag.x - 30; triggerFlag(); }
    },
    resetRun: function () {
      ended = false;
      running = true;
      buildRun();
    },
    run: function () { running = true; ended = false; },
    time: function () { return performance.now() - startAt; }
  };
})();

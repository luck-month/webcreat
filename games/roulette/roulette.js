/* ============================================================
   roulette.js - 奶油转盘（轮盘赌博弈 · 甜品奶油主题）
   核心规则：
     双方初始 5 点体力（5 层奶油上限），先堆满 5 层奶油的一方落败。
     转盘格子分实弹 / 空弹，顺序随机，界面实时展示剩余数量。
     轮到你时选择瞄准自己或对手，转盘转动落定后揭示结果：
       射自己转出空弹 → 保留行动回合（连续空弹最多 2 次）；
       实弹命中 → 叠 1 层奶油（奶糖加持则 2 层），并交换回合。
     对局上限 5 回合；5 回合平局进入加时赛，转盘子弹密度提升。
     每回合开局发放 2 件普通道具；第 2 回合强制掉落「车儿特制小甜水」；
     道具跨回合继承、可积攒择机使用。
     道具：放大镜 / 甜甜圈 / 小甜水 / 车儿特制小甜水 / 棉花糖 / 奶糖。
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- CONFIG：所有数值集中在此，改这里即可调整难度 ---------------- */
  const CONFIG = {
    // 双方体力（5 点体力 = 5 层奶油上限），先堆满的一方落败
    MAX_CREAM: 5,
    // 对局上限 5 回合，平局进入加时赛
    TOTAL_ROUNDS: 5,
    // 普通回合转盘：固定 6 格，按回合递增的每格独立实弹概率（每轮至少 1 发）
    SHELLS_PER_ROUND: 6,
    LIVE_PROB_BY_ROUND: { 1: 0.2, 2: 0.3, 3: 0.4, 4: 0.5, 5: 0.6 },
    // 加时赛：子弹密度进一步提升（每格 70% 实弹）
    OVERTIME_LIVE_PROB: 0.7,
    // 每回合开局给双方随机发放的普通道具数量
    ITEMS_PER_ROUND: 2,
    // 第 2 回合强制掉落专属特殊道具
    SPECIAL_ITEM_ROUND: 2,
    SPECIAL_ITEM: 'specialdrink',
    NORMAL_ITEMS: ['magnifier', 'donut', 'sweetdrink', 'marshmallow', 'milkcandy'],
    // 空弹续回合最多连续 2 次，第三次空弹也交换回合
    BLANK_CHAIN_LIMIT: 2,
    // 甜甜圈不可叠加（只能锁定单个回合）
    DONUT_STACK: false,
    // 幸运糖果：回合开局概率触发，随机重置转盘排布
    LUCK_CANDY_CHANCE: 0.15,
    // 奶糖：下次实弹命中造成 2 层奶油伤害
    MILK_CANDY_DAMAGE: 2,
    // 伯爵 AI 参数
    AI: {
      randomChance: 0.12,      // 完全随机行动的失误概率（模拟真人）
      oppHigh: 0.6,            // 实弹概率 ≥ 0.6 → 基本确定射对方
      oppMid: 0.5,             // 概率在 0.5 上下 → 明显倾向射对方
      oppLow: 0.4,             // 概率 ≤ 0.4 → 明显倾向射自己
      marshmallowThreshold: 0.7, // 当前格大概率实弹且要射自己 → 棉花糖跳格
      donutThreshold: 0.55,      // 大概率实弹且对方已受伤 → 甜甜圈锁回合
      milkThreshold: 0.5         // 射对方且概率不低 → 奶糖加持
    },
    // 动画时长（毫秒）
    ANIMATION_MS: { spin: 2150, marshmallowSpin: 1200, turn: 900, round: 1700 }
  };

  /* ---------------- 道具定义 ---------------- */
  const ITEMS = {
    magnifier:    { name: '放大镜', desc: '查看转盘接下来一格子弹类型' },
    donut:        { name: '甜甜圈', desc: '禁锢对手，敌方下一回合无法行动' },
    sweetdrink:   { name: '小甜水', desc: '自身恢复1点体力，清除一层奶油' },
    specialdrink: { name: '车儿特制小甜水', desc: '超级好喝！恢复两格体力' },
    marshmallow:  { name: '棉花糖', desc: '跳过转盘下一格子弹' },
    milkcandy:    { name: '奶糖', desc: '本次实弹命中可以造成2层奶油伤害' }
  };

  /* ---------------- 剧情配置 ---------------- */
  const EARL = { role: 'npc', name: '奶油伯爵', color: '#e56b8a' };
  const DIALOGUES = {
    intro: [
      { ...EARL, text: '嚯，又来了两个小家伙。' },
      { role: 'slime', text: '这里是什么地方？好大的奶油转盘！' },
      { ...EARL, text: '欢迎来到我的地盘——奶油工坊。' },
      { ...EARL, text: '想回去的话，就得集齐 8 枚封印碎片。' },
      { ...EARL, text: '我这枚碎片，就藏在转盘的赌局里。敢不敢转一局？' }
    ],
    win: [
      { ...EARL, text: '不错不错，转得一手好盘！' },
      { ...EARL, text: '这枚幸运金币碎片归你了。' },
      { ...EARL, text: '下一站，游戏走廊。祝你好运～' }
    ],
    lose: [
      { ...EARL, text: '哎呀呀，脸上全是奶油呢。' },
      { ...EARL, text: '别灰心，再来一局？' }
    ]
  };

  const GC = window.GameCommon;
  const $ = (s) => document.querySelector(s);

  const playerAvatar = $('#playerAvatar');
  const earlAvatar = $('#earlAvatar');
  const playerPips = $('#playerPips');
  const earlPips = $('#earlPips');
  const playerHp = $('#playerHp');
  const earlHp = $('#earlHp');
  const playerBoost = $('#playerBoost');
  const earlBoost = $('#earlBoost');
  const roundNum = $('#roundNum');
  const overtimeBadge = $('#overtimeBadge');
  const liveCount = $('#liveCount');
  const blankCount = $('#blankCount');
  const chamberDots = $('#chamberDots');
  const turnInfo = $('#turnInfo');
  const playerZone = $('#playerZone');
  const earlZone = $('#earlZone');
  const wheel = $('#wheel');
  const wheelSvg = $('#wheelSvg');
  const wheelHint = $('#wheelHint');
  const itemSlots = $('#itemSlots');
  const actionBar = $('#actionBar');
  const shootOppBtn = $('#shootOppBtn');
  const shootSelfBtn = $('#shootSelfBtn');
  const rulesBtn = $('#rulesBtn');
  const earlBroadcast = $('#earlBroadcast');
  const earlBroadcastAvatar = $('#earlBroadcastAvatar');
  const earlBroadcastText = $('#earlBroadcastText');

  let state = null;
  let busy = false;

  /* ================= 初始化 ================= */
  function init() {
    GC.initPage({ back: true });
    buildAvatars();
    actionBar.classList.add('disabled');

    rulesBtn.addEventListener('click', function () {
      GC.playClick();
      showRulesPanel(null);
    });
    shootOppBtn.addEventListener('click', function () { onShoot('opp'); });
    shootSelfBtn.addEventListener('click', function () { onShoot('self'); });
    itemSlots.addEventListener('click', function (e) {
      const btn = e.target.closest('.item-btn');
      if (!btn) return;
      onItemUse(btn.dataset.item);
    });

    // 先播剧情对话，再弹规则说明，玩家确认后正式开局
    GC.showDialogue(DIALOGUES.intro, function () {
      showRulesPanel(startGame);
    });

    installQAHook();
  }

  function buildAvatars() {
    playerAvatar.appendChild(GC.slimeSvg('#4a90e2'));
    earlAvatar.appendChild(GC.slimeSvg('#e56b8a', { hat: true }));
    // 播报条复用伯爵头像
    earlBroadcastAvatar.appendChild(earlAvatar.firstElementChild.cloneNode(true));
  }

  /* ================= 开局 / 换轮 ================= */
  function startGame() {
    state = {
      gen: 1,                   // 代际标记：startGame / reset 后旧计时器自动作废
      round: 1,
      cream: { player: 0, earl: 0 },
      shells: [],
      shellIndex: 0,
      liveLeft: 0,
      blankLeft: 0,
      turn: 'player',
      blankChain: 0,            // 连续空弹续回合计数
      cuffed: null,             // 'player' | 'earl' | null：被甜甜圈困住的一方
      peek: { player: null, earl: null }, // null=未知，true=实弹，false=空弹
      boost: { player: 0, earl: 0 },      // 奶糖额外伤害
      items: { player: [], earl: [] },
      wheelRot: 0,
      slotEls: [],
      overtime: false,
      gameOver: false
    };
    buildWheel();
    newRound();
  }

  function roundConfig() {
    const prob = state.round > CONFIG.TOTAL_ROUNDS
      ? CONFIG.OVERTIME_LIVE_PROB
      : CONFIG.LIVE_PROB_BY_ROUND[state.round];
    return { shells: CONFIG.SHELLS_PER_ROUND, prob: prob };
  }

  function newRound() {
    const cfg = roundConfig();
    state.shells = buildShells(cfg);
    state.shellIndex = 0;
    state.blankChain = 0;
    state.peek = { player: null, earl: null };
    updateCounts();
    buildWheel();

    // 幸运糖果：概率触发随机重置排布
    if (Math.random() < CONFIG.LUCK_CANDY_CHANCE) {
      shuffleArray(state.shells);
      updateCounts();
      setTimeout(function () {
        GC.toast('幸运糖果触发！转盘子弹重新排布～', 'good');
      }, 900);
    }

    // 发放道具（跨回合继承，不清空背包）
    dealItems('player');
    dealItems('earl');
    if (state.round === CONFIG.SPECIAL_ITEM_ROUND) {
      state.items.player.push(CONFIG.SPECIAL_ITEM);
      setTimeout(function () {
        GC.toast('掉落专属道具「车儿特制小甜水」！', 'good');
      }, 1300);
    }

    if (state.round > CONFIG.TOTAL_ROUNDS && !state.overtime) {
      state.overtime = true;
    }
    render();
    showRoundFlash();
    const gen = state.gen;
    setTimeout(function () {
      if (state.gen !== gen) return;
      setTurn('player');
    }, CONFIG.ANIMATION_MS.round);
  }

  /** 生成转盘：固定 N 格，每格独立按 prob 判定实弹；每轮至少保证 1 发 */
  function buildShells(cfg) {
    const arr = [];
    let live = 0;
    for (let i = 0; i < cfg.shells; i++) {
      const isLive = Math.random() < cfg.prob;
      arr.push(isLive);
      if (isLive) live++;
    }
    // 全部判定为空弹时，随机挑一格强制改为实弹
    if (live === 0) {
      arr[Math.floor(Math.random() * cfg.shells)] = true;
    }
    return arr;
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
  }

  function dealItems(who) {
    for (let i = 0; i < CONFIG.ITEMS_PER_ROUND; i++) {
      // 优先补缺：每发放一件前，从「当前背包尚未拥有的普通道具」中随机选；
      // 5 款普通道具全部拥有后，才允许随机重复产出。
      const owned = {};
      state.items[who].forEach(function (id) { owned[id] = true; });
      const missing = CONFIG.NORMAL_ITEMS.filter(function (id) { return !owned[id]; });
      const pool = missing.length ? missing : CONFIG.NORMAL_ITEMS;
      state.items[who].push(pool[Math.floor(Math.random() * pool.length)]);
    }
  }

  function updateCounts() {
    const rem = remaining();
    let live = 0;
    for (let i = state.shellIndex; i < state.shells.length; i++) {
      if (state.shells[i]) live++;
    }
    state.liveLeft = live;
    state.blankLeft = rem - live;
  }

  /* ================= 转盘 SVG ================= */
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function buildWheel() {
    if (!state) return;
    wheelSvg.innerHTML = '';
    state.slotEls = [];
    const N = CONFIG.SHELLS_PER_ROUND;
    const step = 360 / N;

    // 外圈刻度 + 奶油小圆点装饰
    for (let i = 0; i < N; i++) {
      const a = (i * step - 90) * Math.PI / 180;
      const tick = document.createElementNS(SVG_NS, 'line');
      tick.setAttribute('x1', 130 + 119 * Math.sin(a));
      tick.setAttribute('y1', 130 - 119 * Math.cos(a));
      tick.setAttribute('x2', 130 + 112 * Math.sin(a));
      tick.setAttribute('y2', 130 - 112 * Math.cos(a));
      tick.setAttribute('stroke', '#1a1a1a');
      tick.setAttribute('stroke-width', '2');
      tick.setAttribute('stroke-linecap', 'round');
      wheelSvg.appendChild(tick);

      const dot = document.createElementNS(SVG_NS, 'circle');
      const da = ((i + 0.5) * step - 90) * Math.PI / 180;
      dot.setAttribute('cx', 130 + 104 * Math.sin(da));
      dot.setAttribute('cy', 130 - 104 * Math.cos(da));
      dot.setAttribute('r', '3');
      dot.setAttribute('fill', i % 2 === 0 ? '#ffd9e2' : '#ffe9a8');
      dot.setAttribute('stroke', '#1a1a1a');
      dot.setAttribute('stroke-width', '1');
      wheelSvg.appendChild(dot);
    }

    // 格子（背面向下）
    for (let i = 0; i < N; i++) {
      const a = (i * step - 90) * Math.PI / 180;
      const cx = 130 + 88 * Math.sin(a);
      const cy = 130 - 88 * Math.cos(a);
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'wheel-slot');
      g.setAttribute('transform', 'translate(' + cx + ' ' + cy + ')');
      g.dataset.slot = String(i);
      g.dataset.state = 'hidden';
      g.innerHTML = slotFaceDownSvg();
      wheelSvg.appendChild(g);
      state.slotEls.push(g);
    }

    // 轮毂
    const hub = document.createElementNS(SVG_NS, 'g');
    hub.innerHTML =
      '<circle cx="130" cy="130" r="24" fill="#fff" stroke="#1a1a1a" stroke-width="3"/>' +
      '<circle cx="130" cy="130" r="9" fill="none" stroke="#e56b8a" stroke-width="2.4"/>' +
      '<path d="M124 128 Q130 120 136 128 Q130 136 124 128 Z" fill="#ffd9e2" stroke="#1a1a1a" stroke-width="1.5" stroke-linejoin="round"/>';
    wheelSvg.appendChild(hub);
  }

  function slotFaceDownSvg() {
    return '<circle r="15" fill="#fff" stroke="#1a1a1a" stroke-width="2.2"/>' +
      '<circle r="15" fill="none" stroke="#ffe9a8" stroke-width="2" stroke-dasharray="3 4"/>' +
      '<path d="M-5 -2 Q-6 -8 0 -8 Q6 -8 6 -2 Q6 3 0 3 Q-3 3 -4 6" fill="none" stroke="#d8b26a" stroke-width="1.8" stroke-linecap="round"/>';
  }

  function slotLiveSvg() {
    return '<path d="M0 -13 C 8 -13 12 -6 12 1 C 12 8 7 13 0 13 C -7 13 -12 8 -12 1 C -12 -6 -8 -13 0 -13 Z" ' +
      'fill="url(#creamGrad)" stroke="#1a1a1a" stroke-width="2" stroke-linejoin="round"/>' +
      '<ellipse cx="-4" cy="-6" rx="2.6" ry="1.8" fill="#fff" transform="rotate(-20 -4 -6)"/>';
  }

  function slotBlankSvg() {
    return '<circle r="11" fill="#fff" stroke="#9a9a9a" stroke-width="2"/>' +
      '<path d="M-5 -4 Q-4 -7 -1 -7 Q2 -7 3 -4" fill="none" stroke="#d8cfc2" stroke-width="1.8" stroke-linecap="round"/>';
  }

  function revealSlot(i, type, extra) {
    const g = state.slotEls[i];
    if (!g) return;
    g.dataset.state = type + (extra ? ' ' + extra : '');
    g.classList.add('revealed', type);
    if (extra) g.classList.add(extra);
    g.innerHTML = type === 'live' ? slotLiveSvg() : slotBlankSvg();
  }

  /** 转盘转动：落到指定格子（正对指针），动画结束后回调 */
  function spinTo(slotIndex, cb, duration) {
    GC.playSfx('spin'); // 转盘转动音
    const N = CONFIG.SHELLS_PER_ROUND;
    const step = 360 / N;
    const gen = state.gen;
    const desired = (((-slotIndex * step) % 360) + 360) % 360;
    const currentMod = ((state.wheelRot % 360) + 360) % 360;
    const add = ((desired - currentMod) + 360) % 360;
    state.wheelRot += 360 * 3 + add; // 至少转满 3 圈
    wheel.style.transition = 'transform ' + (duration || CONFIG.ANIMATION_MS.spin) + 'ms cubic-bezier(0.12, 0.72, 0.1, 1)';
    wheel.style.transform = 'rotate(' + state.wheelRot + 'deg)';
    setTimeout(function () {
      if (state.gen !== gen) return;
      cb();
    }, (duration || CONFIG.ANIMATION_MS.spin) + 80);
  }

  /* ================= 渲染 ================= */
  function render() {
    if (!state) return;
    const roundShow = Math.min(state.round, CONFIG.TOTAL_ROUNDS);
    roundNum.textContent = roundShow;
    overtimeBadge.hidden = !state.overtime;
    liveCount.textContent = state.liveLeft;
    blankCount.textContent = state.blankLeft;

    chamberDots.innerHTML = '';
    for (let i = 0; i < state.shells.length; i++) {
      const d = document.createElement('i');
      if (i < state.shellIndex) d.className = 'fired';
      chamberDots.appendChild(d);
    }

    renderPips(playerPips, state.cream.player, playerHp);
    renderPips(earlPips, state.cream.earl, earlHp);
    playerBoost.hidden = state.boost.player === 0;
    earlBoost.hidden = state.boost.earl === 0;
    renderItems();
  }

  function renderPips(box, cream, hpEl) {
    box.innerHTML = '';
    for (let i = 0; i < CONFIG.MAX_CREAM; i++) {
      const pip = document.createElement('div');
      pip.className = 'hud-pip' + (i < cream ? ' filled' : '');
      box.appendChild(pip);
    }
    hpEl.textContent = '体力 ' + (CONFIG.MAX_CREAM - cream) + '/' + CONFIG.MAX_CREAM;
  }

  function renderItems() {
    itemSlots.innerHTML = '';
    const items = state ? state.items.player : [];
    const counts = {};
    items.forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
    const ids = Object.keys(counts);
    if (!ids.length) {
      const empty = document.createElement('div');
      empty.className = 'item-empty';
      empty.textContent = '＋';
      itemSlots.appendChild(empty);
      return;
    }
    ids.forEach(function (id) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item-btn' + (id === 'specialdrink' ? ' special' : '');
      btn.dataset.item = id;
      btn.title = ITEMS[id].name + '：' + ITEMS[id].desc;
      btn.innerHTML = itemIcon(id) + '<span class="item-name">' + ITEMS[id].name + '</span>' +
        (counts[id] > 1 ? '<span class="item-tag">×' + counts[id] + '</span>' : '');
      if (!canUseItem(id)) btn.disabled = true;
      itemSlots.appendChild(btn);
    });
  }

  /* ================= 伯爵行动播报 ================= */
  function broadcastEarl(msg, iconId) {
    if (!state || state.gameOver) return;
    const icon = iconId ? '<span class="bcast-icon">' + itemIcon(iconId) + '</span>' : '';
    earlBroadcastText.innerHTML = icon + msg;
    earlBroadcast.hidden = false;
    const body = document.getElementById('earlBroadcastBody');
    body.classList.remove('pop');
    void body.offsetWidth;
    body.classList.add('pop');
  }

  function showRoundFlash() {
    const el = document.createElement('div');
    el.className = 'round-flash' + (state.overtime ? ' overtime' : '');
    const title = state.overtime
      ? '加时赛！转盘子弹密度提升'
      : '第 ' + Math.min(state.round, CONFIG.TOTAL_ROUNDS) + ' / ' + CONFIG.TOTAL_ROUNDS + ' 轮 · 装填完成';
    el.innerHTML = title +
      '<small>实弹 ' + state.liveLeft + ' 发 · 空弹 ' + state.blankLeft + ' 发 · 顺序未知</small>';
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1850);

    const names = state.items.player.map(function (id) { return ITEMS[id].name; });
    if (names.length) {
      setTimeout(function () {
        GC.toast('背包新增：' + names.join('、'), 'good');
      }, 1100);
    }
  }

  /* ================= 回合管理 ================= */
  function setTurn(who) {
    if (!state || state.gameOver) return;
    const prev = state.turn;
    state.turn = who;
    if (who !== prev) {
      state.blankChain = 0;
      GC.playSfx('turn'); // 回合切换提示音
    }
    busy = false;
    actionBar.classList.add('disabled');
    shootOppBtn.classList.remove('ready');
    shootSelfBtn.classList.remove('ready');
    render();

    if (who === 'player') {
      earlBroadcast.hidden = true; // 玩家回合清空伯爵播报
      turnInfo.textContent = '你的回合';
      turnInfo.classList.remove('earl-turn');
      if (state.cuffed === 'player') {
        state.cuffed = null;
        busy = true;
        turnInfo.textContent = '被甜甜圈困住，跳过';
        GC.toast('你被甜甜圈困住，跳过了回合！', 'bad');
        const gen = state.gen;
        setTimeout(function () { if (state.gen === gen) setTurn('earl'); }, 900);
        return;
      }
      actionBar.classList.remove('disabled');
      shootOppBtn.classList.add('ready');
      shootSelfBtn.classList.add('ready');
      wheelHint.textContent = '点击下方按钮，让转盘转动';
    } else {
      turnInfo.textContent = '奶油伯爵的回合';
      turnInfo.classList.add('earl-turn');
      if (state.cuffed === 'earl') {
        state.cuffed = null;
        busy = true;
        turnInfo.textContent = '被甜甜圈困住，跳过';
        broadcastEarl('伯爵被甜甜圈困住，无法行动！');
        GC.toast('奶油伯爵被甜甜圈困住，跳过了回合！', 'good');
        const gen = state.gen;
        setTimeout(function () { if (state.gen === gen) setTurn('player'); }, 900);
        return;
      }
      wheelHint.textContent = '奶油伯爵正在瞄准…';
      setTimeout(earlAct, CONFIG.ANIMATION_MS.turn);
    }
  }

  /* ================= 玩家射击 ================= */
  function onShoot(target) {
    if (!state || busy || state.gameOver || state.turn !== 'player') return;
    GC.playClick();
    fire(target);
  }

  /* ================= 道具（玩家） ================= */
  function hasItem(who, id) {
    return state && state.items[who].indexOf(id) !== -1;
  }

  function canUseItem(id) {
    if (!state || state.gameOver || busy || state.turn !== 'player') return false;
    if (!hasItem('player', id)) return false;
    switch (id) {
      case 'magnifier':    return remaining() > 0 && state.peek.player === null;
      case 'donut':        return !state.cuffed; // 不可叠加禁锢
      case 'sweetdrink':   return state.cream.player > 0;
      case 'specialdrink': return state.cream.player > 0;
      case 'marshmallow':  return remaining() > 0;
      case 'milkcandy':    return state.boost.player === 0;
    }
    return false;
  }

  function onItemUse(id) {
    if (!canUseItem(id)) return;
    GC.playClick();
    const result = applyItem('player', id);
    if (result !== 'roundEnd') render();
  }

  /** 使用道具；返回 'ok' 或 'roundEnd'（棉花糖跳完最后一格，直接进入下一轮） */
  function applyItem(who, id) {
    GC.playSfx('item'); // 使用道具触发音
    const isPlayer = who === 'player';
    const idx = state.items[who].indexOf(id);
    if (idx !== -1) state.items[who].splice(idx, 1);

    if (id === 'magnifier') {
      state.peek[who] = state.shells[state.shellIndex];
      revealSlot(state.shellIndex, state.peek[who] ? 'live' : 'blank');
      if (isPlayer) {
        GC.toast('放大镜确认：当前格是' + (state.peek.player ? '实弹' : '空弹') + '！', 'good');
        wheelHint.textContent = state.peek.player ? '当前格：实弹！' : '当前格：空弹';
      } else {
        GC.toast('奶油伯爵拿起放大镜，观察转盘…', 'bad');
      }
    } else if (id === 'donut') {
      state.cuffed = isPlayer ? 'earl' : 'player';
      GC.toast(isPlayer ? '甜甜圈困住了奶油伯爵！下一回合被跳过' : '奶油伯爵给你喂了甜甜圈！你下一回合被跳过', isPlayer ? 'good' : 'bad');
    } else if (id === 'sweetdrink' || id === 'specialdrink') {
      const heal = id === 'specialdrink' ? 2 : 1;
      state.cream[who] = Math.max(0, state.cream[who] - heal);
      GC.toast(
        isPlayer
          ? (id === 'specialdrink' ? '车儿特制小甜水超级好喝！恢复2点体力！' : '小甜水真好喝～恢复1点体力！')
          : (id === 'specialdrink' ? '伯爵喝掉了特制小甜水，恢复体力' : '伯爵喝掉小甜水，恢复体力'),
        'good'
      );
    } else if (id === 'marshmallow') {
      const shell = state.shells[state.shellIndex];
      revealSlot(state.shellIndex, shell ? 'live' : 'blank', 'skipped');
      state.shellIndex++;
      state.peek = { player: null, earl: null };
      GC.toast(isPlayer ? '棉花糖黏住了转盘，跳过当前格！' : '伯爵用棉花糖黏住转盘，跳过了当前格', 'good');
      if (state.shellIndex >= state.shells.length) {
        state.round++;
        const gen = state.gen;
        setTimeout(function () { if (state.gen === gen) newRound(); }, CONFIG.ANIMATION_MS.turn);
        return 'roundEnd';
      }
      updateCounts();
      render();
      busy = true;
      const gen = state.gen;
      spinTo(state.shellIndex, function () {
        if (state.gen !== gen) return;
        busy = false;
        render();
      }, CONFIG.ANIMATION_MS.marshmallowSpin);
    } else if (id === 'milkcandy') {
      state.boost[who] = CONFIG.MILK_CANDY_DAMAGE - 1;
      GC.toast(isPlayer ? '奶糖加持！下次实弹命中造成2层奶油伤害' : '伯爵给奶油弹加了奶糖，伤害提升', 'good');
    }
    render();
    return 'ok';
  }

  /* ================= 伯爵 AI ================= */
  function remaining() { return state.shells.length - state.shellIndex; }
  function probLive() {
    const rem = remaining();
    return rem > 0 ? state.liveLeft / rem : 0;
  }

  function planEarl() {
    const items = state.items.earl;
    const p = probLive();
    const rem = remaining();
    const use = [];
    const has = function (id) { return items.indexOf(id) !== -1; };

    // 1) 血量危险 → 先喝甜水保命
    if (state.cream.earl >= CONFIG.MAX_CREAM - 2) {
      if (has('specialdrink')) use.push('specialdrink');
      else if (has('sweetdrink')) use.push('sweetdrink');
    }
    // 2) 获取关键信息
    if (state.peek.earl === null && rem >= 2 && has('magnifier')) use.push('magnifier');

    // 目标决策（基于已有信息 + 概率；若本次会用放大镜，则直接按窥视结果决策）
    let target;
    if (state.peek.earl !== null || use.indexOf('magnifier') !== -1) {
      const known = state.peek.earl !== null ? state.peek.earl : state.shells[state.shellIndex];
      target = known ? 'opp' : 'self';
    } else if (p >= CONFIG.AI.oppHigh) {
      target = 'opp';
    } else if (p >= CONFIG.AI.oppMid) {
      target = Math.random() < 0.7 ? 'opp' : 'self';
    } else if (p > CONFIG.AI.oppLow) {
      target = Math.random() < 0.4 ? 'opp' : 'self';
    } else {
      target = 'self';
    }
    // 残血博弈
    if (state.cream.earl >= CONFIG.MAX_CREAM - 1) target = 'opp';
    if (state.cream.player >= CONFIG.MAX_CREAM - 1 && p >= 0.4) target = 'opp';
    if (Math.random() < CONFIG.AI.randomChance) target = Math.random() < 0.5 ? 'opp' : 'self';

    // 本次计划会用放大镜且当前格是实弹 → 视为已知实弹
    const willKnowLive = state.peek.earl === true ||
      (use.indexOf('magnifier') !== -1 && state.shells[state.shellIndex]);

    // 3) 奶糖：射对方且概率不低
    if (has('milkcandy') && state.boost.earl === 0 && target === 'opp' &&
        (willKnowLive || p >= CONFIG.AI.milkThreshold)) {
      use.push('milkcandy');
    }
    // 4) 棉花糖：当前格大概率实弹且要射自己 → 跳格避险
    if (has('marshmallow') && rem >= 2 && target === 'self' &&
        (willKnowLive || p >= CONFIG.AI.marshmallowThreshold)) {
      use.push('marshmallow');
    }
    // 5) 甜甜圈：射对方前锁住玩家
    if (has('donut') && !state.cuffed && state.cream.player >= 1 && target === 'opp' &&
        (willKnowLive || p >= CONFIG.AI.donutThreshold)) {
      use.push('donut');
    }
    return { items: use, target: target };
  }

  function earlAct() {
    if (!state || state.gameOver || busy) return;
    busy = true;
    GC.playSfx('action'); // 对手行动提示音
    const gen = state.gen;
    const plan = planEarl();
    const itemMs = plan.items.length * 750;
    broadcastEarl('奶油伯爵正在思考…');
    plan.items.forEach(function (item, i) {
      setTimeout(function () {
        if (state.gen !== gen || state.gameOver) return;
        broadcastEarl('使用道具：' + ITEMS[item].name, item);
        if (applyItem('earl', item) === 'roundEnd') return;
      }, 600 + i * 750);
    });
    setTimeout(function () {
      if (state.gen !== gen || state.gameOver) return;
      broadcastEarl(plan.target === 'opp' ? '伯爵选择瞄准：你' : '伯爵选择瞄准：自己');
      fire(plan.target);
    }, 600 + itemMs + 150);
  }

  /* ================= 转盘转动与结算 ================= */
  function fire(target) {
    const shooter = state.turn;
    const isPlayer = shooter === 'player';
    const shell = state.shells[state.shellIndex];
    const victim = target === 'self' ? shooter : (isPlayer ? 'earl' : 'player');

    busy = true;
    actionBar.classList.add('disabled');
    shootOppBtn.classList.remove('ready');
    shootSelfBtn.classList.remove('ready');
    wheelHint.textContent = '转盘转动中…';

    spinTo(state.shellIndex, function () {
      if (!isPlayer) {
        broadcastEarl(shell ? '转盘停住：实弹！' : '转盘停住：空泡弹～');
      }
      revealSlot(state.shellIndex, shell ? 'live' : 'blank', 'fired');
      setTimeout(function () {
        resolveFire(shell, target, isPlayer, victim);
      }, 520);
    });
  }

  function resolveFire(shell, target, isPlayer, victim) {
    if (shell) {
      GC.playSfx('hit'); // 奶油命中音
      const dmg = 1 + state.boost[isPlayer ? 'player' : 'earl'];
      state.boost[isPlayer ? 'player' : 'earl'] = 0;
      state.cream[victim] = Math.min(CONFIG.MAX_CREAM, state.cream[victim] + dmg);
      applyCreamSpots(victim, dmg);
      shakeFighter(victim);
      showShotResult(dmg > 1 ? '奶油弹！重击命中！' : '奶油弹！命中！', 'cream');
      GC.toast(
        victim === 'player'
          ? '你被糊了' + dmg + '层奶油，掉' + dmg + '点体力！'
          : '命中！伯爵被糊了' + dmg + '层奶油！',
        'good'
      );
      if (!isPlayer) {
        broadcastEarl(
          victim === 'player'
            ? '命中！你被糊了' + dmg + '层奶油（体力 -' + dmg + '）'
            : '伯爵糊了自己一脸奶油（体力 -' + dmg + '）'
        );
      }
      state.blankChain = 0;
    } else {
      GC.playSfx('blank'); // 空泡弹反馈音
      showShotResult('空泡弹～什么都没发生', 'blank');
      if (!isPlayer) broadcastEarl('空泡弹，什么都没发生');
      state.blankChain = target === 'self' ? state.blankChain + 1 : 0;
    }

    state.shellIndex++;
    state.peek = { player: null, earl: null };
    updateCounts();

    if (checkEnd()) return;
    render();

    let next = state.turn;
    if (target === 'opp' || shell) {
      next = isPlayer ? 'earl' : 'player';
    } else if (state.blankChain > CONFIG.BLANK_CHAIN_LIMIT) {
      next = isPlayer ? 'earl' : 'player';
      state.blankChain = 0;
      GC.toast('连续空弹次数用尽，回合移交对手！', 'bad');
    }

    if (state.shellIndex >= state.shells.length) {
      state.round++;
      const gen = state.gen;
      setTimeout(function () { if (state.gen === gen) newRound(); }, CONFIG.ANIMATION_MS.turn);
      return;
    }
    const gen = state.gen;
    setTimeout(function () { if (state.gen === gen) setTurn(next); }, CONFIG.ANIMATION_MS.turn);
  }

  function checkEnd() {
    if (state.cream.player >= CONFIG.MAX_CREAM) { onLose(); return true; }
    if (state.cream.earl >= CONFIG.MAX_CREAM) { onWin(); return true; }
    return false;
  }

  function showShotResult(text, cls) {
    const el = document.createElement('div');
    el.className = 'shot-result ' + cls;
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }

  function applyCreamSpots(who, count) {
    const zone = who === 'player' ? playerZone : earlZone;
    const spots = zone.querySelector('.cream-spots');
    for (let i = 0; i < count; i++) {
      const spot = document.createElement('div');
      spot.className = 'cream-spot';
      spot.style.left = (16 + Math.random() * 58) + '%';
      spot.style.top = (16 + Math.random() * 54) + '%';
      spots.appendChild(spot);
    }
    setTimeout(function () {
      Array.prototype.slice.call(spots.children).slice(0, count).forEach(function (el) { el.remove(); });
    }, 6000);
  }

  function shakeFighter(who) {
    const zone = who === 'player' ? playerZone : earlZone;
    zone.classList.remove('hit');
    void zone.offsetWidth;
    zone.classList.add('hit');
  }

  /* ================= 胜负 ================= */
  function onWin() {
    state.gameOver = true;
    busy = true;
    actionBar.classList.add('disabled');
    GC.showDialogue(DIALOGUES.win, function () {
      GC.addFragment('seal_roulette'); // 封印信物仅首次获得
      GC.goToPage('../../hall.html', false);
    });
  }

  function onLose() {
    state.gameOver = true;
    busy = true;
    actionBar.classList.add('disabled');
    GC.showDialogue(DIALOGUES.lose, function () {
      GC.confirmDialog({
        title: '奶油糊脸了！',
        desc: '伯爵赢下了这一局，要不要再挑战一次？',
        confirmText: '再来一局',
        cancelText: '返回大厅',
        onConfirm: function () { startGame(); },
        onCancel: function () { GC.goToPage('../../hall.html', false); }
      });
    });
  }

  /* ================= 规则说明面板 ================= */
  function showRulesPanel(onStart) {
    const mask = document.createElement('div');
    mask.className = 'gc-modal-mask rules-mask';
    const modal = document.createElement('div');
    modal.className = 'gc-modal rules-panel';
    modal.innerHTML =
      '<h3>' + wheelIconSvg() + '<span>奶油转盘对局规则</span></h3>' +
      '<p class="rules-sub">转盘每回合转动，选中实弹会喷射奶油；双方初始 5 点体力，先堆满 5 层奶油的一方落败。</p>' +
      '<ol>' +
      '<li>转盘格子分为<b>实弹</b>与<b>空弹</b>，界面实时展示剩余数量；</li>' +
      '<li>轮到你时，选择<b>瞄准自己</b>或<b>瞄准对手</b>，选定后转盘启动转动；</li>' +
      '<li>射自己转出空弹，<b>保留你的行动回合</b>（连续空弹最多 2 次）；</li>' +
      '<li>对局上限 5 回合；5 回合平局进入<b>加时赛</b>，转盘子弹密度提升；</li>' +
      '<li>每回合开局发放道具，道具<b>跨回合继承</b>，可积攒择机使用。</li>' +
      '</ol>' +
      '<div class="rules-section-title">道具图鉴</div>' +
      '<div class="rules-items">' + itemLegendHtml() + '</div>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gc-btn primary rules-start';
    btn.textContent = onStart ? '开始游戏' : '我知道了';
    modal.appendChild(btn);
    mask.appendChild(modal);
    document.body.appendChild(mask);

    btn.addEventListener('click', function () {
      GC.playClick();
      mask.remove();
      if (onStart) onStart();
    });
    mask.addEventListener('click', function (e) {
      if (e.target === mask && !onStart) {
        GC.playClick();
        mask.remove();
      }
    });
  }

  /** 规则面板标题的小转盘手绘图标 */
  function wheelIconSvg() {
    return '<svg class="rules-wheel-icon" viewBox="0 0 32 32" fill="none">' +
      '<circle cx="16" cy="16" r="11.5" fill="#fff" stroke="#1a1a1a" stroke-width="2"/>' +
      '<circle cx="16" cy="16" r="3.6" fill="#fff" stroke="#1a1a1a" stroke-width="1.6"/>' +
      '<path d="M16 4.5 V8 M16 24 V27.5 M4.5 16 H8 M24 16 H27.5" stroke="#1a1a1a" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M16 11.5 C13.4 11.5 12 13.2 12 15.4 C12 17.7 13.4 19.4 16 19.4 C18.6 19.4 20 17.7 20 15.4 C20 13.2 18.6 11.5 16 11.5 Z" fill="#ffd9e2" stroke="#1a1a1a" stroke-width="1.4"/>' +
      '</svg>';
  }

  /** 规则面板道具图鉴：图标 + 名称 + 说明 */
  function itemLegendHtml() {
    return Object.keys(ITEMS).map(function (id) {
      return '<div class="rules-item">' +
        '<div class="rules-item-icon">' + itemIcon(id) + '</div>' +
        '<div class="rules-item-info">' +
        '<div class="rules-item-name">' + ITEMS[id].name + '</div>' +
        '<div class="rules-item-desc">' + ITEMS[id].desc + '</div>' +
        '</div>' +
        '</div>';
    }).join('');
  }

  /* ================= 道具线条图标（甜食元素 · 纯 SVG） ================= */
  function itemIcon(id) {
    const ink = '#1a1a1a';
    switch (id) {
      case 'magnifier':
        return '<svg viewBox="0 0 32 32" fill="none">' +
          '<circle cx="13" cy="13" r="8.5" fill="#eaf4ff" stroke="' + ink + '" stroke-width="2.4"/>' +
          '<path d="M19.5 19.5 L28 28" stroke="' + ink + '" stroke-width="2.8" stroke-linecap="round"/>' +
          '</svg>';
      case 'donut':
        return '<svg viewBox="0 0 32 32" fill="none">' +
          '<circle cx="16" cy="17" r="10.5" fill="#ffe3b8" stroke="' + ink + '" stroke-width="2.2"/>' +
          '<circle cx="16" cy="17" r="4" fill="#fff" stroke="' + ink + '" stroke-width="2"/>' +
          '<path d="M10 10 L12 7 M16 7 L17 4 M22 9 L24 7 M21 14 L25 14" stroke="#e56b8a" stroke-width="1.8" stroke-linecap="round"/>' +
          '<path d="M7 15 L5 12" stroke="#4a90e2" stroke-width="1.8" stroke-linecap="round"/>' +
          '</svg>';
      case 'sweetdrink':
        return '<svg viewBox="0 0 32 32" fill="none">' +
          '<rect x="10" y="12" width="12" height="15" rx="3" fill="#eafff3" stroke="' + ink + '" stroke-width="2.2"/>' +
          '<path d="M13 12 V8 H19 V12" stroke="' + ink + '" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M19 5 L21 9" stroke="' + ink + '" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M12 19 Q14 21 16 19 Q18 17 20 19" stroke="#16a085" stroke-width="1.8" stroke-linecap="round" fill="none"/>' +
          '</svg>';
      case 'specialdrink':
        return '<svg viewBox="0 0 32 32" fill="none">' +
          '<rect x="8" y="11" width="16" height="16" rx="4" fill="#ffe4ec" stroke="' + ink + '" stroke-width="2.2"/>' +
          '<path d="M11 11 V7 H21 V11" stroke="' + ink + '" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M21 3 L22.5 6.5 L26 8 L22.5 9.5 L21 13 L19.5 9.5 L16 8 L19.5 6.5 Z" fill="#ffe9a8" stroke="' + ink + '" stroke-width="1.4" stroke-linejoin="round"/>' +
          '<path d="M12 20 Q14 22 16 20 Q18 18 20 20" stroke="#e56b8a" stroke-width="1.8" stroke-linecap="round" fill="none"/>' +
          '</svg>';
      case 'marshmallow':
        return '<svg viewBox="0 0 32 32" fill="none">' +
          '<rect x="8" y="11" width="16" height="15" rx="6" fill="#fff0f4" stroke="' + ink + '" stroke-width="2.2"/>' +
          '<path d="M16 5 C13 1 10 3 11 7 C13 7 13 9 16 9 C19 9 19 7 21 7 C22 3 19 1 16 5 Z" fill="#fff0f4" stroke="' + ink + '" stroke-width="1.8"/>' +
          '<path d="M12 17 Q14 20 16 17 Q18 14 20 17" stroke="#ffb6c1" stroke-width="2" stroke-linecap="round" fill="none"/>' +
          '</svg>';
      case 'milkcandy':
        return '<svg viewBox="0 0 32 32" fill="none">' +
          '<circle cx="16" cy="16" r="11" fill="#f3eeff" stroke="' + ink + '" stroke-width="2.2"/>' +
          '<path d="M8 18 Q12 21 16 18 Q20 15 24 18" fill="none" stroke="#9b59b6" stroke-width="2" stroke-linecap="round"/>' +
          '<path d="M16 9 C13 11 13 14 16 15 C19 14 19 11 16 9 Z" fill="#fff" stroke="' + ink + '" stroke-width="1.5" stroke-linejoin="round"/>' +
          '</svg>';
    }
    return '';
  }

  /* ================= 自动化测试钩子（仅 URL 带 qa=1 时启用，正常游玩不暴露） ================= */
  function installQAHook() {
    if ((location.search || '').indexOf('qa=1') === -1) return;
    window.__R = {
      state: function () { return state; },
      busy: function () { return busy; },
      reset: function (opts) {
        opts = opts || {};
        state.gen++; // 作废旧一轮的残留计时器
        state.round = opts.round || 1;
        state.shells = (opts.shells || []).slice();
        state.shellIndex = 0;
        state.cream.player = opts.pCream || 0;
        state.cream.earl = opts.eCream || 0;
        state.items.player = (opts.pItems || []).slice();
        state.items.earl = (opts.eItems || []).slice();
        state.peek = { player: null, earl: null };
        state.boost = { player: 0, earl: 0 };
        state.cuffed = null;
        state.blankChain = 0;
        state.overtime = false;
        state.gameOver = false;
        state.turn = 'player';
        busy = false;
        actionBar.classList.add('disabled');
        updateCounts();
        buildWheel();
        render();
        turnInfo.textContent = '你的回合';
        turnInfo.classList.remove('earl-turn');
        actionBar.classList.remove('disabled');
        shootOppBtn.classList.add('ready');
        shootSelfBtn.classList.add('ready');
      },
      setShells: function (arr, index) {
        state.shells = arr.slice();
        state.shellIndex = index || 0;
        state.peek = { player: null, earl: null };
        updateCounts();
        buildWheel();
        render();
      },
      setItems: function (p, e) {
        state.items.player = (p || []).slice();
        state.items.earl = (e || []).slice();
        render();
      },
      setCream: function (p, e) {
        state.cream.player = p;
        state.cream.earl = e;
        render();
      },
      setRound: function (n) { state.round = n; },
      setCuffed: function (who) { state.cuffed = who || null; },
      setConfig: function (k, v) { CONFIG[k] = v; },
      newRound: newRound
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

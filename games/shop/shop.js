/* ============================================================
   shop.js - 蔬菜果汁店（模拟经营，与小小农场联动）
   规则：读取全局农场仓库；客人随机点单，做对上菜得金币并扣食材，
         做错扣口碑；食材不足可用基础果汁替代（收益减半）；
         累计营业额达到 TARGET_GOLD 通关，口碑归零失败。
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- CONFIG：所有数值集中在此，改这里即可调整时长/难度 ---------------- */
  const CONFIG = {
    // 通关目标营业额（越大单局越久，默认 800 金，约 6-7 分钟）
    TARGET_GOLD: 800,
    // 初始口碑（扣完失败）
    REPUTATION: 5,
    // 客人到达间隔（毫秒）
    GUEST_INTERVAL_MS: 12000,
    // 同时最多等待的客人
    MAX_GUESTS: 3,
    // 菜单按营业时间（秒）逐级解锁，后期菜单更丰富
    MENU_TIERS: [
      { time: 0, items: ['strawberry_juice'] },
      { time: 90, items: ['strawberry_juice', 'carrot_juice'] },
      { time: 180, items: ['strawberry_juice', 'carrot_juice', 'flower_tea'] },
      { time: 270, items: ['strawberry_juice', 'carrot_juice', 'flower_tea', 'mixed_juice'] }
    ],
    // 饮品配方：{ name 名称, icon 图标, price 售价, cost 食材消耗 }
    RECIPES: {
      strawberry_juice: { name: '草莓汁', icon: '🍓', price: 35, cost: { strawberry: 2 } },
      carrot_juice: { name: '胡萝卜汁', icon: '🥕', price: 35, cost: { carrot: 2 } },
      flower_tea: { name: '花茶', icon: '✿', price: 40, cost: { flower: 2 } },
      mixed_juice: { name: '综合果汁', icon: '🍹', price: 60, cost: { strawberry: 1, carrot: 1 } }
    },
    // 基础果汁：无需库存，收益减半（15 金）
    BASIC_JUICE_PRICE: 15
  };

  /* ---------------- 剧情配置 ---------------- */
  const CAT = { role: 'npc', name: '喵店长', color: '#e67e22' };
  const DIALOGUES = {
    intro: [
      { ...CAT, text: '我的店正好缺个帮手' },
      { ...CAT, text: '赚到 ' + CONFIG.TARGET_GOLD + ' 金币的营业额，经营徽章碎片就给你' }
    ],
    win: [
      { ...CAT, text: '干得漂亮！账目清清楚楚' },
      { ...CAT, text: '经营徽章碎片，归你了！' }
    ],
    lose: [
      { ...CAT, text: '哎…客人都被气跑了' },
      { ...CAT, text: '重新开张再试试？' }
    ]
  };

  const GC = window.GameCommon;
  const $ = (s) => document.querySelector(s);

  let gold = 0;
  let reputation = CONFIG.REPUTATION;
  let startTime = 0;
  let guests = [];
  let spawnTimer = null;
  let clockTimer = null;
  let ended = false;

  const guestZone = $('#guestZone');
  const menuList = $('#menuList');
  const makeButtons = $('#makeButtons');

  /* ---------------- 初始化 ---------------- */
  function init() {
    GC.initPage({ back: true });
    $('#targetGold').textContent = CONFIG.TARGET_GOLD;
    $('#basicJuiceBtn').addEventListener('click', serveBasic);
    startTime = Date.now();
    renderMenu();
    renderMakeBar();
    updateHud();
    clockTimer = setInterval(updateClock, 500);
    spawnTimer = setInterval(trySpawnGuest, CONFIG.GUEST_INTERVAL_MS);
    // 开局马上来一位客人
    setTimeout(trySpawnGuest, 1500);
    GC.showDialogue(DIALOGUES.intro);
  }

  /* ---------------- 菜单解锁 ---------------- */
  function unlockedMenu() {
    const t = (Date.now() - startTime) / 1000;
    let items = [];
    CONFIG.MENU_TIERS.forEach(function (tier) {
      if (t >= tier.time) items = tier.items;
    });
    return items;
  }

  function renderMenu() {
    const unlocked = unlockedMenu();
    menuList.innerHTML = '';
    Object.keys(CONFIG.RECIPES).forEach(function (key) {
      const r = CONFIG.RECIPES[key];
      const item = document.createElement('div');
      item.className = 'menu-item' + (unlocked.indexOf(key) === -1 ? ' locked-item' : '');
      item.innerHTML = '<span class="menu-icon">' + (unlocked.indexOf(key) === -1 ? '🔒' : r.icon) + '</span>' +
        '<span>' + r.name + '</span><span class="menu-price">' + r.price + '金</span>';
      menuList.appendChild(item);
    });
  }

  function renderMakeBar() {
    const unlocked = unlockedMenu();
    const inv = GC.getFarmData();
    makeButtons.innerHTML = '';
    unlocked.forEach(function (key) {
      const r = CONFIG.RECIPES[key];
      const btn = document.createElement('button');
      btn.className = 'make-btn';
      const canMake = canAfford(r.cost, inv);
      btn.disabled = !canMake;
      btn.classList.toggle('out', !canMake);
      btn.innerHTML = r.icon + ' ' + r.name + '（' + r.price + '金）' + (canMake ? '' : ' 食材不足');
      btn.addEventListener('click', function () {
        if (!canMake) {
          GC.toast('食材不足，试试基础果汁吧', 'bad');
          return;
        }
        serve(key);
      });
      makeButtons.appendChild(btn);
    });
  }

  function canAfford(cost, inv) {
    return Object.keys(cost).every(function (k) { return (inv[k] || 0) >= cost[k]; });
  }

  /* ---------------- 客人 ---------------- */
  function guestFaces() {
    return ['(◕ᴗ◕)', '(•‿•)', '(◠‿◠)', '(＾▽＾)', '(✧ω✧)'];
  }

  function trySpawnGuest() {
    if (ended || guests.length >= CONFIG.MAX_GUESTS) return;
    const unlocked = unlockedMenu();
    const order = unlocked[Math.floor(Math.random() * unlocked.length)];
    const guest = {
      id: 'g' + Date.now() + Math.floor(Math.random() * 999),
      order: order,
      face: guestFaces()[Math.floor(Math.random() * guestFaces().length)],
      el: null
    };
    guests.push(guest);
    renderGuests();
  }

  function renderGuests() {
    guestZone.innerHTML = '';
    guests.forEach(function (g) {
      const r = CONFIG.RECIPES[g.order];
      const el = document.createElement('div');
      el.className = 'guest';
      el.id = g.id;
      el.innerHTML = '<span class="guest-face">' + g.face + '</span>' +
        '<span class="guest-bubble">想要 <b>' + r.icon + ' ' + r.name + '</b><small>' + costText(r) + '</small></span>' +
        '<span class="guest-note">等单中</span>';
      g.el = el;
      guestZone.appendChild(el);
    });
  }

  function costText(r) {
    return Object.keys(r.cost).map(function (k) { return r.cost[k] + ' ' + k; }).join(' + ');
  }

  function removeGuest(g, cls, delay) {
    if (g.el) {
      g.el.classList.add(cls);
      setTimeout(function () {
        if (g.el) g.el.remove();
      }, 460);
    }
    setTimeout(function () {
      guests = guests.filter(function (x) { return x !== g; });
      renderGuests();
    }, delay || 500);
  }

  /* ---------------- 上菜 ---------------- */
  function serve(recipeKey) {
    if (ended) return;
    const active = guests[0];
    const r = CONFIG.RECIPES[recipeKey];
    if (!active) { GC.toast('还没有客人，稍等一下～'); return; }

    if (active.order === recipeKey) {
      // 正确上菜：扣食材 + 得金币
      Object.keys(r.cost).forEach(function (k) { GC.updateFarmData(k, -r.cost[k]); });
      gainGold(r.price, active.el);
      active.el.querySelector('.guest-note').textContent = '满意！';
      active.el.classList.add('happy');
      $('#catShopkeeper').classList.add('happy');
      setTimeout(function () { $('#catShopkeeper').classList.remove('happy'); }, 700);
      removeGuest(active, 'leaving', 550);
    } else {
      // 上错：扣口碑
      reputation--;
      updateHud();
      active.el.querySelector('.guest-note').textContent = '气走了！';
      active.el.classList.add('sad');
      $('#catShopkeeper').classList.add('angry');
      setTimeout(function () { $('#catShopkeeper').classList.remove('angry'); }, 700);
      GC.toast('上错啦！口碑 -1', 'bad');
      GC.playClick();
      removeGuest(active, 'leaving', 550);
      if (reputation <= 0) { setTimeout(onLose, 700); return; }
    }
    renderMakeBar();
    renderMenu();
  }

  function serveBasic() {
    if (ended) return;
    const active = guests[0];
    if (!active) { GC.toast('还没有客人，稍等一下～'); return; }
    gainGold(CONFIG.BASIC_JUICE_PRICE, active.el);
    active.el.querySelector('.guest-note').textContent = '凑合吧';
    active.el.classList.add('happy');
    removeGuest(active, 'leaving', 550);
  }

  function gainGold(amount, el) {
    gold += amount;
    updateHud();
    GC.playWin();
    if (el) {
      const f = document.createElement('div');
      f.className = 'gold-float';
      f.textContent = '+' + amount;
      const rect = el.getBoundingClientRect();
      f.style.left = (rect.left + rect.width / 2 - 14) + 'px';
      f.style.top = (rect.top - 8) + 'px';
      document.body.appendChild(f);
      setTimeout(function () { f.remove(); }, 1000);
    }
    if (gold >= CONFIG.TARGET_GOLD) { setTimeout(onWin, 700); }
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    $('#goldEl').textContent = gold;
    $('#reputationEl').textContent = '❤'.repeat(Math.max(0, reputation)) + '🖤'.repeat(Math.max(0, CONFIG.REPUTATION - reputation));
  }
  function updateClock() {
    const t = Math.floor((Date.now() - startTime) / 1000);
    const m = Math.floor(t / 60);
    const s = t % 60;
    $('#clockEl').textContent = m + ':' + (s < 10 ? '0' : '') + s;
    renderMenu();
    renderMakeBar();
  }

  /* ---------------- 胜负 ---------------- */
  function stopAll() {
    ended = true;
    clearInterval(spawnTimer);
    clearInterval(clockTimer);
  }

  function onWin() {
    stopAll();
    GC.showDialogue(DIALOGUES.win, function () {
      GC.addFragment('seal_shop');
      GC.goToPage('../../hall.html', false);
    });
  }

  function onLose() {
    stopAll();
    GC.showDialogue(DIALOGUES.lose, function () {
      GC.confirmDialog({
        title: '店铺倒闭了！',
        desc: '口碑归零，客人们都跑光啦。要重新开张吗？',
        confirmText: '重新开张',
        cancelText: '返回大厅',
        onConfirm: function () { location.reload(); },
        onCancel: function () { GC.goToPage('../../hall.html', false); }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

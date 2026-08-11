/* ============================================================
   hall.js - 走廊大厅
   功能：9 扇门状态渲染 / 碎片栏 / 门确认弹窗 / 首次解说 /
         史莱姆向导提示
   ============================================================ */
(function () {
  'use strict';

  const GC = window.GameCommon;
  const $ = (s) => document.querySelector(s);

  /* ---------------- 剧情配置（改文案不动逻辑） ---------------- */
  const DIALOGUES = {
    firstIntro: [
      { role: 'slime', text: '这里是游戏世界的走廊' },
      { role: 'slime', text: '每扇门后面都有一个小游戏和一位守关者' },
      { role: 'slime', text: '集齐8枚封印碎片，就能打开尽头的门，回到原来的世界啦' }
    ],
    tips: [
      { role: 'slime', text: '每一扇门后面都有一位守关者，赢下游戏就能拿到封印碎片！' },
      { role: 'slime', text: '碎片栏在左上角，集齐 8 枚就能打开尽头的门啦。' },
      { role: 'slime', text: '已经通关的门可以重玩，但碎片只有第一次才会给哦。' },
      { role: 'slime', text: '加油！我在这里等你回来～' }
    ]
  };

  /* ---------------- 门配置 ---------------- */
  const DOORS = [
    { id: 'seal_roulette',  title: '奶油轮盘赌', keeper: '奶油伯爵', page: 'games/roulette/index.html', entry: true },
    { id: 'seal_rhythm',    title: '节奏派对',   keeper: '节拍DJ',   page: 'games/rhythm/index.html' },
    { id: 'seal_farm',      title: '小小农场',   keeper: '农场婆婆', page: 'games/farm/index.html' },
    { id: 'seal_shop',      title: '果冻扑克店', keeper: '喵店长',   page: 'games/shop/index.html' },
    { id: 'seal_survivor',  title: '割草大作战', keeper: '大史莱姆王', page: 'games/survivor/index.html' },
    { id: 'seal_roguelike', title: '糖果屋肉鸽', keeper: '影子美美', page: 'games/roguelike/index.html' },
    { id: 'seal_parkour',   title: '横版闯关',   keeper: '糖果守护者', page: 'games/parkour/index.html' },
    { id: 'seal_vn',        title: '封印失窃之谜', keeper: '史莱姆美美', page: 'games/vn/index.html' }
  ];

  /* ---------------- 门 SVG 绘制 ---------------- */
  function doorSvg(locked, done) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 100 140');
    const color = locked ? '#b9b4ae' : (done ? '#9b59b6' : '#1a1a1a');
    const frame = document.createElementNS(ns, 'rect');
    frame.setAttribute('x', '10'); frame.setAttribute('y', '18');
    frame.setAttribute('width', '80'); frame.setAttribute('height', '116');
    frame.setAttribute('fill', locked ? '#e7e3dd' : '#fff');
    frame.setAttribute('stroke', color);
    frame.setAttribute('stroke-width', '3');
    const arch = document.createElementNS(ns, 'path');
    arch.setAttribute('d', 'M14 18 Q14 6 32 6 L68 6 Q86 6 86 18');
    arch.setAttribute('fill', 'none');
    arch.setAttribute('stroke', color);
    arch.setAttribute('stroke-width', '3');
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', 'M50 18 L50 134');
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', '2');
    const knob = document.createElementNS(ns, 'circle');
    knob.setAttribute('cx', '42'); knob.setAttribute('cy', '74'); knob.setAttribute('r', '4');
    knob.setAttribute('fill', locked ? '#b9b4ae' : '#1a1a1a');
    svg.appendChild(frame);
    svg.appendChild(arch);
    svg.appendChild(line);
    svg.appendChild(knob);
    if (locked) {
      const lock = document.createElementNS(ns, 'rect');
      lock.setAttribute('x', '40'); lock.setAttribute('y', '62');
      lock.setAttribute('width', '20'); lock.setAttribute('height', '15');
      lock.setAttribute('rx', '2');
      lock.setAttribute('fill', '#fff');
      lock.setAttribute('stroke', '#9a9a9a');
      lock.setAttribute('stroke-width', '2.5');
      const shackle = document.createElementNS(ns, 'path');
      shackle.setAttribute('d', 'M43 62 L43 54 Q43 47 50 47 Q57 47 57 54 L57 62');
      shackle.setAttribute('fill', 'none');
      shackle.setAttribute('stroke', '#9a9a9a');
      shackle.setAttribute('stroke-width', '2.5');
      svg.appendChild(shackle);
      svg.appendChild(lock);
    }
    return svg;
  }

  /* ---------------- 构建门 ---------------- */
  function buildDoor(meta, num, opts) {
    const door = document.createElement('div');
    door.className = 'door' + (opts.done ? ' done' : '') + (opts.locked ? ' locked' : '');
    const numEl = document.createElement('div');
    numEl.className = 'door-num';
    numEl.textContent = String(num);
    door.appendChild(numEl);
    door.appendChild(doorSvg(opts.locked, opts.done));
    const name = document.createElement('div');
    name.className = 'door-name';
    name.textContent = meta.title;
    door.appendChild(name);
    const chip = document.createElement('div');
    chip.className = 'door-chip';
    chip.textContent = opts.done ? '已通关' : (opts.locked ? '已封印' : '守关者：' + meta.keeper);
    door.appendChild(chip);
    if (opts.done && meta.glyph) {
      const sticker = document.createElement('div');
      sticker.className = 'door-sticker';
      sticker.textContent = meta.glyph;
      door.appendChild(sticker);
    }
    door.addEventListener('click', function () { onDoorClick(meta, opts, door); });
    return door;
  }

  /* ---------------- 门点击 ---------------- */
  function onDoorClick(meta, opts, doorEl) {
    GC.playClick();
    if (opts.locked) {
      const missing = 8 - GC.getAllFragments().length;
      doorEl.classList.remove('lock-bounce');
      void doorEl.offsetWidth;
      doorEl.classList.add('lock-bounce');
      GC.toast('还差 ' + missing + ' 枚封印碎片才能打开', 'bad');
      return;
    }
    if (meta.id === 'seal_final') {
      GC.confirmDialog({
        title: '最终之门',
        desc: '8 枚碎片已集齐，推开这扇门吧！',
        confirmText: '进入',
        cancelText: '再逛逛',
        onConfirm: function () { GC.goToPage('final.html', false); }
      });
      return;
    }
    const doneText = opts.done ? '（已通关，可重玩）' : '';
    GC.confirmDialog({
      title: meta.title + ' ' + doneText,
      desc: '守关者：' + meta.keeper + '。确认要进入这扇门吗？',
      confirmText: '进入',
      cancelText: '取消',
      onConfirm: function () { GC.goToPage(meta.page, false); }
    });
  }

  /* ---------------- 渲染 ---------------- */
  function renderDoors() {
    const leftCol = $('#doorColLeft');
    const rightCol = $('#doorColRight');
    const finalCol = $('#doorColFinal');
    leftCol.innerHTML = '';
    rightCol.innerHTML = '';
    finalCol.innerHTML = '';

    DOORS.forEach(function (meta, i) {
      const frag = GC.FRAGMENT_META.find(function (f) { return f.id === meta.id; });
      const done = GC.hasFragment(meta.id);
      const door = buildDoor(Object.assign({}, meta, { glyph: frag ? frag.glyph : '' }), i + 1, { done: done, locked: false });
      if (i < 4) leftCol.appendChild(door);
      else rightCol.appendChild(door);
    });

    // 第 9 扇：最终之门
    const unlocked = GC.checkAllUnlocked();
    const finalDoor = buildDoor(
      { id: 'seal_final', title: '最终之门', keeper: '未知', glyph: '★' },
      9,
      { done: false, locked: !unlocked }
    );
    if (unlocked) finalDoor.classList.add('unlocked-final');
    finalCol.appendChild(finalDoor);
  }

  function renderFragmentBar() {
    const slots = $('#fragmentSlots');
    slots.innerHTML = '';
    GC.FRAGMENT_META.forEach(function (f) {
      const el = document.createElement('div');
      el.className = 'gc-frag' + (GC.hasFragment(f.id) ? ' owned' : '');
      el.textContent = f.glyph;
      el.title = f.name;
      slots.appendChild(el);
    });
  }

  /* ---------------- 首次进入解说 ---------------- */
  function maybeFirstIntro() {
    const progress = GC.getStoryProgress();
    if (!progress.hallIntro) {
      GC.setStoryProgress('hallIntro');
      GC.showDialogue(DIALOGUES.firstIntro);
    }
  }

  /* ---------------- GM 调试菜单（Shift + ~ 开/关） ---------------- */
  let gmOpen = false;
  let gmMenu = null;

  function buildGmMenu() {
    const menu = document.createElement('div');
    menu.className = 'gm-menu';
    menu.id = 'gmMenu';
    menu.innerHTML = [
      '<div class="gm-menu-head">',
      '  <span class="gm-menu-title">GM 菜单</span>',
      '  <button class="gm-close" id="gmClose" aria-label="关闭 GM 菜单">×</button>',
      '</div>',
      '<p class="gm-menu-hint">Shift + ~ 开/关 · 点击关卡切换通关状态</p>',
      '<div class="gm-menu-list" id="gmMenuList"></div>',
      '<div class="gm-menu-actions">',
      '  <button class="gc-btn small" id="gmAllOn">全部通关</button>',
      '  <button class="gc-btn small" id="gmAllOff">全部清除</button>',
      '</div>'
    ].join('');
    document.body.appendChild(menu);

    menu.querySelector('#gmClose').addEventListener('click', function (e) {
      e.stopPropagation();
      closeGmMenu();
    });
    menu.querySelector('#gmAllOn').addEventListener('click', function (e) {
      e.stopPropagation();
      GC.FRAGMENT_META.forEach(function (f) { GC.setFragment(f.id, true); });
      refreshGmViews();
    });
    menu.querySelector('#gmAllOff').addEventListener('click', function (e) {
      e.stopPropagation();
      GC.FRAGMENT_META.forEach(function (f) { GC.setFragment(f.id, false); });
      refreshGmViews();
    });
    menu.addEventListener('click', function (e) { e.stopPropagation(); });
    return menu;
  }

  function renderGmRows() {
    const list = gmMenu.querySelector('#gmMenuList');
    list.innerHTML = '';
    DOORS.forEach(function (meta, i) {
      const done = GC.hasFragment(meta.id);
      const row = document.createElement('div');
      row.className = 'gm-row' + (done ? ' done' : '');
      row.dataset.id = meta.id;
      const name = document.createElement('span');
      name.className = 'gm-row-name';
      name.textContent = (i + 1) + '. ' + meta.title;
      const state = document.createElement('span');
      state.className = 'gm-row-state';
      state.textContent = done ? '已通关' : '未通关';
      row.appendChild(name);
      row.appendChild(state);
      row.addEventListener('click', function () {
        GC.setFragment(meta.id, !GC.hasFragment(meta.id));
        refreshGmViews();
      });
      list.appendChild(row);
    });
  }

  function refreshGmViews() {
    renderGmRows();
    renderDoors();
    renderFragmentBar();
  }

  function openGmMenu() {
    if (gmOpen) return;
    gmOpen = true;
    renderGmRows();
    gmMenu.classList.add('open');
  }

  function closeGmMenu() {
    if (!gmOpen) return;
    gmOpen = false;
    gmMenu.classList.remove('open');
  }

  function toggleGmMenu() {
    if (gmOpen) closeGmMenu();
    else openGmMenu();
  }

  function init() {
    GC.initPage({ back: false });
    renderFragmentBar();
    renderDoors();
    maybeFirstIntro();
    gmMenu = buildGmMenu();

    document.addEventListener('keydown', function (e) {
      if (e.code === 'Backquote' && e.shiftKey) {
        e.preventDefault();
        if (document.querySelector('.gc-modal-mask')) return; // 确认弹窗打开时不开启 GM
        toggleGmMenu();
        return;
      }
      if (e.key === 'Escape' && gmOpen) closeGmMenu();
    });
    document.addEventListener('pointerdown', function (e) {
      if (gmOpen && gmMenu && !gmMenu.contains(e.target)) closeGmMenu();
    });

    const guideBtn = $('#guideBtn');
    let tipIdx = 0;
    guideBtn.addEventListener('click', function () {
      GC.playClick();
      const line = DIALOGUES.tips[tipIdx % DIALOGUES.tips.length];
      tipIdx++;
      GC.showDialogue([line]);
    });

    const resetBtn = $('#resetBtn');
    resetBtn.addEventListener('click', function () {
      GC.playClick();
      GC.confirmDialog({
        title: '重置游戏',
        desc: '是否清空全部通关进度、封印碎片、关卡记录，回到游戏最开始史莱姆美美开场画面？',
        confirmText: '确认',
        cancelText: '取消',
        onConfirm: function () {
          GC.confirmDialog({
            title: '再次确认',
            desc: '真的要全部清空吗？清空后所有进度将无法恢复。',
            confirmText: '确认清空',
            cancelText: '取消',
            onConfirm: function () {
              GC.resetAllProgress();
              GC.goToPage('index.html', false);
            }
          });
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

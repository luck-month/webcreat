/* ============================================================
   final.js - 最终生日祝福页
   流程：8 枚碎片环绕封印 → 点击封印 → 碎片嵌入 + 紫光爆发
         → 大门打开 → 生日快乐 + 祝福文案 + 彩色礼花 + BGM
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- 配置：祝福文案在此修改 ---------------- */
  const CONFIG = {
    // 生日祝福文案（可替换为任意多行文本，支持换行）
    MESSAGE: '生日快乐,车儿!恭喜你满16岁了,这个网站是我为你准备的生日礼物之一。一开始我本来是想做成纸嫁衣那样的解密游戏，但后来听你说你想玩电脑上的单机游戏，就临时改主意，为你做了这个网站，这个网站上的小游戏都是我仿照的一些电脑上的经典单机游戏做的，希望这能让你开心~',
    // 礼花数量
    CONFETTI_COUNT: 70,
    // 礼花颜色（线条色系）
    COLORS: ['#4a90e2', '#ffb6c1', '#9b59b6', '#e0a800', '#6fae4f', '#e56b8a']
  };

  const GC = window.GameCommon;
  const $ = (s) => document.querySelector(s);

  let unsealed = false;

  /* ---------------- 碎片环绕 ---------------- */
  function buildFragments() {
    const box = $('#fragments');
    box.innerHTML = '';
    GC.FRAGMENT_META.forEach(function (f, i) {
      const el = document.createElement('div');
      el.className = 'orbit-frag';
      el.textContent = f.glyph;
      el.title = f.name;
      el.style.setProperty('--dur', (14 + i * 1.7) + 's');
      el.style.setProperty('--delay', (-i * 1.9) + 's');
      box.appendChild(el);
    });
  }

  /* ---------------- 解封序列 ---------------- */
  function unseal() {
    if (unsealed) return;
    unsealed = true;
    const area = $('#sealArea');
    const hint = $('#clickHint');
    if (hint) hint.style.opacity = '0';
    GC.playClick();
    area.classList.add('unsealing');

    setTimeout(function () { // 碎片飞向门心
      area.classList.add('open');
      const burst = $('#lightBurst');
      burst.classList.add('show');
      GC.playWin();
    }, 900);

    setTimeout(function () { // 紫光爆发
      document.body.style.background = 'transparent';
    }, 1400);

    setTimeout(function () { // 展示祝福
      $('#birthdayMessage').textContent = CONFIG.MESSAGE;
      $('#wishText').classList.add('show');
      const backBtn = $('#finalBack');
      if (backBtn) backBtn.classList.add('show');
      launchConfetti();
    }, 2100);
  }

  /* ---------------- 礼花 ---------------- */
  function launchConfetti() {
    const layer = $('#confettiLayer');
    for (let i = 0; i < CONFIG.CONFETTI_COUNT; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      c.style.left = (Math.random() * 100) + '%';
      c.style.background = CONFIG.COLORS[Math.floor(Math.random() * CONFIG.COLORS.length)];
      c.style.setProperty('--dur', (2.4 + Math.random() * 2.2) + 's');
      c.style.setProperty('--delay', (Math.random() * 1.2) + 's');
      layer.appendChild(c);
    }
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    GC.initPage({ back: false });
    // 防御性兜底：最终结局页只能经由走廊的最终之门（集齐 8 枚封印碎片）进入
    if (GC.checkAllUnlocked && !GC.checkAllUnlocked()) {
      if (GC.toast) GC.toast('需要集齐8枚封印碎片，从走廊最终之门进入', 'bad');
      if (GC.goToPage) GC.goToPage('hall.html', false);
      return;
    }
    buildFragments();
    $('#sealArea').addEventListener('click', unseal);
    const backBtn = $('#finalBack');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        GC.playClick();
        if (GC.goToPage) GC.goToPage('hall.html', false);
        else window.location.href = 'hall.html';
      });
    }
    // 页面配乐由 common.js 自动播放 audio/birthdayfinal.mp3；
    // 若该文件缺失，common 会派发 gc-bgm-missing，这里用合成《生日快乐》兜底一次
    if (GC.startBirthdayBgm) {
      window.addEventListener('gc-bgm-missing', function () {
        GC.startBirthdayBgm();
      }, { once: true });
    }
    // 史莱姆鼓励台词
    GC.showDialogue([
      { role: 'slime', text: '8 枚封印碎片都在这里了！' },
      { role: 'slime', text: '点击那扇门上的封印，看看门后的惊喜吧！' }
    ]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

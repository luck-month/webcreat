/* ============================================================
   main.js - 首页专属逻辑
   流程：史莱姆滑入 → 5 句开场台词（走公共对话组件）→ 按钮淡入
         → 点击按钮消失 → 3 句故障台词（第2句同步启动漩涡特效）
         → 全部播完触发故障漩涡跳转至奶油轮盘赌
   ============================================================ */
(function () {
  'use strict';

  const GC = window.GameCommon;
  const $ = (sel) => document.querySelector(sel);

  const storyButton = $('#storyButton');
  const faceFeatures = $('#faceFeatures');
  const characterEntity = $('#characterEntity');

  const EXPRESSION = {
    SMILE: 'expression-smile',
    CURIOUS: 'expression-curious',
    CONFUSED: 'expression-confused',
    SURPRISED: 'expression-surprised',
    WORRIED: 'expression-worried',
    TERRIFIED: 'expression-terrified'
  };

  let clickable = false;
  let clicked = false;

  function setExpression(cls) {
    if (!faceFeatures) return;
    faceFeatures.classList.remove(
      EXPRESSION.SMILE, EXPRESSION.CURIOUS, EXPRESSION.CONFUSED,
      EXPRESSION.SURPRISED, EXPRESSION.WORRIED, EXPRESSION.TERRIFIED
    );
    if (cls) faceFeatures.classList.add(cls);
  }

  function enableButton() {
    clickable = true;
    storyButton.disabled = false;
    storyButton.classList.add('show');
    setTimeout(function () {
      if (clickable) storyButton.classList.add('glow');
    }, 400);
  }

  function onButtonClick() {
    if (!clickable || clicked) return;
    clicked = true;
    clickable = false;

    // ① 按钮消失
    storyButton.classList.remove('glow', 'show');
    storyButton.disabled = true;
    setExpression(EXPRESSION.CONFUSED);

    // ② ③ ④ 依次播放 3 句故障台词；第 2 句开始时同步启动故障漩涡特效
    GC.showDialogue([
      { role: 'slime', text: '欸，怎么回事？！' },
      { role: 'slime', text: '这是什么！！！' },
      { role: 'slime', text: '啊！啊！啊！' }
    ], function () {
      setExpression(EXPRESSION.TERRIFIED);
      GC.goToPage('games/roulette/index.html', true);
    }, function (idx) {
      if (idx === 0) {
        setExpression(EXPRESSION.CONFUSED);
      }
      if (idx === 1) {
        // 同步启动：画面轻微抖动 + 漩涡闪烁
        setExpression(EXPRESSION.TERRIFIED);
        document.body.classList.add('faulting');
        const fx = document.getElementById('vortexFx');
        if (fx) fx.classList.add('active');
      }
    });
  }

  function init() {
    GC.initPage({ back: false }); // 首页不需要返回按钮，注入音乐开关

    // 全局续玩：已进入过大厅或已经获得碎片时，直接回大厅，不再重复播放开场。
    const progress = GC.getStoryProgress ? GC.getStoryProgress() : {};
    const fragments = GC.getAllFragments ? GC.getAllFragments() : [];
    if (progress.hallIntro || fragments.length > 0) {
      GC.goToPage('hall.html', false);
      return;
    }

    // 史莱姆从下方滑入
    characterEntity.classList.add('enter');

    setExpression(EXPRESSION.SMILE);

    // 5 句开场台词（走公共对话组件，点击可跳过），全部播完后按钮淡入
    GC.showDialogue([
      { role: 'slime', text: '你好，很高兴见到你！' },
      { role: 'slime', text: '这是我为你做的一个网站~' },
      { role: 'slime', text: '我希望这能让你开心！' },
      { role: 'slime', text: '惊喜就藏在这个按钮后面' },
      { role: 'slime', text: '按下它，就能见到啦！' }
    ], function () {
      setExpression(EXPRESSION.CURIOUS);
      enableButton();
    });

    storyButton.addEventListener('click', onButtonClick);
    storyButton.addEventListener('touchend', function (e) {
      e.preventDefault();
      onButtonClick();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

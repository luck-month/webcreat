/* ============================================================
   common.js - 全局公共核心模块（唯一入口 window.GameCommon）
   功能：封印碎片管理 / 漩涡转场 / 音频控制 / 对话组件 /
         返回按钮 / 音乐开关 / 农场数据 / 剧情进度 / 通用UI
   说明：所有页面通过相对路径引入本文件，
         公共数据统一走 localStorage（键名前缀 birthday_）。
   ============================================================ */
(function () {
  'use strict';

  const BLUE = '#4a90e2';
  const PURPLE = '#9b59b6';
  const GRAY = '#9a9a9a';

  /* ---------------- 工具：当前页面层级 ----------------
     根页面（index/hall/final）深度 0；
     games/<name>/index.html 深度 2，用于计算相对路径。 */
  function pageDepth() {
    const p = (location.pathname || '').replace(/\\/g, '/').split('/').filter(Boolean);
    p.pop(); // 去掉文件名
    return p.length;
  }
  const DEPTH = pageDepth();
  const PREFIX = '../'.repeat(DEPTH);

  /* 音频目录：始终指向项目根目录 audio/（common.js 所在 js/ 的上层 + audio/）。
     在脚本加载瞬间缓存 currentScript.src，不依赖页面深度，
     兼容 http 服务、子路径部署和 file:// 直接双击打开。 */
  const SCRIPT_BASE = (function () {
    try {
      const src = (document.currentScript && document.currentScript.src) || '';
      if (src) return src.slice(0, src.lastIndexOf('/') + 1);
    } catch (e) { /* 走下面的回退 */ }
    return '';
  })();
  function audioDir() {
    return SCRIPT_BASE ? SCRIPT_BASE + '../audio/' : PREFIX + 'audio/';
  }

  /* ---------------- 本地存储安全封装 ---------------- */
  const KEYS = {
    FRAGMENTS: 'birthday_seal_fragments',
    BGM: 'birthday_bgm_on',
    VOLUME: 'birthday_bgm_volume',
    FARM: 'birthday_farm_data',
    STORY: 'birthday_story_progress',
    SKINS: 'birthday_skins'
  };

  function read(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 隐私模式等场景静默失败 */ }
  }

  /* ---------------- 封印碎片管理 ---------------- */
  const FRAGMENT_META = [
    { id: 'seal_roulette',  name: '幸运金币碎片', glyph: '◉', color: '#e0a800' },
    { id: 'seal_rhythm',    name: '音符碎片',     glyph: '♪', color: '#4a90e2' },
    { id: 'seal_farm',      name: '麦穗碎片',     glyph: '✿', color: '#6fae4f' },
    { id: 'seal_shop',      name: '经营徽章碎片', glyph: '✦', color: '#e67e22' },
    { id: 'seal_survivor',  name: '生命水晶碎片', glyph: '◆', color: '#e74c8b' },
    { id: 'seal_roguelike', name: '勇者徽章碎片', glyph: '⚔', color: '#8e44ad' },
    { id: 'seal_parkour',   name: '疾风跑鞋碎片', glyph: '»', color: '#16a085' },
    { id: 'seal_vn',        name: '故事书页碎片', glyph: '❧', color: '#c0392b' }
  ];

  function getAllFragments() { return read(KEYS.FRAGMENTS, []); }

  function hasFragment(id) { return getAllFragments().indexOf(id) !== -1; }

  function addFragment(id) {
    const list = getAllFragments();
    if (list.indexOf(id) !== -1) return false; // 重复添加无效
    list.push(id);
    write(KEYS.FRAGMENTS, list);
    playWin();
    return true;
  }

  /* 静默设定碎片持有状态（GM 菜单用，不播音效） */
  function setFragment(id, owned) {
    const list = getAllFragments();
    const has = list.indexOf(id) !== -1;
    if (owned && !has) {
      list.push(id);
      write(KEYS.FRAGMENTS, list);
      return true;
    }
    if (!owned && has) {
      write(KEYS.FRAGMENTS, list.filter(function (x) { return x !== id; }));
      return true;
    }
    return false;
  }

  function checkAllUnlocked() { return getAllFragments().length >= FRAGMENT_META.length; }

  /* ---------------- 农场数据（小小农场 ↔ 蔬菜果汁店联动） ---------------- */
  function getFarmData() {
    const d = read(KEYS.FARM, {});
    return {
      strawberry: d.strawberry || 0,
      carrot: d.carrot || 0,
      flower: d.flower || 0
    };
  }
  function updateFarmData(crop, delta) {
    const d = getFarmData();
    d[crop] = Math.max(0, (d[crop] || 0) + delta);
    write(KEYS.FARM, d);
    return d;
  }

  /* ---------------- 剧情进度标记 ---------------- */
  function getStoryProgress() { return read(KEYS.STORY, {}); }
  function setStoryProgress(flag) {
    const p = getStoryProgress();
    p[flag] = true;
    write(KEYS.STORY, p);
  }

  /* ---------------- 皮肤解锁（跨游戏持久外观标记） ---------------- */
  function getSkins() { return read(KEYS.SKINS, []); }
  function hasSkin(id) { return getSkins().indexOf(id) !== -1; }
  function unlockSkin(id) {
    const list = getSkins();
    if (list.indexOf(id) !== -1) return false;
    list.push(id);
    write(KEYS.SKINS, list);
    return true;
  }

  /* ---------------- 重置全部游戏进度（保留音乐/音量设置） ---------------- */
  function resetAllProgress() {
    try {
      const keep = [KEYS.BGM, KEYS.VOLUME];
      Object.keys(localStorage).forEach(function (k) {
        if (keep.indexOf(k) !== -1) return;
        if (k.indexOf('birthday_') === 0 || k === 'bounceGame_maxUnlocked') {
          localStorage.removeItem(k);
        }
      });
    } catch (e) { /* 隐私模式等场景静默失败 */ }
  }

  /* ================= 音频控制 =================
     规则：音频文件统一放项目根目录 audio/，路径由 common.js 脚本位置推导，
           无论通过 http 服务还是 file:// 直接打开都能正确解析到 ./audio/<name>.mp3；
           缺失时静音降级；只需把 mp3 放入 audio/ 即可，无需改路径。
     自动播放策略：页面加载后以 0 音量静音起播，首次用户交互后
           取消静音并淡入到设定音量（绕过浏览器自动播放拦截）。
     BGM 有效音量 0~0.4（默认 0.25，硬上限保证低于音效 0.6）；
     音效固定 0.6；开关状态存 birthday_bgm_on，音量存 birthday_bgm_volume。 */
  const AUDIO = {};
  const AUDIO_OK = {};
  let audioReady = false;   // 首次用户交互后置 true
  let bgmOn = read(KEYS.BGM, true) !== false;
  let currentTrack = null;  // 当前循环的分段 BGM 曲名
  let pendingTrack = null;  // 音频解锁前暂存的分段 BGM 曲名
  const BGM_VOLUME_MAX = 0.4;          // BGM 硬上限，始终低于音效 0.6
  const BGM_VOLUME_DEFAULT = 0.25;     // 默认音量 25%
  let bgmVolume = clamp01(read(KEYS.VOLUME, BGM_VOLUME_DEFAULT));
  let bgmDucking = false;              // 台词对话框激活时再降 35%
  let fadeTimer = null;                // 音量淡入/淡出动画句柄

  function clamp01(v) {
    v = Number(v);
    return isFinite(v) ? Math.max(0, Math.min(1, v)) : BGM_VOLUME_DEFAULT;
  }
  /* 音频文件名优先 .mp3，缺失时自动回退 .wav（方便程序合成音效、后续可被 mp3 覆盖） */
  function tryAudioSrc(a, name, idx) {
    const exts = ['.mp3', '.wav'];
    a.src = audioDir() + name + (exts[idx] || exts[exts.length - 1]);
    a.onerror = function () {
      if (idx < exts.length - 1) {
        tryAudioSrc(a, name, idx + 1);
      } else {
        AUDIO_OK[name] = false;
        if (name === currentTrack) dispatchBgmMissing();
      }
    };
  }
  /* 按需创建并缓存 Audio（懒加载）；缺失文件静默降级 */
  function getAudio(name, volume) {
    if (!AUDIO[name]) {
      const a = new Audio();
      a.preload = 'auto';
      a.volume = (typeof volume === 'number' ? volume : effectiveBgmVolume());
      a.addEventListener('canplaythrough', function () { AUDIO_OK[name] = true; }, { once: true });
      AUDIO[name] = a;
      tryAudioSrc(a, name, 0);
    }
    return AUDIO[name];
  }
  /* 音效清单：固定音量 0.6，始终高于 BGM（0~0.4） */
  const SFX_NAMES = ['click', 'win', 'whirl', 'spin', 'item', 'hit', 'blank', 'turn', 'action'];
  SFX_NAMES.forEach(function (n) { getAudio(n, 0.6); });

  /* ---------------- 页面 → BGM 曲名映射（audio/ 下文件名，不含 .mp3） ---------------- */
  const PAGE_BGM = {
    '/index.html': 'bgm-start',
    '/hall.html': 'bgm-hall',
    '/final.html': 'birthdayfinal',
    '/games/roulette/index.html': 'bgm-roulette',
    '/games/rhythm/index.html': null,   // 节奏派对自管 BGM（依赖音频做节拍分析）
    '/games/farm/index.html': 'bgm-farm',
    '/games/shop/index.html': 'bgm-shop',
    '/games/survivor/index.html': 'bgm-survivor',
    '/games/roguelike/index.html': 'bgm-roguelike',
    '/games/parkour/index.html': 'bgm-mario-level',
    '/games/vn/index.html': 'bgm-detective'
  };
  function currentPageTrack() {
    const p = (location.pathname || '').replace(/\\/g, '/').toLowerCase().split('?')[0];
    const keys = Object.keys(PAGE_BGM).sort(function (a, b) { return b.length - a.length; });
    for (let i = 0; i < keys.length; i++) {
      if (p.endsWith(keys[i])) return PAGE_BGM[keys[i]];
    }
    return null;
  }

  /* ---------------- BGM 音量 ---------------- */
  function effectiveBgmVolume() {
    let v = Math.min(bgmVolume, BGM_VOLUME_MAX);
    if (bgmDucking) v *= 0.65;   // 台词期间再降 35%
    return v;
  }
  function applyBgmVolume() {
    const v = effectiveBgmVolume();
    Object.keys(AUDIO).forEach(function (n) {
      if (SFX_NAMES.indexOf(n) !== -1) return; // 音效固定 0.6
      const a = AUDIO[n];
      if (a) a.volume = v;
    });
  }
  function setBgmVolume(v) {
    bgmVolume = clamp01(v);
    write(KEYS.VOLUME, bgmVolume);
    applyBgmVolume();
    try { window.dispatchEvent(new CustomEvent('gc-volumechange', { detail: bgmVolume })); } catch (e) {}
    syncVolumeLabel();
  }
  function getBgmVolume() { return bgmVolume; }
  function setBgmDucking(on) {
    bgmDucking = !!on;
    applyBgmVolume();
  }
  function dispatchBgmMissing() {
    try { window.dispatchEvent(new CustomEvent('gc-bgm-missing')); } catch (e) {}
  }
  function clearFade() {
    if (fadeTimer) { cancelAnimationFrame(fadeTimer); fadeTimer = null; }
  }

  /* ================= WebAudio 程序内置合成音效（横版闯关使用，无需外部文件） ================= */
  let audioCtx = null;
  function getSynthCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }
  function synthTone(freq, dur, type, vol, delay, slideTo) {
    const ctx = getSynthCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
  const SYNTH = {
    jump: function () { synthTone(380, 0.16, 'square', 0.12, 0, 620); },
    coin: function () { synthTone(880, 0.08, 'square', 0.10, 0); synthTone(1320, 0.18, 'square', 0.10, 0.07); },
    hurt: function () { synthTone(220, 0.22, 'sawtooth', 0.12, 0, 90); },
    fall: function () { synthTone(300, 0.5, 'sawtooth', 0.10, 0, 60); },
    block: function () { synthTone(160, 0.10, 'square', 0.12, 0, 120); },
    big: function () { synthTone(330, 0.10, 'square', 0.12, 0); synthTone(440, 0.10, 'square', 0.12, 0.08); synthTone(660, 0.22, 'square', 0.12, 0.16); },
    invincible: function () { [523, 659, 784, 1047].forEach(function (f, i) { synthTone(f, 0.10, 'square', 0.10, i * 0.07); }); },
    stomp: function () { synthTone(150, 0.12, 'triangle', 0.14, 0, 90); },
    shell: function () { synthTone(300, 0.08, 'triangle', 0.10, 0); synthTone(240, 0.08, 'triangle', 0.10, 0.06); },
    fire: function () { synthTone(500, 0.15, 'sawtooth', 0.10, 0, 900); },
    flag: function () { [659, 784, 988].forEach(function (f, i) { synthTone(f, 0.12, 'square', 0.12, i * 0.09); }); },
    slide: function () { synthTone(600, 0.25, 'sine', 0.08, 0, 200); },
    win: function () { [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { synthTone(f, 0.16, 'square', 0.12, i * 0.11); }); },
    // 割草大作战攻击音效（程序合成）
    shoot: function () { synthTone(520, 0.06, 'triangle', 0.06, 0, 300); },
    hit: function () { synthTone(300, 0.07, 'square', 0.10, 0, 180); },
    kill: function () { synthTone(220, 0.12, 'square', 0.14, 0, 90); },
    explode: function () { synthTone(160, 0.25, 'triangle', 0.18, 0, 50); },
    zap: function () { synthTone(900, 0.12, 'square', 0.10, 0, 300); }
  };
  function synth(name) {
    const fn = SYNTH[name];
    if (!fn) return;
    try { fn(); } catch (e) {}
  }

  /* 合成 BGM：简单循环琶音（start/hard/end 三档），无外部文件 */
  const BGM_PATTERNS = {
    start: [523, 659, 784, 659, 523, 587, 659, 784],
    hard: [523, 494, 523, 587, 622, 587, 523, 494],
    end: [659, 784, 988, 1047, 988, 784, 988, 1319]
  };
  let bgmTimer = null;
  let bgmStep = 0;
  let bgmPattern = null;
  function startSynthBgm(name) {
    if (!bgmOn) return;
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    bgmPattern = BGM_PATTERNS[name] || BGM_PATTERNS.start;
    bgmStep = 0;
    bgmTimer = setInterval(function () {
      const ctx = getSynthCtx();
      if (!ctx) return;
      const f = bgmPattern[bgmStep % bgmPattern.length];
      synthTone(f, 0.16, 'square', 0.05);
      synthTone(f * 2, 0.12, 'sine', 0.02, 0);
      bgmStep++;
    }, 190);
  }
  function stopSynthBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
  }

  /* ================= 《生日快乐》合成 BGM（WebAudio，无需音频文件） =================
     规则：与分段 BGM 互斥；被音乐开关关闭后可恢复；音量柔和。 */
  const BIRTHDAY_NOTES = [
    [523.25, 0.75], [523.25, 0.25], [587.33, 1], [523.25, 1], [659.25, 1], [587.33, 2],
    [523.25, 0.75], [523.25, 0.25], [587.33, 1], [523.25, 1], [783.99, 1], [659.25, 2],
    [523.25, 0.75], [523.25, 0.25], [1046.5, 1], [880, 1], [659.25, 1], [587.33, 1], [783.99, 2],
    [698.46, 0.75], [698.46, 0.25], [659.25, 1], [587.33, 1], [523.25, 1], [587.33, 1], [659.25, 2]
  ];
  const BIRTHDAY_BEAT = 0.42; // 每拍秒数
  let birthdayTimer = null;
  let birthdayStep = 0;
  let birthdayNext = 0;
  let birthdayWanted = false;

  function scheduleBirthdayNotes() {
    const ctx = getSynthCtx();
    if (!ctx) return;
    while (birthdayNext < ctx.currentTime + 0.35) {
      const n = BIRTHDAY_NOTES[birthdayStep % BIRTHDAY_NOTES.length];
      const dur = n[1] * BIRTHDAY_BEAT * 0.92;
      synthTone(n[0], dur, 'triangle', 0.08, Math.max(0, birthdayNext - ctx.currentTime));
      synthTone(n[0] / 2, dur, 'sine', 0.035, Math.max(0, birthdayNext - ctx.currentTime));
      birthdayNext += n[1] * BIRTHDAY_BEAT;
      birthdayStep++;
    }
  }

  function startBirthdayBgm() {
    birthdayWanted = true;
    if (!bgmOn) return;
    pauseBgm();
    stopSynthBgm();
    stopBgmTrack();
    if (birthdayTimer) { clearInterval(birthdayTimer); birthdayTimer = null; }
    const ctx = getSynthCtx();
    if (!ctx) return;
    birthdayStep = 0;
    birthdayNext = ctx.currentTime + 0.1;
    scheduleBirthdayNotes();
    birthdayTimer = setInterval(scheduleBirthdayNotes, 80);
  }

  function stopBirthdayBgm() {
    birthdayWanted = false;
    if (birthdayTimer) { clearInterval(birthdayTimer); birthdayTimer = null; }
  }

  function sfx(name) {
    if (!audioReady) return;
    const a = AUDIO[name];
    if (!a || AUDIO_OK[name] === false) return;
    try {
      a.currentTime = 0;
      const p = a.play();
      if (p && p.catch) p.catch(function () { /* 未激活时静默 */ });
    } catch (e) { /* 静默降级 */ }
  }

  function playBgm() {
    if (!bgmOn) return;
    const a = getAudio('bgm');
    if (AUDIO_OK.bgm === false) return;
    a.loop = true;
    a.muted = false;
    a.volume = effectiveBgmVolume();
    try {
      const p = a.play();
      if (p && p.catch) p.catch(function () { /* 静默降级 */ });
    } catch (e) { /* 静默降级 */ }
  }
  function pauseBgm() {
    const a = AUDIO.bgm;
    if (a) { try { a.pause(); } catch (e) {} }
  }
  /* 分段 BGM：播放指定循环曲目（旧曲目停止，按需懒加载），缺失文件静音降级 */
  function playBgmTrack(name) {
    pendingTrack = name;
    if (!audioReady || !bgmOn) return;
    if (currentTrack === name) return;
    const prev = AUDIO[currentTrack];
    if (prev) { try { prev.pause(); } catch (e) {} }
    currentTrack = name;
    const a = getAudio(name);
    if (AUDIO_OK[name] === false) return;
    a.loop = true;
    a.muted = false;
    a.volume = effectiveBgmVolume();
    try {
      const p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function stopBgmTrack() {
    clearFade();
    const prev = AUDIO[currentTrack];
    if (prev) { try { prev.pause(); } catch (e) {} }
    currentTrack = null;
  }
  /* 页面加载即静音起播当前页配乐（0 音量 + muted 绕过自动播放拦截） */
  function startPageBgm() {
    const track = currentPageTrack();
    if (!track) return;
    pendingTrack = track;
    if (!bgmOn) return;
    currentTrack = track;
    const a = getAudio(track);
    a.loop = true;
    a.muted = true;
    a.volume = 0;
    try {
      const p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  /* 首次用户交互：取消静音并淡入到有效音量 */
  function unmuteBgm() {
    const a = AUDIO[currentTrack];
    if (!a) return;
    a.muted = false;
    clearFade();
    a.volume = 0;
    try {
      const p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
    const target = effectiveBgmVolume();
    const t0 = performance.now();
    (function step(now) {
      const t = Math.max(0, Math.min(1, (now - t0) / 800));
      a.volume = target * t;
      fadeTimer = t < 1 ? requestAnimationFrame(step) : null;
    })(t0);
  }
  /* 转场开始：淡出当前 BGM 并暂停（页面切换时停止上一页配乐） */
  function fadeOutBgm(ms) {
    const a = AUDIO[currentTrack];
    if (!a) return;
    clearFade();
    const dur = ms || 400;
    const t0 = performance.now();
    const startVol = a.volume;
    (function step(now) {
      const t = Math.max(0, Math.min(1, (now - t0) / dur));
      a.volume = startVol * (1 - t);
      if (t < 1) {
        fadeTimer = requestAnimationFrame(step);
      } else {
        fadeTimer = null;
        try { a.pause(); } catch (e) {}
      }
    })(t0);
  }
  function toggleBgm() {
    bgmOn = !bgmOn;
    write(KEYS.BGM, bgmOn);
    if (bgmOn) {
      if (birthdayWanted) startBirthdayBgm();
      else if (pendingTrack) playBgmTrack(pendingTrack);
      else if (currentPageTrack() !== null) playBgm();
    } else {
      pauseBgm();
      stopBgmTrack();
      stopSynthBgm();
      if (birthdayTimer) { clearInterval(birthdayTimer); birthdayTimer = null; }
    }
    syncMusicIcon();
    return bgmOn;
  }

  /* 首次用户交互时激活音频（取消静音、淡入当前页 BGM） */
  function unlockAudio() {
    if (audioReady) return;
    audioReady = true;
    if (!bgmOn) return;
    if (pendingTrack) {
      if (currentTrack === pendingTrack) unmuteBgm();
      else playBgmTrack(pendingTrack);
    } else if (currentPageTrack() !== null) {
      playBgm();
    }
  }
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  document.addEventListener('keydown', unlockAudio, { once: true });

  /* ================= 漩涡转场 =================
     goToPage(url, isAbnormal)：
     正常传送 1.5s（黑色线条螺旋扩散）；
     故障传送 2s（抖动 + 紫色闪烁 + 轻微震屏）。
     转场期间锁定滚动与点击。 */
  function spiralPath(cx, cy, turns, growth, points) {
    const n = points || 90;
    let d = 'M ' + cx + ' ' + cy;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const r = growth * t;
      const a = t * Math.PI * 2 * turns;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      d += ' L ' + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    return d;
  }

  function buildVortex(isAbnormal) {
    const overlay = document.createElement('div');
    overlay.className = 'gc-vortex' + (isAbnormal ? ' abnormal' : ' normal');

    const inner = document.createElement('div');
    if (isAbnormal) inner.className = 'gc-vortex-shake';

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.setAttribute('class', 'gc-vortex-svg');
    const configs = [
      { turns: 4, growth: 88, width: 2.2, cls: 'gc-vortex-spiral' },
      { turns: 6, growth: 70, width: 1.8, cls: 'gc-vortex-spiral gc-spiral-2' },
      { turns: 8, growth: 52, width: 1.4, cls: 'gc-vortex-spiral' }
    ];
    configs.forEach(function (c) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', spiralPath(100, 100, c.turns, c.growth));
      path.setAttribute('class', c.cls);
      path.setAttribute('stroke', isAbnormal ? '#9b59b6' : '#1a1a1a');
      path.setAttribute('stroke-width', String(c.width));
      svg.appendChild(path);
    });

    const core = document.createElement('div');
    core.className = 'gc-vortex-core';
    const flash = document.createElement('div');
    flash.className = 'gc-vortex-flash';

    if (isAbnormal) {
      inner.appendChild(svg);
      inner.appendChild(core);
      overlay.appendChild(inner);
    } else {
      overlay.appendChild(svg);
      overlay.appendChild(core);
    }
    overlay.appendChild(flash);
    return overlay;
  }

  function goToPage(url, isAbnormal) {
    sfx('whirl');
    fadeOutBgm();
    const overlay = buildVortex(!!isAbnormal);
    document.body.appendChild(overlay);
    document.documentElement.style.overflow = 'hidden';
    const ms = isAbnormal ? 2000 : 1500;
    setTimeout(function () {
      window.location.href = url;
    }, ms);
  }

  /* ================= 通用 SVG 史莱姆头像 ================= */
  function slimeSvg(color, opts) {
    opts = opts || {};
    const c = color || BLUE;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    const body = document.createElementNS(ns, 'path');
    body.setAttribute('d', 'M50 12 C27 12 16 30 16 48 C16 68 30 84 50 84 C70 84 84 68 84 48 C84 30 73 12 50 12 Z');
    body.setAttribute('fill', c + '33');
    body.setAttribute('stroke', c);
    body.setAttribute('stroke-width', '3.5');
    body.setAttribute('stroke-linejoin', 'round');
    const eyeL = document.createElementNS(ns, 'ellipse');
    eyeL.setAttribute('cx', '38'); eyeL.setAttribute('cy', '44'); eyeL.setAttribute('rx', '5'); eyeL.setAttribute('ry', '6.5');
    eyeL.setAttribute('fill', '#1a1a1a');
    const eyeR = eyeL.cloneNode();
    eyeR.setAttribute('cx', '62');
    const mouth = document.createElementNS(ns, 'path');
    mouth.setAttribute('d', 'M40 62 Q50 70 60 62');
    mouth.setAttribute('fill', 'none');
    mouth.setAttribute('stroke', '#1a1a1a');
    mouth.setAttribute('stroke-width', '3');
    mouth.setAttribute('stroke-linecap', 'round');
    svg.appendChild(body);
    svg.appendChild(eyeL);
    svg.appendChild(eyeR);
    svg.appendChild(mouth);
    if (opts.hat) {
      const hat = document.createElementNS(ns, 'path');
      hat.setAttribute('d', 'M28 16 L34 4 L66 4 L72 16 Z');
      hat.setAttribute('fill', 'none');
      hat.setAttribute('stroke', '#1a1a1a');
      hat.setAttribute('stroke-width', '2.5');
      svg.appendChild(hat);
    }
    return svg;
  }

  /* ================= 对话组件 =================
     showDialogue(lines, callback, onLine?)
     lines: [{ role, name?, text, color?, side? }]
     onLine(idx): 可选，每句台词开始播放时回调（idx 从 0 开始）
     每句自动停留 3 秒；点击可跳过/下一句；打字机效果。 */
  const DIALOGUE_MS = 3000;
  let dialogueActive = false;

  function showDialogue(lines, callback, onLine) {
    if (dialogueActive) return;
    if (!lines || !lines.length) { if (callback) callback(); return; }
    dialogueActive = true;
    setBgmDucking(true);   // 台词期间 BGM 降低 35%，不掩盖台词

    const overlay = document.createElement('div');
    overlay.className = 'gc-dlg';
    const panel = document.createElement('div');
    panel.className = 'gc-dlg-panel';

    const avatarBox = document.createElement('div');
    avatarBox.className = 'gc-dlg-avatar';
    const nameEl = document.createElement('div');
    nameEl.className = 'gc-dlg-name';
    avatarBox.appendChild(nameEl);

    const box = document.createElement('div');
    box.className = 'gc-dlg-box';
    const tail = document.createElement('div');
    tail.className = 'gc-dlg-tail';
    const text = document.createElement('div');
    text.className = 'gc-dlg-text';
    box.appendChild(tail);
    box.appendChild(text);

    panel.appendChild(avatarBox);
    panel.appendChild(box);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    let idx = 0;
    let timer = null;
    let typingTimer = null;
    let typing = false;

    function renderLine(line, idx) {
      if (typeof onLine === 'function') onLine(idx);
      const role = line.role || 'npc';
      const color = line.color || (role === 'slime' ? BLUE : GRAY);
      const side = line.side || (role === 'slime' ? 'left' : 'right');
      avatarBox.classList.toggle('left', side === 'left');
      avatarBox.classList.toggle('right', side === 'right');
      nameEl.textContent = line.name || (role === 'slime' ? '美美' : '守关者');
      avatarBox.innerHTML = '';
      avatarBox.appendChild(slimeSvg(color, { hat: role !== 'slime' }));
      avatarBox.appendChild(nameEl);

      typing = true;
      text.classList.add('gc-dlg-caret');
      text.textContent = '';
      let i = 0;
      const full = line.text;
      typingTimer = setInterval(function () {
        i++;
        text.textContent = full.slice(0, i);
        if (i >= full.length) {
          clearInterval(typingTimer);
          typingTimer = null;
          typing = false;
          text.classList.remove('gc-dlg-caret');
          timer = setTimeout(next, DIALOGUE_MS);
        }
      }, 24);
    }

    function next() {
      if (overlay.dataset.done) return; // 防止淡出期间连点重复触发回调
      clearTimers();
      idx++;
      if (idx >= lines.length) {
        overlay.dataset.done = '1';
        overlay.style.transition = 'opacity 0.3s';
        overlay.style.opacity = '0';
        dialogueActive = false;
        setBgmDucking(false);
        setTimeout(function () {
          overlay.remove();
          if (callback) callback();
        }, 320);
      } else {
        renderLine(lines[idx], idx);
      }
    }

    function clearTimers() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (typingTimer) { clearInterval(typingTimer); typingTimer = null; }
    }

    function onTap(e) {
      e.stopPropagation();
      if (overlay.dataset.done) return;
      if (typing) { // 点击直接显示完整台词
        clearInterval(typingTimer);
        typingTimer = null;
        typing = false;
        text.classList.remove('gc-dlg-caret');
        text.textContent = lines[idx].text;
        timer = setTimeout(next, DIALOGUE_MS);
      } else {
        clearTimeout(timer);
        timer = null;
        next();
      }
    }
    overlay.addEventListener('click', onTap);

    renderLine(lines[0], 0);
  }

  /* ================= 确认弹窗 ================= */
  function confirmDialog(opts) {
    const mask = document.createElement('div');
    mask.className = 'gc-modal-mask';
    const modal = document.createElement('div');
    modal.className = 'gc-modal';
    const h = document.createElement('h3');
    h.textContent = opts.title || '';
    const p = document.createElement('p');
    p.textContent = opts.desc || '';
    const actions = document.createElement('div');
    actions.className = 'gc-modal-actions';
    const cancel = document.createElement('button');
    cancel.className = 'gc-btn small';
    cancel.textContent = opts.cancelText || '取消';
    const ok = document.createElement('button');
    ok.className = 'gc-btn small primary';
    ok.textContent = opts.confirmText || '进入';
    actions.appendChild(cancel);
    actions.appendChild(ok);
    modal.appendChild(h);
    modal.appendChild(p);
    modal.appendChild(actions);
    mask.appendChild(modal);
    document.body.appendChild(mask);

    function close() { mask.remove(); }
    cancel.addEventListener('click', function () {
      playClick();
      close();
      if (opts.onCancel) opts.onCancel();
    });
    mask.addEventListener('click', function (e) {
      if (e.target === mask) {
        playClick();
        close();
        if (opts.onCancel) opts.onCancel();
      }
    });
    ok.addEventListener('click', function () {
      playClick();
      close();
      if (opts.onConfirm) opts.onConfirm();
    });
    return { close: close, el: mask };
  }

  /* ================= 轻提示 ================= */
  function toast(msg, type) {
    const el = document.createElement('div');
    el.className = 'gc-toast' + (type === 'bad' ? ' bad' : type === 'good' ? ' good' : '');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1900);
  }

  /* ================= 右上角音乐开关 ================= */
  let musicBtn = null;
  function noteIcon(filled) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    if (filled) {
      svg.innerHTML = '<path d="M9 18.5V5l10-2v13.2" fill="none" stroke="#1a1a1a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="6.5" cy="18.5" r="2.5" fill="#4a90e2" stroke="#1a1a1a" stroke-width="1.6"/>' +
        '<circle cx="16.5" cy="16.5" r="2.5" fill="#4a90e2" stroke="#1a1a1a" stroke-width="1.6"/>';
    } else {
      svg.innerHTML = '<path d="M9 18.5V5l10-2v13.2" fill="none" stroke="#9a9a9a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="6.5" cy="18.5" r="2.5" fill="none" stroke="#9a9a9a" stroke-width="1.6"/>' +
        '<circle cx="16.5" cy="16.5" r="2.5" fill="none" stroke="#9a9a9a" stroke-width="1.6"/>' +
        '<path d="M3 3 L21 21" stroke="#9a9a9a" stroke-width="1.8" stroke-linecap="round"/>';
    }
    return svg;
  }
  function syncMusicIcon() {
    if (!musicBtn) return;
    const icon = noteIcon(bgmOn);
    musicBtn.replaceChildren(icon);
  }
  function injectMusicButton() {
    if (document.querySelector('.gc-music')) return;
    musicBtn = document.createElement('button');
    musicBtn.className = 'gc-music';
    musicBtn.setAttribute('aria-label', '音乐开关');
    musicBtn.title = '音乐开关';
    syncMusicIcon();
    musicBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleBgm();
      playClick();
    });
    document.body.appendChild(musicBtn);
  }

  /* ================= 右上角音量按钮 + 滑块 ================= */
  let volBtn = null;
  let volPop = null;
  let volSlider = null;
  let volLabel = null;
  function volumeSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.innerHTML = '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="#4a90e2" stroke="#1a1a1a" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M16 8.5a4.5 4.5 0 0 1 0 7" fill="none" stroke="#1a1a1a" stroke-width="1.6" stroke-linecap="round"/>';
    return svg;
  }
  function syncVolumeLabel() {
    if (!volLabel) return;
    volLabel.textContent = Math.round(bgmVolume * 100) + '%';
    if (volSlider) volSlider.value = String(Math.round(bgmVolume * 100));
  }
  function closeVolumePop() {
    if (volPop) volPop.classList.remove('open');
  }
  function injectVolumeButton() {
    if (document.querySelector('.gc-volume')) return;
    volBtn = document.createElement('button');
    volBtn.className = 'gc-volume';
    volBtn.setAttribute('aria-label', '背景音乐音量');
    volBtn.title = '背景音乐音量';
    volBtn.appendChild(volumeSvg());
    volBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      playClick();
      volPop.classList.toggle('open');
    });
    document.body.appendChild(volBtn);

    volPop = document.createElement('div');
    volPop.className = 'gc-vol-pop';
    const sliderWrap = document.createElement('div');
    sliderWrap.className = 'gc-vol-slider';
    volSlider = document.createElement('input');
    volSlider.type = 'range';
    volSlider.min = '0';
    volSlider.max = '100';
    volSlider.step = '5';
    volSlider.setAttribute('aria-label', '背景音乐音量');
    sliderWrap.appendChild(volSlider);
    volLabel = document.createElement('div');
    volLabel.className = 'gc-vol-label';
    volPop.appendChild(sliderWrap);
    volPop.appendChild(volLabel);
    volSlider.addEventListener('input', function () {
      setBgmVolume(Number(volSlider.value) / 100);
    });
    volPop.addEventListener('click', function (e) { e.stopPropagation(); });
    document.body.appendChild(volPop);
    syncVolumeLabel();

    document.addEventListener('pointerdown', function (e) {
      if (volPop.classList.contains('open') && e.target !== volBtn && !volPop.contains(e.target)) {
        closeVolumePop();
      }
    });
  }

  /* ================= 左上角返回大厅按钮 ================= */
  function injectBackButton(url) {
    if (document.querySelector('.gc-back')) return;
    const btn = document.createElement('button');
    btn.className = 'gc-back';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>返回大厅';
    btn.addEventListener('click', function () {
      playClick();
      goToPage(url, false);
    });
    document.body.appendChild(btn);
    return btn;
  }

  /* ================= 页面初始化 =================
     initPage({ back: true, backUrl: '...' })：
     自动注入音乐开关；游戏页默认注入返回大厅按钮。 */
  function initPage(opts) {
    opts = opts || {};
    injectMusicButton();
    injectVolumeButton();
    startPageBgm();
    let backBtn = null;
    if (opts.back !== false) {
      const backUrl = opts.backUrl || (DEPTH === 0 ? 'hall.html' : '../../hall.html');
      backBtn = injectBackButton(backUrl);
    }
    return { musicBtn: musicBtn, backBtn: backBtn };
  }

  /* ================= 通用蓄力摇杆：带力度/方向，兼容 Pointer 与旧触摸 ================= */
  function createChargeStick(opts) {
    opts = opts || {};
    const root = opts.root;
    const knob = opts.knob;
    const meter = opts.meter;
    if (!root) return null;

    const minMag = typeof opts.minMag === 'number' ? opts.minMag : 0.08;
    const snap = !!opts.snap;
    const radiusFn = opts.radius
      ? function () { return Math.max(1, opts.radius); }
      : function () {
          const r = root.getBoundingClientRect();
          return Math.max(1, Math.min(r.width, r.height) / 2);
        };

    let enabled = true;
    let active = false;
    let pid = null;
    const state = { x: 0, y: 0, mag: 0, active: false };

    function resetState() {
      state.x = 0;
      state.y = 0;
      state.mag = 0;
      state.active = false;
    }

    function snapDir(x, y) {
      if (!snap) return { x: x, y: y };
      const a = Math.atan2(y, x);
      const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      let best = dirs[0];
      let bestD = Infinity;
      for (let i = 0; i < dirs.length; i++) {
        let d = Math.abs(a - dirs[i]);
        if (d > Math.PI) d = Math.PI * 2 - d;
        if (d < bestD) { bestD = d; best = dirs[i]; }
      }
      return { x: Math.cos(best), y: Math.sin(best) };
    }

    function setVisual(x, y, mag) {
      if (knob) {
        const rr = radiusFn();
        const nx = x * rr * mag;
        const ny = y * rr * mag;
        knob.style.transform = 'translate(-50%, -50%) translate(' + nx + 'px,' + ny + 'px)';
      }
      if (meter) {
        meter.style.setProperty('--gc-stick-charge', String(mag || 0));
      }
    }

    function updateFromClient(clientX, clientY) {
      const r = root.getBoundingClientRect();
      const rr = radiusFn();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const d = Math.hypot(dx, dy) || 1;
      const mag = Math.min(1, d / rr);
      const dir = snapDir(dx / d, dy / d);
      state.x = dir.x;
      state.y = dir.y;
      state.mag = mag;
      state.active = mag >= minMag;
      setVisual(dir.x, dir.y, mag);
      if (opts.onChange) opts.onChange(state);
    }

    function start(e) {
      if (!enabled) return;
      e.preventDefault();
      active = true;
      pid = e.pointerId != null ? e.pointerId : null;
      if (root.setPointerCapture && e.pointerId != null) {
        try { root.setPointerCapture(e.pointerId); } catch (err) {}
      }
      const cx = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
      const cy = e.touches && e.touches.length ? e.touches[0].clientY : e.clientY;
      updateFromClient(cx, cy);
    }

    function move(e) {
      if (!active) return;
      if (pid != null && e.pointerId != null && e.pointerId !== pid) return;
      e.preventDefault();
      const cx = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
      const cy = e.touches && e.touches.length ? e.touches[0].clientY : e.clientY;
      updateFromClient(cx, cy);
    }

    function end(e) {
      if (!active) return;
      if (pid != null && e.pointerId != null && e.pointerId !== pid) return;
      e.preventDefault();
      active = false;
      pid = null;
      resetState();
      setVisual(0, 0, 0);
      if (opts.onChange) opts.onChange(state);
      if (opts.onEnd) opts.onEnd(state);
    }

    function cancel(e) {
      end(e);
    }

    const usePointer = typeof window.PointerEvent !== 'undefined';
    if (usePointer) {
      root.addEventListener('pointerdown', start);
      root.addEventListener('pointermove', move);
      root.addEventListener('pointerup', end);
      root.addEventListener('pointercancel', cancel);
    } else {
      root.addEventListener('touchstart', start, { passive: false });
      root.addEventListener('touchmove', move, { passive: false });
      root.addEventListener('touchend', end, { passive: false });
      root.addEventListener('touchcancel', cancel, { passive: false });
    }

    return {
      getState: function () { return Object.assign({}, state); },
      setEnabled: function (v) {
        enabled = !!v;
        if (!enabled) {
          active = false;
          pid = null;
          resetState();
          setVisual(0, 0, 0);
        }
      },
      destroy: function () {
        root.removeEventListener('pointerdown', start);
        root.removeEventListener('pointermove', move);
        root.removeEventListener('pointerup', end);
        root.removeEventListener('pointercancel', cancel);
        root.removeEventListener('touchstart', start);
        root.removeEventListener('touchmove', move);
        root.removeEventListener('touchend', end);
        root.removeEventListener('touchcancel', cancel);
      }
    };
  }

  /* ================= 导出 ================= */
  window.GameCommon = {
    // 碎片
    FRAGMENT_META: FRAGMENT_META,
    addFragment: addFragment,
    setFragment: setFragment,
    hasFragment: hasFragment,
    getAllFragments: getAllFragments,
    checkAllUnlocked: checkAllUnlocked,
    // 转场
    goToPage: goToPage,
    // 音频
    playBgm: playBgm,
    pauseBgm: pauseBgm,
    toggleBgm: toggleBgm,
    setBgmVolume: setBgmVolume,
    getBgmVolume: getBgmVolume,
    playClick: playClick,
    playWin: playWin,
    playWhirl: playWhirl,
    playSfx: playSfx,
    // 对话与UI
    showDialogue: showDialogue,
    confirmDialog: confirmDialog,
    toast: toast,
    // 数据
    getFarmData: getFarmData,
    updateFarmData: updateFarmData,
    getStoryProgress: getStoryProgress,
    setStoryProgress: setStoryProgress,
    resetAllProgress: resetAllProgress,
    createChargeStick: createChargeStick,
    // 皮肤
    getSkins: getSkins,
    hasSkin: hasSkin,
    unlockSkin: unlockSkin,
    // 初始化
    initPage: initPage,
    // 内部工具（供个别页面使用）
    slimeSvg: slimeSvg
  };

  /* playWin / playClick 等在此处挂载到导出对象前定义 */
  function playClick() { sfx('click'); }
  function playWin() { sfx('win'); }
  function playWhirl() { sfx('whirl'); }
  function playSfx(name) { sfx(name); }
  window.GameCommon.synth = synth;
  window.GameCommon.startSynthBgm = startSynthBgm;
  window.GameCommon.stopSynthBgm = stopSynthBgm;
  window.GameCommon.playBgmTrack = playBgmTrack;
  window.GameCommon.stopBgmTrack = stopBgmTrack;
  window.GameCommon.startBirthdayBgm = startBirthdayBgm;
  window.GameCommon.stopBirthdayBgm = stopBirthdayBgm;
  window.GameCommon.playWinJingle = function () { sfx('win_jingle'); };
})();

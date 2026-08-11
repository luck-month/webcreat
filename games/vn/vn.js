/* ============================================================
   vn.js - 封印失窃之谜（对话式审问推理 · 升级版）
   玩法：
   1) 分层证词：浅层口供 → 追问细节 → 关键试探，多次交谈话术变动；
   2) 三类盘问：日常问话(+信任) / 追问细节(推进) / 试探质疑(-信任)；
   3) 信任与情绪：信任高解锁隐藏口供，信任低会隐瞒线索；
      情绪分平静/慌乱/戒备，真凶被问到关键点会慌乱躲闪；
   4) 异议机制：笔记凑出两处以上矛盾证词后解锁【异议】，
      成功逼问出关键线索，失败被驳回且对方戒备；
   5) 指认容错：证据不足不可指认；指认错误会被反驳并解锁新口供；
   6) 破案 → 犯人独白 → 追回信物 → 跳转生日结局。
   世界设定：车儿是游戏世界唯一的光源。
   核心状态机挂在 window.VN 上，供冒烟测试直接驱动。
   ============================================================ */
(function () {
  'use strict';

  const GC = window.GameCommon;
  const $ = (s) => document.querySelector(s);

  /* ---------------- 史莱姆美美（首页同款 SVG + 表情） ---------------- */
  const MEIMEI_SVG =
    '<svg viewBox="0 0 260 150" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<g class="body-sway">' +
        '<circle class="slime-body" cx="125" cy="63" r="32" fill="#4a90e233" stroke="#4a90e2" stroke-width="2.2" />' +
        '<g class="head-rotate">' +
          '<g class="face-features">' +
            '<path class="eyebrow eyebrow-left" d="M109 40 Q115 36 121 40" stroke="#1a1a1a" stroke-width="2" stroke-linecap="round" fill="none" />' +
            '<path class="eyebrow eyebrow-right" d="M129 40 Q135 36 141 40" stroke="#1a1a1a" stroke-width="2" stroke-linecap="round" fill="none" />' +
            '<ellipse class="eye eye-left" cx="114" cy="51" rx="4.5" ry="5.5" stroke="#1a1a1a" stroke-width="2" fill="none" />' +
            '<ellipse class="eye eye-right" cx="136" cy="51" rx="4.5" ry="5.5" stroke="#1a1a1a" stroke-width="2" fill="none" />' +
            '<path class="mouth" d="M118 66 Q125 74 132 66" stroke="#1a1a1a" stroke-width="2.2" stroke-linecap="round" fill="none" />' +
            '<g class="arm arm-left"><path d="M99 62 Q85 65 78 55" stroke="#4a90e2" stroke-width="2.2" stroke-linecap="round" fill="none" /></g>' +
            '<g class="arm arm-right"><path d="M151 62 Q165 65 172 55" stroke="#4a90e2" stroke-width="2.2" stroke-linecap="round" fill="none" /></g>' +
          '</g>' +
        '</g>' +
      '</g>' +
    '</svg>';

  /* ---------------- 嫌疑人线条立绘 ---------------- */
  const BLOB = 'M50 14 C29 14 19 30 19 46 C19 64 31 76 50 76 C69 76 81 64 81 46 C81 30 71 14 50 14 Z';

  function suspectSvg(s) {
    const body = (d, fill) =>
      '<path d="' + d + '" fill="' + fill + '" stroke="' + s.color + '" stroke-width="2.6" stroke-linejoin="round"/>';
    const eyes = (x1, y1, x2, y2) =>
      '<ellipse cx="' + x1 + '" cy="' + y1 + '" rx="3.6" ry="4.6" fill="#1a1a1a"/>' +
      '<ellipse cx="' + x2 + '" cy="' + y2 + '" rx="3.6" ry="4.6" fill="#1a1a1a"/>';
    const smile = (x1, y1, x2, y2, y3) =>
      '<path d="M' + x1 + ' ' + y1 + ' Q' + (x1 + x2) / 2 + ' ' + y3 + ' ' + x2 + ' ' + y2 + '" stroke="#1a1a1a" stroke-width="2.2" stroke-linecap="round" fill="none"/>';
    let extra = '';

    if (s.kind === 'earl') {
      extra =
        '<path d="M30 22 Q30 6 44 6 Q48 1 52 6 Q66 6 66 22 L70 26 L26 26 Z" fill="#fff" stroke="#1a1a1a" stroke-width="2.2"/>' +
        '<path d="M26 26 L70 26" stroke="#1a1a1a" stroke-width="2"/>' +
        eyes(40, 46, 60, 46) +
        '<path d="M40 62 Q45 58 50 62 Q55 58 60 62" stroke="#1a1a1a" stroke-width="2" stroke-linecap="round" fill="none"/>';
    } else if (s.kind === 'king') {
      extra =
        '<path d="M34 24 L34 10 L42 16 L50 7 L58 16 L66 10 L66 24 Z" fill="#f2d94e" stroke="#1a1a1a" stroke-width="2" stroke-linejoin="round"/>' +
        eyes(40, 48, 60, 48) +
        smile(43, 62, 57, 62, 68);
    } else if (s.kind === 'boss') {
      extra =
        '<path d="M32 26 Q26 10 14 8" fill="none" stroke="#1a1a1a" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M68 26 Q74 10 86 8" fill="none" stroke="#1a1a1a" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M14 52 Q4 64 8 90 L18 84 Q20 68 22 58 Z" fill="#6b4d94" stroke="#1a1a1a" stroke-width="2"/>' +
        '<path d="M86 52 Q96 64 92 90 L82 84 Q80 68 78 56 Z" fill="#6b4d94" stroke="#1a1a1a" stroke-width="2"/>' +
        eyes(40, 46, 60, 46) +
        '<path d="M42 62 Q50 71 58 62" stroke="#1a1a1a" stroke-width="2.2" stroke-linecap="round" fill="none"/>';
    } else if (s.kind === 'knight') {
      extra =
        '<path d="M38 12 Q34 0 26 2" stroke="#1a1a1a" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
        '<path d="M62 12 Q66 0 74 2" stroke="#1a1a1a" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
        '<path d="M26 38 Q26 12 50 12 Q74 12 74 38 L74 48 Q50 58 26 48 Z" fill="#d9e4f2" stroke="#1a1a1a" stroke-width="2.2"/>' +
        '<circle cx="50" cy="7" r="3.2" fill="#e56b8a" stroke="#1a1a1a" stroke-width="1.5"/>' +
        eyes(40, 56, 60, 56) +
        smile(44, 68, 56, 68, 74);
    } else if (s.kind === 'shadow') {
      extra =
        '<ellipse cx="40" cy="46" rx="3.4" ry="5" fill="#fff" stroke="none"/>' +
        '<ellipse cx="60" cy="46" rx="3.4" ry="5" fill="#fff" stroke="none"/>' +
        '<path d="M45 60 Q50 64 55 60" stroke="#cfc3e8" stroke-width="2" stroke-linecap="round" fill="none"/>';
    } else if (s.kind === 'granny') {
      extra =
        '<ellipse cx="50" cy="20" rx="26" ry="8" fill="#f7e2b0" stroke="#1a1a1a" stroke-width="2"/>' +
        '<path d="M36 20 L42 6 L58 6 L64 20 Z" fill="#f7e2b0" stroke="#1a1a1a" stroke-width="2"/>' +
        '<circle cx="74" cy="34" r="7" fill="#b9b4ae" stroke="#1a1a1a" stroke-width="2"/>' +
        '<circle cx="40" cy="48" r="7" fill="none" stroke="#1a1a1a" stroke-width="1.8"/>' +
        '<circle cx="60" cy="48" r="7" fill="none" stroke="#1a1a1a" stroke-width="1.8"/>' +
        '<path d="M47 48 L53 48" stroke="#1a1a1a" stroke-width="1.8"/>' +
        eyes(40, 48, 60, 48) +
        smile(43, 62, 57, 62, 68);
    } else if (s.kind === 'cat') {
      extra =
        '<path d="M28 26 L19 8 L40 17 Z" fill="#e67e2233" stroke="#1a1a1a" stroke-width="2.2" stroke-linejoin="round"/>' +
        '<path d="M72 26 L81 8 L60 17 Z" fill="#e67e2233" stroke="#1a1a1a" stroke-width="2.2" stroke-linejoin="round"/>' +
        '<path d="M24 52 L10 50 M24 58 L10 60 M76 52 L90 50 M76 58 L90 60" stroke="#1a1a1a" stroke-width="1.8" stroke-linecap="round"/>' +
        '<path d="M36 72 L64 72 L66 92 Q50 101 34 92 Z" fill="#fff" stroke="#1a1a1a" stroke-width="1.8"/>' +
        '<path d="M50 80 C50 80 43 74 43 70 C43 66 47 64 50 66 C53 64 57 66 57 70 C57 74 50 80 50 80 Z" stroke="#e56b8a" stroke-width="1.6" fill="none"/>' +
        eyes(40, 48, 60, 48) +
        smile(43, 60, 57, 60, 66);
    } else if (s.kind === 'dj') {
      extra =
        '<path d="M28 32 Q28 10 50 10 Q72 10 72 32" fill="none" stroke="#1a1a1a" stroke-width="3" stroke-linecap="round"/>' +
        '<rect x="21" y="28" width="13" height="22" rx="4" fill="#4a90e233" stroke="#1a1a1a" stroke-width="2"/>' +
        '<rect x="66" y="28" width="13" height="22" rx="4" fill="#4a90e233" stroke="#1a1a1a" stroke-width="2"/>' +
        '<rect x="32" y="42" width="16" height="10" rx="3" fill="#2c3e50" stroke="#1a1a1a" stroke-width="1.8"/>' +
        '<rect x="52" y="42" width="16" height="10" rx="3" fill="#2c3e50" stroke="#1a1a1a" stroke-width="1.8"/>' +
        '<path d="M48 47 L52 47" stroke="#1a1a1a" stroke-width="1.8"/>' +
        smile(42, 62, 58, 62, 69) +
        '<path d="M84 82 L84 62 L96 60 L96 76" fill="none" stroke="#9b59b6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
    }

    let d = BLOB;
    let fill = s.color + '33';
    if (s.kind === 'shadow') {
      d = 'M50 12 C29 12 19 28 19 44 C19 62 30 72 44 75 L40 86 L50 79 L58 87 L58 75 C71 73 81 63 81 45 C81 28 71 12 50 12 Z';
      fill = s.color + 'cc';
    }
    return '<svg viewBox="0 0 100 130" fill="none">' +
      body(d, fill) +
      extra +
      '</svg>';
  }

  /* ---------------- 线索时间标签（用于推理笔记时间线） ---------------- */
  const CLUE_TIME = {
    '🍩 甜甜圈掉落走廊地面': '案发前',
    '👾 怪物冲出关卡跑进走廊': '案发前',
    '🍬 糖果召唤物残留在信物台面': '案发前',
    '🪖 窗台有尖角头盔磕碰印记': '案发前',
    '🌒 多名目击者见过他路过走廊': '案发时',
    '🌱 信物表面沾有农田泥土': '案发后',
    '🍰 信物沾有甜品奶油痕迹': '案发后',
    '🎵 案发时音乐中途暂停过一次': '案发时',
    '🪟 骑士承认蹲在窗台下捡糖': '案发前',
    '🎧 节拍DJ承认音乐是自己关的': '案发时',
    '🎹 节拍DJ承认拿走信物': '案发时',
    '👤 影子听见台面轻响与脚步声': '案发时',
    '👂 音乐停时走廊有台面轻响': '案发时',
    '🎧 台面旁有耳机线': '案发时',
    '🎧 骑士目击：音乐停时DJ弯腰': '案发时',
    '👁 影子目击：音乐停时有人取走信物': '案发时',
    '👀 婆婆目击：有人带着奶油与土去走廊': '案发前',
    '🐱 喵店长目击：戴耳机的人开过奶油罐': '案发后',
    '🍰 喵店长厨房少了一罐奶油': '案发后',
    '🎩 伯爵目击影子在走廊尽头': '案发时'
  };

  /* ---------------- 矛盾定义 ---------------- */
  const CONTRADICTIONS = [
    {
      id: 'dj_music',
      title: '「音乐暂停」与节拍DJ的口供',
      desc: '线索显示案发时音乐暂停过；节拍DJ先说“音乐一直没停”，被追问后又改口“设备重启”。',
      target: 'dj',
      valid: true,
      requires: { clues: ['🎵 案发时音乐中途暂停过一次'], suspects: ['dj'] },
      result: {
        line: '……行、行吧，你赢了。音乐确实是我关的——但我只想让大家再多待一会儿！',
        expr: 'flustered',
        clue: '🎧 节拍DJ承认音乐是自己关的'
      }
    },
    {
      id: 'knight_window',
      title: '「窗台身影」：小史莱姆王 vs 小蛋糕骑士',
      desc: '史莱姆王说看见骑士蹲在窗台下捡东西；骑士说自己只是踮脚看了一眼。',
      target: 'knight',
      valid: true,
      requires: { clues: ['👾 怪物冲出关卡跑进走廊', '🪖 窗台有尖角头盔磕碰印记'], suspects: ['slimeKing', 'knight'] },
      result: {
        line: '……好吧，我蹲了！我在窗台下捡大魔王小弟掉的那颗糖……顺手放回了窗台。真的没碰信物！',
        expr: 'flustered',
        clue: '🪟 骑士承认蹲在窗台下捡糖'
      }
    },
    {
      id: 'minion_twice',
      title: '「小弟两趟」：奶油伯爵 vs 史莱姆大魔王',
      desc: '伯爵看见大魔王的小弟在走廊跑了两趟；大魔王说小弟只去了一趟。',
      target: 'slimeBoss',
      valid: false,
      requires: { clues: ['🍩 甜甜圈掉落走廊地面', '🍬 糖果召唤物残留在信物台面'], suspects: ['earl', 'slimeBoss'] },
      result: {
        line: '哼！第一趟是去捡糖果，第二趟是本王让它把糖果放回台面——伯爵看岔了而已。',
        expr: 'guarded'
      }
    },
    {
      id: 'cream_soil',
      title: '「奶油与泥土」：农场婆婆 vs 喵店长',
      desc: '婆婆说信物上的土是新土、她没去走廊；喵店长说厨房奶油少了一罐。',
      target: 'cat',
      valid: false,
      requires: { clues: ['🌱 信物表面沾有农田泥土', '🍰 信物沾有甜品奶油痕迹'], suspects: ['granny', 'cat'] },
      result: {
        line: '喵……婆婆的土和本店长的奶油都是被偷的，我们俩也是受害者喵！',
        expr: 'guarded'
      }
    },
    {
      id: 'table_sound',
      title: '「台面轻响」：美美的影子 vs 走廊动静',
      desc: '影子在音乐暂停时听见台面有东西被拿走的轻响；节拍DJ说自己在调试设备。',
      target: 'dj',
      valid: true,
      requires: { clues: ['👤 影子听见台面轻响与脚步声', '🎵 案发时音乐中途暂停过一次'], suspects: ['shadow', 'dj'] },
      result: {
        line: '……够了。音乐是我关的，信物也是我拿的……我只是，不想让这场生日冒险结束。',
        expr: 'teary',
        clue: '🎹 节拍DJ承认拿走信物'
      }
    }
  ];

  /* ---------------- 嫌疑人配置 ---------------- */
  const SUSPECTS = [
    {
      id: 'earl',
      name: '奶油伯爵',
      game: '奶油转盘',
      color: '#e56b8a',
      kind: 'earl',
      culprit: false,
      rounds: [
        {
          text: '哟，小侦探又来了？我今晚就在转盘房间摆弄糖果道具，可没空去走廊闲逛。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '你这侦探服可真精神。要来块糖吗？我请客！', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '走廊？我也就是给客人递托盘时路过门口一下，别的什么都不知道。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '喂喂，你该不会怀疑我吧？我堂堂奶油伯爵，会稀罕一枚信物？', trust: -8, next: 1 }
          ]
        },
        {
          text: '……被你问得没法子了。我承认，我端托盘递到走廊门口，还跟守门的小怪说了两句话。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '那托盘里装的是给客人的甜甜圈，甜得很，你要来一个吗？', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '哦对了，托盘上少了一只甜甜圈！我当时还纳闷，原来掉在走廊地上了……', clue: '🍩 甜甜圈掉落走廊地面', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '你什么意思？你是说甜甜圈是偷信物的记号？可笑！', trust: -8, next: 2 }
          ]
        },
        {
          text: '好了好了，我的底都交代完了。你再去问问别人吧。',
          expr: 'relieved',
          hidden: {
            reply: '看你这么认真，我再告诉你一件事：我递托盘时，看见美美的影子在走廊尽头一晃而过。……可别告诉它是我说的。',
            clue: '🎩 伯爵目击影子在走廊尽头',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '哎呀，说这么多话，嗓子都干了。你要不要尝尝车儿的特制小甜水？', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '不过说实话……我觉得喵店长最可疑，她店里的奶油用得最多，信物上的奶油搞不好就是她的！', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '我作证，节拍DJ 整晚都在放歌！他怎么可能偷信物？……虽然音乐中间好像确实断了一下。', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '喂喂喂！我可没偷！我的甜甜圈是掉在走廊，可那能证明什么？……倒是你，别被那个放歌的带偏了！'
    },
    {
      id: 'slimeKing',
      name: '小史莱姆王',
      game: '泡泡割草 · 一号BOSS',
      color: '#e74c8b',
      kind: 'king',
      culprit: false,
      rounds: [
        {
          text: '呜哇！我整晚都在草地关卡刷怪，一步都没离开过！',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '呜哇，你也是来刷怪的吗？要不要一起？', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '……草地关卡的怪可多了，我忙着呢，哪有空去别的地方。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '呜哇，你该不会怀疑我吧？！', trust: -8, next: 1 }
          ]
        },
        {
          text: '……呜哇，其实有一只泡泡史莱姆冲出了关卡，我追着它跑进了走廊，把它拽了回来。',
          expr: 'flustered',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '那只泡泡怪可调皮了，追得我满头汗！', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '就一小会儿！我拽完立刻回草地了！对了，追到走廊时，我看见骑士蹲在窗台下面，好像在捡什么。', clue: '👾 怪物冲出关卡跑进走廊', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '你、你不会以为我借追怪偷信物吧？呜哇！', trust: -8, next: 2 }
          ]
        },
        {
          text: '呜哇……我真的只是追了个怪。',
          expr: 'guarded',
          hidden: {
            reply: '呜哇……其实我有点怕黑，追怪回来的时候，是靠着车儿的光才敢走的。车儿的光，总是很温柔。',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '呜哇，追怪也很累的！', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '我追怪的时候音乐正好停了，走廊安静得吓人，我就听见台子那边传来一声轻响……吓得我赶紧跑回去了。', clue: '👂 音乐停时走廊有台面轻响', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '你、你干嘛盯着我！我什么都没拿！倒是大魔王，他让小弟在走廊跑了好几趟捡糖果，我看他最可疑！', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '呜哇！冤枉！我追怪而已！……我看骑士才可疑，他自己都承认蹲在窗台下了！'
    },
    {
      id: 'slimeBoss',
      name: '史莱姆大魔王',
      game: '泡泡割草 · 进阶BOSS',
      color: '#8e44ad',
      kind: 'boss',
      culprit: false,
      rounds: [
        {
          text: '哼。我对那枚信物毫无兴趣。我在测试召唤技能，别烦我。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '哼，你要是闲着，可以看我召唤糖果。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '……测试召唤很耗魔力，我一直在房间里专心练习。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '哼，想怀疑本王？不自量力。', trust: -8, next: 1 }
          ]
        },
        {
          text: '……你说台面上有我的糖果召唤物？那是测试时召唤过头，糖果滚到走廊那边去了。',
          expr: 'flustered',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '糖果召唤出来又甜又吵，烦死了。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '我让小弟去捡的，小弟跑了一趟就回来了，干干净净。', clue: '🍬 糖果召唤物残留在信物台面', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '你是在暗示本王说谎？哼！', trust: -8, next: 2 }
          ]
        },
        {
          text: '哼，本王行得正坐得直。',
          expr: 'guarded',
          hidden: {
            reply: '……既然你诚心诚意地发问，本王就大发慈悲告诉你：小弟捡糖果时，看见台面上的信物旁边，有一副耳机线垂到地上。',
            clue: '🎧 台面旁有耳机线',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '哼，影子那种东西，连实体都没有，也能当守护者？', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '……不过本王倒是注意到，伯爵递给走廊的小怪一只甜甜圈，小怪没接住，掉地上了。', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '哼！本王行得正坐得直。倒是美美的影子，总在走廊里飘来飘去，鬼鬼祟祟，我看它才可疑！', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '哼！本王没偷！……你该去问问那个影子，它总在走廊晃悠！'
    },
    {
      id: 'knight',
      name: '小蛋糕骑士',
      game: '糖果屋肉鸽 · 小怪首领',
      color: '#a8c8e8',
      kind: 'knight',
      culprit: false,
      rounds: [
        {
          text: '我在下层平台巡逻了一整天，从来没有上楼。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '巡逻……是我的职责。嗯。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '楼上的事，我一概不知。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '你、你为什么盯着我的头盔看？', trust: -8, next: 1 }
          ]
        },
        {
          text: '……窗台上那个印记？那是我探头看走廊时，头盔蹭到的。',
          expr: 'flustered',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '头盔有点重，蹭到东西是常有的事……', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '就看了一眼！真的！不过……我看到史莱姆王追着怪物冲进走廊，跑得飞快。', clue: '🪖 窗台有尖角头盔磕碰印记', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '你、你别过来！我什么都不知道！', trust: -8, next: 2 }
          ]
        },
        {
          text: '呜……我、我胆子小，你别吓我。',
          expr: 'guarded',
          hidden: {
            reply: '……既然你这么温柔地问，我告诉你：我探头时，看见节拍DJ 的耳机线垂在走廊台子边，音乐一停，他就弯下了腰……我、我没敢再看。',
            clue: '🎧 骑士目击：音乐停时DJ弯腰',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '巡逻的时候，车儿的光照在我头盔上，可亮了。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '其实……我捡到了大魔王小弟掉的一颗糖，顺手放回了窗台上。就、就这一件事，没别的了。', clue: '🍬 骑士捡到糖果放回窗台', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '我、我觉得是史莱姆王在污蔑我！他自己追怪追到走廊，嫌疑最大！', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '不、不是我！我胆子最小了！……史莱姆王追怪的时候，说不定顺手就拿了！'
    },
    {
      id: 'shadow',
      name: '美美的影子',
      game: '糖果屋肉鸽 · 最终BOSS',
      color: '#6b4d94',
      kind: 'shadow',
      culprit: false,
      rounds: [
        {
          text: '我一直驻守在BOSS房间，等待玩家前来闯关。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '……你也在等那道光吗？', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '影子不会离开自己的房间。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '……你在怀疑影子？', trust: -8, next: 1 }
          ]
        },
        {
          text: '……我承认，我路过过走廊。但只是远远地，跟着车儿的光走。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '车儿，是我们这个世界唯一的光。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '很多目击者看见我路过走廊？呵……影子本来就跟着光走。我只是远远地，确认那道光还好好的。', clue: '🌒 多名目击者见过他路过走廊', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '我没有碰信物。一次都没有。', trust: -8, next: 2 }
          ]
        },
        {
          text: '……我的世界里，光只有车儿。信物对我来说，毫无意义。',
          expr: 'teary',
          hidden: {
            reply: '……我看见那个身影了。戴着耳机，弯腰拿走了台子上的东西。音乐，是他自己关的。',
            clue: '👁 影子目击：音乐停时有人取走信物',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '影子不需要光亮以外的任何东西。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '音乐停下来的那一阵，我正好在走廊。我听见台子上有东西被拿走的轻响，还有一个很轻的脚步声。', clue: '👤 影子听见台面轻响与脚步声', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '……随你怎么想。我没有偷。', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '……不是我。影子不会偷东西。……倒是那位放歌的，音乐停时他就在台子旁边。'
    },
    {
      id: 'granny',
      name: '农场婆婆',
      game: '小小农场',
      color: '#6fae4f',
      kind: 'granny',
      culprit: false,
      rounds: [
        {
          text: '婆婆我在菜地打理庄稼，一整天都没外出。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '哎呀，年轻人，要不要尝尝婆婆新摘的胡萝卜？', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '地里的事忙都忙不完呢。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '哎哟，你该不会怀疑婆婆吧？', trust: -8, next: 1 }
          ]
        },
        {
          text: '信物上沾着我的土？！可婆婆我没碰过信物呀！',
          expr: 'flustered',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '婆婆种了一辈子地，可从没偷过东西。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '那土是湿的新土！我那晚压根没去走廊，一定是有人偷了我田里的土抹上去的，想嫁祸给婆婆！', clue: '🌱 信物表面沾有农田泥土', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '哎哟，气死婆婆了！', trust: -8, next: 2 }
          ]
        },
        {
          text: '哎哟，这世道，连婆婆都有人嫁祸。',
          expr: 'guarded',
          hidden: {
            reply: '……婆婆悄悄告诉你：那天晚上，我看到有个人影，拎着一罐奶油和一捧土，往走廊去了。天黑，婆婆只看到一副耳机。',
            clue: '👀 婆婆目击：有人带着奶油与土去走廊',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '车儿的光照在田里，庄稼长得可好啦。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '婆婆倒是想起来，喵店长的厨房奶油少了一罐，店长急得喵喵叫。', clue: '🍰 喵店长厨房少了一罐奶油', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '你、你别老盯着婆婆！去问问那个放歌的！他音乐一停，走廊就没人敢说话，多可疑！', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '哎哟，冤枉死婆婆了！……婆婆的土是被偷的！你去看看喵店长的奶油罐！'
    },
    {
      id: 'cat',
      name: '喵店长',
      game: '果冻甜品店',
      color: '#e67e22',
      kind: 'cat',
      culprit: false,
      rounds: [
        {
          text: '喵～我一直在店铺里做餐食，忙得脚不沾地。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '喵～要尝尝新出炉的布丁吗？', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '后厨和柜台两点一线喵。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '喵？！你怀疑本店长？', trust: -8, next: 1 }
          ]
        },
        {
          text: '喵？！信物上有奶油？可我端出去的甜品都是打包好的！',
          expr: 'flustered',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '我的奶油都是当天现打的，可新鲜了。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '除非……有人顺走了我厨房的奶油！我厨房的奶油罐盖子，今晚确实被人打开过喵！', clue: '🍰 信物沾有甜品奶油痕迹', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '喵喵喵！冤枉！', trust: -8, next: 2 }
          ]
        },
        {
          text: '喵……本店长清清白白。',
          expr: 'guarded',
          hidden: {
            reply: '喵……本店长偷偷告诉你：奶油罐的盖子，是被戴着耳机的人打开的喵。虽然只看到手，但猫的眼睛可是很尖的！',
            clue: '🐱 喵店长目击：戴耳机的人开过奶油罐',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '车儿的光把甜品照得亮晶晶的，喵～', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '喵！我倒是觉得，转盘房那位整天拿甜甜圈喂人的伯爵最可疑！甜甜圈都掉在走廊了喵！', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '喵！你们别互相怀疑了，去查查谁的音乐停过吧！那声音，喵的，一听就不对劲！', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '喵！本店长清清白白！……甜甜圈是伯爵的，泥土是婆婆田里的，你们问他们去喵！'
    },
    {
      id: 'dj',
      name: '节拍DJ',
      game: '炫彩节奏3D',
      color: '#4a90e2',
      kind: 'dj',
      culprit: true,
      rounds: [
        {
          text: '嘿～我一直在盯轨道节拍，沉浸音乐，外面发生什么？完全不知道。',
          expr: 'calm',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '要不要来听听我新调的音轨？超带感！', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '我的世界只有音乐和节拍，哪儿也没去。', trust: 2, next: 1 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '嘿？你该不会怀疑我吧？', trust: -8, next: 1 }
          ]
        },
        {
          text: '……你们说案发时音乐停过一次？那是设备调试！重启了一下！',
          expr: 'flustered',
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '音箱过热嘛，常有的事。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '真的只是设备问题！重启一下就好了！', clue: '🎵 案发时音乐中途暂停过一次', trust: 2, next: 2 },
            { type: 'probe', label: '⚡ 试探质疑', reply: '别、别问了！设备问题而已！', trust: -8, next: 2 }
          ]
        },
        {
          text: '……你们非要逼我说吗？',
          expr: 'teary',
          hidden: {
            reply: '……你愿意这么温柔地问我，我很开心。其实我害怕的不是被抓住，是散场。音乐一停，大家就要走了……',
            trust: 10
          },
          ask: [
            { type: 'daily', label: '☕ 日常问话', reply: '我……我只是想让那首歌，再多留一会儿。', trust: 6 },
            { type: 'detail', label: '🔍 追问细节', reply: '音乐是我关的……因为我听见你们说要集齐信物开门离开。我不想让这场生日冒险结束。', trust: 2, finish: true },
            { type: 'probe', label: '⚡ 试探质疑', reply: '别、别问了！我、我什么都没拿！真的！', trust: -8, finish: true }
          ]
        }
      ],
      rebuttal: '嘿……音乐暂停只是设备问题，真的。'
    }
  ];

  /* ---------------- 开场 / 独白 / 提示 ---------------- */
  const INTRO = [
    { who: 'meimei', expr: 'terrified', text: '不好了不好了！第八扇门的封印信物——不见了！' },
    { who: 'meimei', expr: 'worried', text: '八位守护者都说不是自己……可信物总不会自己长腿跑掉。' },
    { who: 'meimei', expr: 'curious', text: '温和地问话能赢得信任；强硬质问和频繁异议，会让大家戒备哦。' },
    { who: 'meimei', expr: 'smile', text: '所有证词都会自动记进【推理笔记】。找出两处互相矛盾的证词，就能使用【异议】啦！' }
  ];

  const CONFESSION = [
    { who: 'dj', expr: 'teary', text: '……被你们找到了。是我偷的。' },
    { who: 'dj', expr: 'teary', text: '我戴着耳机，听见你们在走廊里准备集齐信物、推开最终之门的欢呼声。' },
    { who: 'dj', expr: 'flustered', text: '只要第八扇门还锁着，这场生日冒险就不会结束，你们就还会留在这个世界里……我不想让大家散场。' },
    { who: 'dj', expr: 'teary', text: '对不起……是我太害怕结束了。封印信物，我还给你。' },
    { who: 'meimei', expr: 'worried', text: '原来是这样……你只是舍不得大家离开呀。' },
    { who: 'meimei', expr: 'smile', text: '可是冒险不结束，新的冒险就不会开始。门后的惊喜，还等着我们呢！' },
    { who: 'meimei', expr: 'curious', text: '谢谢你愿意把信物还回来。我们一起，去推开最终之门吧！' }
  ];

  function getHintText() {
    const q = state.questionedCount();
    const c = state.contradictions.length;
    const stuck = state.hintClicks >= 4 || state.wrongAccusations > 0 || (q >= 8 && c >= 2);
    if (stuck) {
      return '音乐停下的那一瞬间……走廊里到底发生了什么？去问问那位放歌的守护者，还有那位总是跟着光的影子。';
    }
    if (q < 3) {
      return '先挨个问问八位守护者吧～温和一点问，他们会更愿意说真话。';
    }
    if (c < 2) {
      return '把证词和线索都记进【推理笔记】里，找出互相矛盾的地方——找出两处矛盾，就能使用【异议】了。';
    }
    return '笔记里已经有两处矛盾了……试试用【异议】逼问说谎的人，但别太频繁，小心对方戒备。';
  }

  /* ---------------- 状态 ---------------- */
  const state = {
    trust: {},
    mood: {},
    questioned: {},
    hiddenHeard: {},
    clues: [],
    contradictions: [],
    usedObjections: [],
    objUnlocked: false,
    wrongAccusations: 0,
    solved: false,
    current: null,
    scriptMode: false,
    scriptQueue: [],
    scriptDone: null,
    scriptText: '',
    hintClicks: 0,
    testimonies: {},
    askCount: {},
    questionedCount: function () { return Object.keys(this.questioned).length; }
  };

  SUSPECTS.forEach(function (s) {
    state.trust[s.id] = 50;
    state.mood[s.id] = 'calm';
    state.askCount[s.id] = 0;
  });

  const suspectById = (id) => SUSPECTS.find((s) => s.id === id) || null;
  const contradictionById = (id) => CONTRADICTIONS.find((c) => c.id === id) || null;

  /* ---------------- DOM 引用 ---------------- */
  const corridor = $('#corridor');
  const colLeft = $('#suspectColLeft');
  const colRight = $('#suspectColRight');
  const questionedCountEl = $('#questionedCount');
  const clueCountEl = $('#clueCount');
  const contraCountEl = $('#contraCount');
  const clueChips = $('#clueChips');
  const accuseBtn = $('#accuseBtn');
  const noteBtn = $('#noteBtn');
  const objBtn = $('#objBtn');
  const guideBtn = $('#guideBtn');
  const vnDialogue = $('#vnDialogue');
  const vnAvatar = $('#vnAvatar');
  const vnName = $('#vnName');
  const vnMood = $('#vnMood');
  const vnTrust = $('#vnTrust');
  const vnText = $('#vnText');
  const vnQuestions = $('#vnQuestions');
  const vnClose = $('#vnClose');
  const solvedMask = $('#solvedMask');
  const solvedBtn = $('#solvedBtn');

  let typingTimer = null;
  let advanceTimer = null;
  let typing = false;

  function abortTimers() {
    if (typingTimer) { clearInterval(typingTimer); typingTimer = null; }
    if (advanceTimer) { clearTimeout(advanceTimer); advanceTimer = null; }
    typing = false;
  }

  /* ---------------- 情绪 / 信任 ---------------- */
  const MOOD_META = {
    calm: { badge: '🙂', label: '平静' },
    flustered: { badge: '😅', label: '慌乱' },
    guarded: { badge: '😧', label: '戒备' }
  };
  const EXPR_META = {
    calm: { badge: '', cls: '' },
    flustered: { badge: '😅', cls: 'flustered' },
    teary: { badge: '😢', cls: 'teary' },
    relieved: { badge: '🙂', cls: 'relieved' },
    panicked: { badge: '😱', cls: 'flustered' }
  };

  function setMood(id, mood) {
    state.mood[id] = mood;
    renderCards();
  }

  function setTrust(id, delta) {
    if (!delta) return;
    state.trust[id] = Math.max(0, Math.min(100, state.trust[id] + delta));
    if (state.mood[id] === 'guarded' && state.trust[id] >= 45) state.mood[id] = 'calm';
    renderCards();
    if (state.current && state.current.suspectId === id) renderMeta(id);
  }

  function heartsFor(trust) {
    return Math.max(0, Math.min(5, Math.round(trust / 20)));
  }

  function heartsHtml(trust) {
    const n = heartsFor(trust);
    let h = '';
    for (let i = 0; i < 5; i++) h += '<span class="heart' + (i < n ? ' on' : ' off') + '">♥</span>';
    return h;
  }

  /* ---------------- 线索 / 矛盾 ---------------- */
  function unlockClue(text) {
    if (state.clues.indexOf(text) === -1) {
      state.clues.push(text);
      renderClues();
      renderProgress();
      updateContradictions();
      GC.toast('笔记新增线索：' + text, 'good');
    }
  }

  function requiresMet(c) {
    const okC = c.requires.clues.every(function (t) { return state.clues.indexOf(t) !== -1; });
    const okS = c.requires.suspects.every(function (s) { return state.questioned[s]; });
    return okC && okS;
  }

  function updateContradictions() {
    CONTRADICTIONS.forEach(function (c) {
      if (state.contradictions.indexOf(c.id) !== -1) return;
      if (!requiresMet(c)) return;
      state.contradictions.push(c.id);
      GC.toast('推理笔记新增矛盾：' + c.title, 'good');
      if (state.contradictions.length >= 2 && !state.objUnlocked) {
        state.objUnlocked = true;
        GC.toast('已解锁【异议】！在笔记里比对矛盾后使用吧', 'good');
      }
      renderProgress();
    });
  }

  function recordTestimony(suspectId, text) {
    if (!text) return;
    if (!state.testimonies[suspectId]) state.testimonies[suspectId] = [];
    if (state.testimonies[suspectId].indexOf(text) === -1) state.testimonies[suspectId].push(text);
  }

  function canObject() { return state.contradictions.length >= 2; }
  function canAccuse() { return state.contradictions.length >= 2; }

  /* ---------------- 渲染 ---------------- */
  function renderProgress() {
    questionedCountEl.textContent = String(state.questionedCount());
    clueCountEl.textContent = String(state.clues.length);
    contraCountEl.textContent = String(state.contradictions.length);
    accuseBtn.classList.toggle('disabled', !canAccuse());
    objBtn.classList.toggle('disabled', !canObject());
  }

  function renderClues() {
    clueChips.innerHTML = '';
    state.clues.forEach(function (c) {
      const chip = document.createElement('span');
      chip.className = 'clue-chip';
      chip.textContent = c;
      clueChips.appendChild(chip);
    });
  }

  function renderCards() {
    colLeft.innerHTML = '';
    colRight.innerHTML = '';
    SUSPECTS.forEach(function (s, i) {
      const card = document.createElement('div');
      card.className = 'suspect-card' +
        (state.questioned[s.id] ? ' done' : '') +
        (state.solved ? ' cleared' : '') +
        (state.mood[s.id] !== 'calm' ? ' mood-' + state.mood[s.id] : '');
      card.dataset.id = s.id;
      const moodBadge = MOOD_META[state.mood[s.id]].badge;
      card.innerHTML =
        suspectSvg(s) +
        '<div class="suspect-name">' + s.name + '</div>' +
        '<div class="suspect-hearts">' + heartsHtml(state.trust[s.id]) + '</div>' +
        '<div class="suspect-game">' + s.game + '</div>' +
        '<div class="suspect-status">' +
        (state.solved ? '已澄清 ✓' : (state.questioned[s.id] ? '已盘问 ✓ ' + moodBadge : '未盘问')) +
        '</div>';
      card.addEventListener('click', function () { startQuestion(s.id); });
      (i < 4 ? colLeft : colRight).appendChild(card);
    });
  }

  function renderMeta(suspectId) {
    const m = MOOD_META[state.mood[suspectId]];
    vnMood.textContent = '状态：' + m.label + ' ' + m.badge;
    vnTrust.innerHTML = heartsHtml(state.trust[suspectId]);
  }

  /* ---------------- 对话引擎 ---------------- */
  function setSpeaker(speaker, expr, name) {
    const meta = EXPR_META[expr] || EXPR_META.calm;
    const isSlime = speaker === 'meimei';
    vnAvatar.className = 'vn-avatar' +
      (isSlime ? '' : ' suspect') +
      (meta.cls ? ' ' + meta.cls : '') +
      (isSlime ? ' expression-' + (expr || 'smile') : '');
    vnAvatar.innerHTML =
      (isSlime ? MEIMEI_SVG : suspectSvg(suspectById(speaker))) +
      (meta.badge ? '<span class="expr-badge">' + meta.badge + '</span>' : '');
    vnName.textContent = name || (isSlime ? '美美' : suspectById(speaker).name);
    vnName.style.color = isSlime ? '#4a90e2' : suspectById(speaker).color;
    vnName.style.borderColor = isSlime ? '#4a90e2' : suspectById(speaker).color;
    if (isSlime) {
      vnMood.textContent = '';
      vnTrust.innerHTML = '';
    } else {
      renderMeta(speaker);
    }
    vnDialogue.style.display = 'flex';
  }

  function typeText(text) {
    abortTimers();
    vnText.textContent = '';
    let i = 0;
    typing = true;
    typingTimer = setInterval(function () {
      i++;
      vnText.textContent = text.slice(0, i);
      if (i >= text.length) {
        clearInterval(typingTimer);
        typingTimer = null;
        typing = false;
      }
    }, 22);
  }

  function renderQuestions(asks) {
    vnQuestions.innerHTML = '';
    (asks || []).forEach(function (ask, i) {
      const el = document.createElement('button');
      el.className = 'q-btn' + (ask.heart ? ' heart' : '');
      el.textContent = ask.label;
      el.addEventListener('click', function () {
        GC.playClick();
        handleAsk(i);
      });
      vnQuestions.appendChild(el);
    });
  }

  /* 本轮可用的问话选项：低信任会隐藏线索，信任足够追加隐藏口供 */
  function effectiveAsks(suspect, round, idx) {
    const low = state.trust[suspect.id] < 30;
    let asks = round.ask.map(function (a) {
      if (low && a.clue) {
        return Object.assign({}, a, {
          reply: '（戒备地看了你一眼，移开视线）……这事儿，我没别的可说了。',
          clue: null,
          locked: true
        });
      }
      return a;
    });
    // 被错误指认后：关键轮结束后先进入反驳轮
    if (suspect.rebuttalAdded && idx === suspect.rounds.length - 2) {
      asks = asks.map(function (a) {
        if (a.type === 'detail' || a.type === 'probe') {
          return Object.assign({}, a, { next: suspect.rounds.length - 1 });
        }
        return a;
      });
    }
    if (round.hidden && idx === suspect.rounds.length - 1 &&
        state.trust[suspect.id] >= 70 && !state.hiddenHeard[suspect.id]) {
      asks.push({
        type: 'heart',
        label: '💛 推心置腹（信任足够）',
        reply: round.hidden.reply,
        clue: round.hidden.clue || null,
        trust: round.hidden.trust || 10,
        heart: true
      });
    }
    return asks;
  }

  function showRound(suspect, idx) {
    const round = suspect.rounds[idx];
    recordTestimony(suspect.id, round.text);
    if (idx === 1 && !state.questioned[suspect.id]) {
      state.questioned[suspect.id] = true;
      renderCards();
      renderProgress();
      updateContradictions();
    }
    state.current = { suspectId: suspect.id, roundIdx: idx };
    setSpeaker(suspect.id, round.expr, suspect.name);
    typeText(round.text);
    renderQuestions(effectiveAsks(suspect, round, idx));
  }

  function handleAsk(i) {
    if (!state.current) return;
    const suspect = suspectById(state.current.suspectId);
    const round = suspect.rounds[state.current.roundIdx];
    const asks = effectiveAsks(suspect, round, state.current.roundIdx);
    const ask = asks[i];
    if (!ask) return;
    const askId = suspect.id + ':' + state.current.roundIdx + ':' + ask.type;

    state.askCount[suspect.id]++;
    setTrust(suspect.id, ask.trust || 0);

    // 情绪变化
    if (ask.type === 'probe') {
      if (suspect.culprit && state.current.roundIdx >= 1) setMood(suspect.id, 'flustered');
      else setMood(suspect.id, 'guarded');
    } else if (ask.type === 'heart') {
      state.hiddenHeard[suspect.id] = true;
      setMood(suspect.id, 'calm');
    } else if (ask.type === 'daily' && state.mood[suspect.id] === 'guarded' && state.trust[suspect.id] >= 45) {
      setMood(suspect.id, 'calm');
    }

    recordTestimony(suspect.id, ask.reply);
    if (ask.clue) unlockClue(ask.clue);

    const expr = ask.expr || (ask.type === 'probe' ? 'flustered' : (ask.type === 'heart' ? 'relieved' : round.expr));
    setSpeaker(suspect.id, expr, suspect.name);
    typeText(ask.reply);
    renderQuestions([]);

    const delay = 900;
    if (ask.next !== undefined) {
      advanceTimer = setTimeout(function () {
        if (!state.current || state.current.suspectId !== suspect.id) return;
        if (ask.next >= suspect.rounds.length) {
          closeDialogue();
          return;
        }
        showRound(suspect, ask.next);
      }, delay);
      return;
    }
    if (ask.finish || state.current && state.current.roundIdx >= suspect.rounds.length - 1) {
      advanceTimer = setTimeout(function () {
        if (!state.current || state.current.suspectId !== suspect.id) return;
        closeDialogue();
      }, delay + 400);
      return;
    }
    // 日常问话：停留，重新展示本轮
    advanceTimer = setTimeout(function () {
      if (!state.current || state.current.suspectId !== suspect.id || state.current.roundIdx !== suspect.rounds.indexOf(round)) return;
      showRound(suspect, suspect.rounds.indexOf(round));
    }, delay);
  }

  function startQuestion(id) {
    if (state.solved) return;
    const suspect = suspectById(id);
    if (!suspect) return;
    GC.playClick();
    abortTimers();
    state.scriptMode = false;
    state.scriptQueue = [];
    showRound(suspect, 0);
  }

  function closeDialogue() {
    abortTimers();
    state.current = null;
    state.scriptMode = false;
    state.scriptQueue = [];
    vnQuestions.innerHTML = '';
    vnDialogue.style.display = 'none';
  }

  /* ---------------- 脚本对话（开场 / 独白） ---------------- */
  function playScript(lines, onDone) {
    state.scriptMode = true;
    state.scriptQueue = lines.slice();
    state.scriptDone = onDone || null;
    nextScriptLine();
  }

  function nextScriptLine() {
    abortTimers();
    if (!state.scriptQueue.length) {
      state.scriptMode = false;
      const done = state.scriptDone;
      state.scriptDone = null;
      if (done) done();
      return;
    }
    const line = state.scriptQueue.shift();
    state.scriptText = line.text;
    const isSlime = line.who === 'meimei';
    setSpeaker(isSlime ? 'meimei' : line.who, line.expr, isSlime ? '美美' : suspectById(line.who).name);
    typeText(line.text);
  }

  /* ---------------- 提示 / 笔记 / 异议 / 指认 ---------------- */
  function showHint() {
    GC.playClick();
    state.hintClicks++;
    state.scriptMode = false;
    state.scriptQueue = [];
    setSpeaker('meimei', state.hintClicks >= 4 ? 'worried' : 'curious', '美美');
    typeText(getHintText());
    renderQuestions([]);
  }

  function openNotebook() {
    GC.playClick();
    const mask = document.createElement('div');
    mask.className = 'accuse-mask';
    const modal = document.createElement('div');
    modal.className = 'accuse-modal note-modal';

    // 时间线
    const buckets = { '案发前': [], '案发时': [], '案发后': [] };
    state.clues.forEach(function (t) {
      const w = CLUE_TIME[t] || '案发时';
      if (!buckets[w]) buckets[w] = [];
      buckets[w].push(t);
    });
    let timelineHtml = '<div class="note-sec"><h4>🕐 作案时间线（据证词推断）</h4>';
    ['案发前', '案发时', '案发后'].forEach(function (w) {
      timelineHtml += '<div class="note-row"><b>' + w + '</b><span>' +
        (buckets[w].length ? buckets[w].join('、') : '（暂无）') + '</span></div>';
    });
    timelineHtml += '</div>';

    // 矛盾
    let contraHtml = '<div class="note-sec"><h4>⚡ 证词矛盾（' + state.contradictions.length + '/5）</h4>';
    if (state.contradictions.length) {
      state.contradictions.forEach(function (cid) {
        const c = contradictionById(cid);
        if (!c) return;
        contraHtml += '<div class="note-contra"><b>' + c.title + '</b><p>' + c.desc + '</p></div>';
      });
    } else {
      contraHtml += '<p class="note-empty">拼出两处互相矛盾的证词，即可使用【异议】。</p>';
    }
    contraHtml += '</div>';

    // 线索
    let clueHtml = '<div class="note-sec"><h4>🔎 关键线索（' + state.clues.length + '）</h4>';
    clueHtml += state.clues.length
      ? state.clues.map(function (c) { return '<span class="clue-chip">' + c + '</span>'; }).join('')
      : '<p class="note-empty">还没有线索。多追问细节试试。</p>';
    clueHtml += '</div>';

    // 证词
    let testiHtml = '<div class="note-sec"><h4>🗒 证词记录</h4>';
    SUSPECTS.forEach(function (s) {
      const lines = state.testimonies[s.id] || [];
      testiHtml += '<div class="note-suspect"><b>' + s.name + '</b>' +
        (lines.length ? '<ul>' + lines.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>' : '<span class="note-empty">（尚未盘问）</span>') +
        '</div>';
    });
    testiHtml += '</div>';

    modal.innerHTML = '<h3>📓 推理笔记</h3>' + timelineHtml + contraHtml + clueHtml + testiHtml;
    const close = document.createElement('button');
    close.className = 'accuse-cancel';
    close.textContent = '合上笔记';
    close.addEventListener('click', function () {
      mask.remove();
      GC.playClick();
    });
    modal.appendChild(close);
    mask.appendChild(modal);
    document.body.appendChild(mask);
  }

  function playObjectionFx(valid) {
    const fx = document.createElement('div');
    fx.className = 'obj-fx' + (valid ? '' : ' reject');
    fx.textContent = valid ? '异议！' : '驳回！';
    document.body.appendChild(fx);
    setTimeout(function () { fx.remove(); }, 1400);
  }

  function openObjection() {
    GC.playClick();
    if (!canObject()) {
      GC.toast('还需要两处以上的矛盾证词才能使用【异议】', 'bad');
      return;
    }
    const mask = document.createElement('div');
    mask.className = 'accuse-mask';
    const modal = document.createElement('div');
    modal.className = 'accuse-modal';
    modal.innerHTML = '<h3>⚡ 异议！</h3><p>哪条证词互相矛盾？选一条进行反驳。</p>';
    const grid = document.createElement('div');
    grid.className = 'accuse-grid';
    state.contradictions.forEach(function (cid) {
      const c = contradictionById(cid);
      if (!c) return;
      const btn = document.createElement('button');
      btn.className = 'accuse-opt' + (state.usedObjections.indexOf(cid) !== -1 ? ' used' : '');
      btn.textContent = c.title;
      btn.addEventListener('click', function () {
        mask.remove();
        GC.playClick();
        doObjection(cid);
      });
      grid.appendChild(btn);
    });
    const cancel = document.createElement('button');
    cancel.className = 'accuse-cancel';
    cancel.textContent = '再想想';
    cancel.addEventListener('click', function () {
      mask.remove();
      GC.playClick();
    });
    modal.appendChild(grid);
    modal.appendChild(cancel);
    mask.appendChild(modal);
    document.body.appendChild(mask);
  }

  function doObjection(cid) {
    const c = contradictionById(cid);
    if (!c) return { valid: false, missing: true };
    const target = suspectById(c.target);
    if (state.usedObjections.indexOf(cid) !== -1) {
      GC.toast('这条矛盾你已经用过了', 'bad');
      return { valid: false, used: true };
    }
    state.usedObjections.push(cid);
    playObjectionFx(c.valid);
    setTrust(c.target, c.valid ? -2 : -6);
    setMood(c.target, c.valid ? 'flustered' : 'guarded');
    abortTimers();
    state.scriptMode = false;
    state.scriptQueue = [];
    setSpeaker(c.target, c.result.expr, target.name);
    typeText(c.result.line);
    recordTestimony(c.target, c.result.line);
    renderQuestions([]);
    if (c.valid && c.result.clue) unlockClue(c.result.clue);
    advanceTimer = setTimeout(closeDialogue, 2300);
    return { valid: c.valid };
  }

  function openAccuse() {
    GC.playClick();
    if (!canAccuse()) {
      GC.toast('证据还不足：先在推理笔记里凑出两处以上的矛盾证词吧', 'bad');
      return;
    }
    const mask = document.createElement('div');
    mask.className = 'accuse-mask';
    const modal = document.createElement('div');
    modal.className = 'accuse-modal';
    modal.innerHTML = '<h3>指认窃贼</h3><p>谁偷走了第八扇门的封印信物？想清楚再点哦。</p>';
    const grid = document.createElement('div');
    grid.className = 'accuse-grid';
    SUSPECTS.forEach(function (s) {
      const btn = document.createElement('button');
      btn.className = 'accuse-opt' + (s.culprit ? ' culprit' : '');
      btn.textContent = s.name;
      btn.addEventListener('click', function () {
        mask.remove();
        GC.playClick();
        onAccuse(s.id);
      });
      grid.appendChild(btn);
    });
    const cancel = document.createElement('button');
    cancel.className = 'accuse-cancel';
    cancel.textContent = '再想想';
    cancel.addEventListener('click', function () {
      mask.remove();
      GC.playClick();
    });
    modal.appendChild(grid);
    modal.appendChild(cancel);
    mask.appendChild(modal);
    document.body.appendChild(mask);
  }

  function onAccuse(id) {
    const suspect = suspectById(id);
    if (!suspect) return { correct: false };
    if (state.solved) return { correct: true, already: true };
    if (!canAccuse()) return { gate: true, correct: false };
    if (suspect.culprit) {
      solve();
      return { correct: true };
    }
    state.wrongAccusations++;
    setMood(suspect.id, 'guarded');
    GC.toast('不是TA……TA反驳了你，解锁了新一轮口供', 'bad');
    abortTimers();
    state.scriptMode = false;
    state.scriptQueue = [];
    if (!suspect.rebuttalAdded) {
      suspect.rebuttalAdded = true;
      suspect.rounds.push({
        text: suspect.rebuttal,
        expr: 'guarded',
        ask: [
          { type: 'daily', label: '☕ 日常问话', reply: '……（稍微放松了一点）反正不是我。', trust: 6 },
          { type: 'detail', label: '🔍 追问细节', reply: '我该说的都说了，信不信由你。', trust: 2, finish: true },
          { type: 'probe', label: '⚡ 试探质疑', reply: '……你爱信不信，反正不是我。', trust: -8, finish: true }
        ]
      });
    }
    setSpeaker(suspect.id, 'guarded', suspect.name);
    typeText(suspect.rebuttal);
    recordTestimony(suspect.id, suspect.rebuttal);
    renderQuestions([]);
    advanceTimer = setTimeout(closeDialogue, 2200);
    return { correct: false };
  }

  /* ---------------- 破案 ---------------- */
  function solve() {
    if (state.solved) return;
    state.solved = true;
    GC.addFragment('seal_vn');
    GC.setStoryProgress('vn_mystery_solved');
    if (GC.playWin) GC.playWin();
    closeDialogue();
    renderCards();
    renderProgress();
    playScript(CONFESSION, function () {
      const banner = document.createElement('div');
      banner.className = 'solve-banner';
      banner.innerHTML = '追回第八枚封印信物！<small>节拍DJ 归还信物 · 回走廊打开最终之门吧</small>';
      document.body.appendChild(banner);
      advanceTimer = setTimeout(function () {
        if (GC.goToPage) GC.goToPage('../../hall.html', false);
      }, 2600);
    });
  }

  function showSolved() {
    SUSPECTS.forEach(function (s) { state.questioned[s.id] = true; });
    state.solved = true;
    renderCards();
    renderProgress();
    solvedMask.style.display = 'flex';
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    GC.initPage({ back: true });
    renderCards();
    renderClues();
    renderProgress();

    vnBoxClick();
    vnClose.addEventListener('click', function (e) {
      e.stopPropagation();
      GC.playClick();
      closeDialogue();
    });
    guideBtn.addEventListener('click', showHint);
    noteBtn.addEventListener('click', openNotebook);
    objBtn.addEventListener('click', openObjection);
    accuseBtn.addEventListener('click', openAccuse);
    solvedBtn.addEventListener('click', function () {
      GC.playClick();
      GC.goToPage('../../hall.html', false);
    });

    const progress = GC.getStoryProgress ? GC.getStoryProgress() : {};
    if (progress.vn_mystery_solved) {
      showSolved();
      return;
    }
    playScript(INTRO, function () {
      advanceTimer = setTimeout(function () { closeDialogue(); }, 1200);
    });
  }

  function vnBoxClick() {
    const box = document.querySelector('.vn-box');
    if (!box) return;
    box.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.vn-questions')) return;
      if (state.scriptMode) {
        if (typing) {
          clearInterval(typingTimer);
          typingTimer = null;
          typing = false;
          if (state.scriptText) vnText.textContent = state.scriptText;
          return;
        }
        GC.playClick();
        nextScriptLine();
        return;
      }
      if (typing) {
        clearInterval(typingTimer);
        typingTimer = null;
        typing = false;
        if (state.current) {
          const suspect = suspectById(state.current.suspectId);
          const round = suspect ? suspect.rounds[state.current.roundIdx] : null;
          if (round) vnText.textContent = round.text;
        }
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ---------------- 导出（供冒烟测试） ---------------- */
  window.VN = {
    SUSPECTS: SUSPECTS,
    CONTRADICTIONS: CONTRADICTIONS,
    state: state,
    startQuestion: startQuestion,
    handleAsk: handleAsk,
    onAccuse: onAccuse,
    doObjection: doObjection,
    getHintText: getHintText,
    canObject: canObject,
    canAccuse: canAccuse,
    closeDialogue: closeDialogue,
    isSolved: function () { return state.solved; },
    // 仅供冒烟测试使用
    debug: {
      completeTyping: function () {
        if (typing) {
          clearInterval(typingTimer);
          typingTimer = null;
          typing = false;
        }
      },
      nextScriptLine: nextScriptLine
    }
  };
})();

生日史莱姆小游戏合集 - BGM 音频说明
================================================

【文件位置】
所有背景音乐 mp3 统一放在项目根目录的 audio/ 文件夹，
代码会自动按页面加载，无需修改任何路径。
之后只需把生成好的 mp3 放进来、按下面的文件名命名即可（不要改文件名）。

【必需文件（每个页面一个，名称必须完全一致）】
bgm-start.mp3        开场首页
bgm-hall.mp3         走廊大厅
bgm-roulette.mp3     奶油转盘
bgm-farm.mp3         小小农场
bgm-shop.mp3         蔬菜果汁店
bgm-survivor.mp3     割草大作战
bgm-roguelike.mp3    糖果屋内鸽
bgm-mario-level.mp3  横版闯关
bgm-detective.mp3    推理视觉小说
birthdayfinal.mp3    最终第九扇大门结局页（缺失时自动用合成的《生日快乐》兜底）

【节奏派对（音游）】
该页面保留原本自带的音频逻辑，音乐文件在 assets/audio/canon-in-d.mp3，
不接入 audio/ 文件夹，也不受本目录影响。

【音效文件（放入 audio/ 后自动生效，缺失时静音降级）】
文件名优先加载 .mp3，缺失时自动回退同名 .wav；
当前音效为程序合成的 .wav（volume 0.6），可直接用同名 mp3 覆盖替换。

click.mp3 / click.wav    按钮/点击音效
win.mp3 / win.wav        通关音效
whirl.mp3 / whirl.wav    漩涡转场音效
spin.mp3 / spin.wav      转盘转动（轻快旋转）
item.mp3 / item.wav      使用任意道具（清脆触发）
hit.mp3 / hit.wav        奶油命中（软糯噗叽）
blank.mp3 / blank.wav    空泡弹反馈（轻泡破声）
turn.mp3 / turn.wav      回合切换提示
action.mp3 / action.wav  对手行动提示

【音量规则】
背景音乐有效音量上限 0.4、默认 0.25，始终低于音效 0.6；
台词对话框显示期间 BGM 自动再降低 35%，不会盖住台词；
背景音乐循环播放，切换页面时上一页 BGM 自动停止。

【风格要求】
所有音频贴合项目基调：温馨、简约可爱、甜品欢乐。
推荐轻快柔和的编曲，避免刺耳或紧张的氛围。

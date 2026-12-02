/* ===================== 数据层：关卡 / 波次 / 技能 / 坦克 / 图鉴 ===================== */

// —— 全局存档（localStorage 持久化）——
const Save = {
  key: 'kjh_star_expedition_v1',
  data: { unlocked: 1, completed: 0, encountered: {}, best: { score: 0, waves: 0 }, rotateSkip: false },
  load() {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) this.data = Object.assign(this.data, JSON.parse(raw));
    } catch (e) {}
    return this.data;
  },
  save() {
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) {}
  },
  markEncounter(id) { if (!this.data.encountered[id]) { this.data.encountered[id] = true; this.save(); return true; } return false; },
  unlockUntil(n) { if (n > this.data.unlocked) { this.data.unlocked = n; this.save(); } },
  completeLevel(n) { if (n > this.data.completed) { this.data.completed = n; this.save(); } },
  setBest(score, waves) {
    if (score > this.data.best.score) this.data.best.score = score;
    if (waves > this.data.best.waves) this.data.best.waves = waves;
    this.save();
  }
};

// —— 敌人类型 ——
const ENEMY_TYPES = {
  grunt:     { name: '碎岩步兵坦',   hp: 1,  speed: 0.9, size: 1.0, color: '#7fd0ff', kind: 'base', desc: '最基础的敌人。1点生命，四向移动。' },
  heavy:     { name: '重铠壁垒坦',   hp: 5,  speed: 0.55, size: 1.15, color: '#ff9a5a', kind: 'base', desc: '5点生命，移速缓慢，厚重装甲，四向移动。' },
  sniper:    { name: '星轨狙击者',   hp: 1,  speed: 0.8, size: 1.0, color: '#ff5ad0', kind: 'base', desc: '会生成预瞄线锁定你，5秒后发射可穿透障碍的子弹（3点伤害），8向移动。' },
  charger:   { name: '陨星冲锋者',   hp: 1,  speed: 2.0, size: 1.0, color: '#ff4d4d', kind: 'base', desc: '出场即锁定玩家冲撞，速度极快，撞击自爆造成3点伤害，不会开火。' },
  shifter:   { name: '裂隙穿梭者',   hp: 3,  speed: 1.0, size: 1.05, color: '#b388ff', kind: 'base', desc: '每隔7秒获得一次穿墙能力，可无视障碍穿行一次。' },
  bomber:    { name: '焚毁轰炸坦',   hp: 2,  speed: 0.5, size: 1.1, color: '#ffb347', kind: 'base', desc: '发射会闪烁的慢速燃烧弹，命中实体或障碍后爆炸，造成范围伤害。' },
  mortar:    { name: '星陨迫击坦',   hp: 3,  speed: 0.45, size: 1.15, color: '#d9b25e', kind: 'base', desc: '超远距离抛射星陨迫击弹，弹道从空中落下、无视掩体，落点爆炸造成2点范围伤害。移动极慢，看到落点圈要立刻走开。' },
  lancer:    { name: '折跃穿刺者',   hp: 4,  speed: 0.7, size: 1.1, color: '#3fe3c8', kind: 'base', desc: '停驻架设2秒蓄力，发射高速穿甲弹（2点伤害、可穿透任何障碍）。蓄力期间炮口发亮，是它最脆弱也最危险的时刻。' },
  weaver:    { name: '裂网织网者',   hp: 3,  speed: 0.75, size: 1.05, color: '#b06bff', kind: 'base', desc: '抛射裂隙丝网，落点铺开一片黏着区：踩进去会持续减速并受到1点伤害，4秒后自行消散。' },
  beacon:    { name: '裂隙信标',     hp: 4,  speed: 0,   size: 1.25, color: '#7a5cff', kind: 'base', desc: '不动的召唤装置，每8秒从裂隙里拉出2个碎岩步兵。自身不攻击，但放着不管会不断增兵，必须优先打掉。' },
  splitter:  { name: '分裂孢子',     hp: 5,  speed: 0.72, size: 1.2,  color: '#9be56f', kind: 'base', desc: '贴脸啃咬 2 点伤害的孢子囊，被击毁时炸开孢子云（1 点范围伤害）并分裂出 2 个碎岩步兵。血更厚、跑更快，放着不管会滚雪球。' },
  halo:      { name: '虚空光环使',   hp: 3,  speed: 0.8, size: 1.1,  color: '#ffd166', kind: 'base', desc: '悬浮在敌群中，为 3 格内的友军提供 1 点伤害减免（自身不享受）。不先点掉它，其他敌人会异常耐揍。' },
  ripper:    { name: '回旋刃者',     hp: 2,  speed: 0.9, size: 1.05, color: '#66d9ff', kind: 'base', desc: '发射会折返的回旋刃：去程命中造成伤害，没打中会在末端折回来再扫一次。走位别只躲一个方向。' },
  sieger:    { name: '星核屠夫',     hp: 18, speed: 0.5, size: 1.45, color: '#ff5566', kind: 'base', elite: true, desc: '【高危单位】重装攻城体：18 点血量、受击自带 1 点护甲减免且不会被击退。无视玩家直扑星核，撞核造成 6 点核心伤害后自毁；没有星核时会把玩家撞飞。靠近目标会提速冲刺并钻穿掩体，必须集火拦截。' },
  overseer:  { name: '集群督军',     hp: 300, speed: 0.7, size: 1.6, color: '#ff8ecb', kind: 'boss', boss: true, desc: '前线精英小Boss。会召唤援军，近距离释放重力震荡脉冲。' },
  phantom:   { name: '裂境泰坦-次元先锋', hp: 300, speed: 0.85, size: 1.5, color: '#8a7bff', kind: 'boss', boss: true, desc: '机动骚扰型小Boss。瞬移牵制，扇形穿甲弹幕齐射。' },
  raider:    { name: '奔袭泰坦-四重冲锤', hp: 300, speed: 1.5, size: 1.8, color: '#ff7a3c', kind: 'boss', boss: true, desc: '机动冲撞型小Boss。移速极高，八向主炮齐射，绝招四重连环冲：连续四次高速冲撞碾碎沿途障碍并造成爆炸伤害。' },
  titan:     { name: '裂隙泰坦-碎星重铠', hp: 800, speed: 0.6, size: 3.4, color: '#ff5a7a', kind: 'boss', boss: true, desc: '最终Boss。出场即清空全场障碍，拥有闪现、邪恶聚集、召唤墙体、红预警冲撞、定向连射与八向激光；血量低于400锁血30s进入终末裂隙爆破过渡，二阶段末日反扑更加狂暴。' }
};

// —— 敌人图鉴顺序 ——
const ENEMY_ORDER = ['grunt','heavy','sniper','charger','shifter','bomber','mortar','lancer','weaver','beacon','splitter','halo','ripper','sieger','overseer','phantom','raider','titan'];

// —— 技能定义 ——
const SKILLS = {
  pierce: { name: '穿透弹', key: '1', icon: '➤', unlockAt: 1, cd: 8, desc: '发射10发可穿透任何障碍的子弹，轨迹残留特效，命中敌人造成3点伤害。' },
  blast:  { name: '爆炸弹', key: '2', icon: '✸', unlockAt: 2, cd: 20, desc: '连续射出14发爆炸弹，命中敌人或障碍后爆炸，造成3点伤害。' },
  homing: { name: '追踪弹', key: '3', icon: '◎', unlockAt: 3, cd: 11, desc: '连发20发可追踪敌人的炮弹，自动绕过障碍攻击最近敌人，每发1点伤害。' },
  rapid:  { name: '速射风暴', key: '4', icon: '≡', unlockAt: 4, cd: 8, desc: '朝瞄准方向连续射出16发速射炮弹，弹幕密集，每发1点伤害。' },
  dash:   { name: '冲刺肘击', key: 'J', icon: '⚡', unlockAt: 2, cd: 10, desc: '向前突进并全程无敌，撞击敌人造成3点伤害并击退，命中即停止并进入冷却。每1秒累计1次冲刺次数（最多4次），可连续冲刺，像脉冲释放一样叠加充能。' },
  pulse:  { name: '脉冲释放', key: 'K', icon: '◉', unlockAt: 3, cd: 3, desc: '以玩家为圆心释放脉冲冲击波，对圆形区域内所有敌人造成伤害。每5秒累计1次释放次数（最多3次），开局无充能；可连续释放，第1/2/3次伤害为3/4/5点，范围随连续释放次数越来越大。连续第2次会摧毁陨石障碍，连续第3次范围大幅放大并摧毁钢铁墙，特效华丽。' },
  nano:   { name: '纳米重构', key: '5', icon: '✚', unlockAt: 3, cd: 10, desc: '启动纳米修复程序，瞬间恢复全部血量。冷却10秒，可叠加储存2次充能。' },
  shield: { name: '星盾', key: '6', icon: '✦', unlockAt: 3, cd: 20, desc: '展开星盾力场，8秒内完全无敌，无视一切伤害。冷却时间20秒。' }
};
const SKILL_ORDER = ['pierce', 'blast', 'homing', 'rapid'];
const SKILL_BAR_ORDER = ['dash', 'pulse', ...SKILL_ORDER, 'nano', 'shield'];   // 冲刺肘击与脉冲释放同一栏目 + 4个数字技能 + 纳米重构 + 星盾

// —— 坦克机型 ——
const TANKS = {
  mk1: { name: '星卫-MK1 主战坦', unlockAt: 0, hp: 5,  desc: '初始主战坦克，5点生命，均衡可靠。', color: '#39d0ff' },
  mk2: { name: '星卫-MK2 重护坦', unlockAt: 3, hp: 12, desc: '通关第3关后升级，重装甲12点生命，外观更高级。', color: '#7ff0ff' }
};

// —— 关卡剧情 ——
const STORIES = {
  1: { chapter: 'CHAPTER 01', title: '小行星前哨：核心初卫',
       text: '边境小型小行星基站监测到虚空劫掠者先遣侦察小队，敌军兵力薄弱，仅轻型突击单位。玩家驾驶主战坦克驻守基站，阻挡敌人摧毁中央星核，完成基础防御训练。'},
  2: { chapter: 'CHAPTER 02', title: '轨道空间站：防线加固',
       text: '前哨失守预警后，敌军派遣中型装甲部队分多路包抄轨道空间站。基地拥有多面防御通道，敌人会从左右上下多方向同步进攻星核，考验多线防守能力。'},
  3: { chapter: 'CHAPTER 03', title: '月球锚点：星核死守',
       text: '虚空主力军团抵达前线，大批量重型单位、自爆飞行器同步冲锋，为敌方总攻前置战。基地防御设施损耗加快，敌军进攻密度大幅提升，是守护星核系列最终考验。'},
  4: { chapter: 'CHAPTER 04', title: '碎星残骸：孤甲求生',
       text: '前线据点接连沦陷，玩家坦克与大部队失联，被困陨石碎星带。敌军精锐从四面八方围剿而来，唯有击破敌军前线指挥官——集群督军，方可杀出重围。'},
  5: { chapter: 'CHAPTER 05', title: '虚空母舰：终焉对峙',
       text: '碎星带求生后，玩家发现敌军总指挥部巨型母舰，母舰核心为异族终极战争兵器【裂隙泰坦——碎星重铠】。'},
  6: { chapter: 'CHAPTER 06', title: '混沌深空：永夜鏖战',
       text: '击败泰坦母舰仅摧毁敌方前线主力，深空裂隙持续涌出无尽虚空敌军，无最终终点。无星核保护目标，仅玩家坦克持续作战，波次难度与敌军强度持续递增。'}
};

// —— 敌对嘲讽台词 ——
const TAUNTS = ['打不到气不气😅','菜就多练😂','就这就这😏','慢了点吧😎','再来再来🤣','瞄哪呢😝','手别抖呀😆','你行不行😜'];

// —— 结局文本：第5关（终局之战）胜负两套完全不同的收束 ——
const ENDINGS = {
  5: {
    // 胜利：裂隙闭合，深空重归寂静，主菜单随之进入"破晓"阶段
    victory: {
      tag: 'ENDING · 裂隙闭合',
      title: '终局 · 黎明之后',
      lines: [
        '碎星重铠的核心在最后一次爆闪中熄灭了。',
        '深空裂隙像被拉上的拉链，一道一道合拢，最后只剩安静的黑。',
        '母舰残骸的灯还在闪，像有人在很远的地方朝你挥手。',
        '你驾驶着这台打过六段战场的坦克，掉头飞回了边境哨站。',
        '通讯频道里终于有人说话：「欢迎回来。」'
      ],
      unlock: '主菜单已切换到「破晓母港」背景'
    },
    // 失败：母舰没有停下，裂隙继续张开
    defeat: {
      tag: 'ENDING · 长夜降临',
      title: '终局 · 长夜',
      lines: [
        '最后一发炮弹打进碎星重铠的裂隙核心，却没有引爆它。',
        '泰坦的巨炮压下来，视野里只剩白色。',
        '母舰继续朝边境推进，裂隙在身后越张越大。',
        '哨站的通讯员一遍遍呼叫你的呼号，没有人回答。',
        '——「下一次，会有人把它拦下来。」'
      ],
      hint: '重来一次：善用脉冲释放抵挡四重冲锤，蓄力炮专治大 Boss'
    }
  }
};

// —— 主菜单背景阶段 ——
// 0：原始深空（未通关第5关）
// 1：破晓母港（通关第5关后）
// 2：裂隙余波（解锁第6关后，在破晓基础上叠加裂隙残骸与极光）
const MENU_BG_TELL = { 0: '深空边境', 1: '破晓母港', 2: '裂隙余波' };

// —— 技能释放前小字播报用名称 ——
const SKILL_DISPLAY = { summon: '邪恶聚集', doom: '末日反扑', pulse: '重力震荡脉冲', blink: '裂隙穿梭波', barrage: '穿甲弹幕齐射',
  wall: '召唤墙体', charge: '红预警冲撞', volley: '定向连射', scatter: '八向激光', gblow: '巨型裂隙爆破', fblow: '终末裂隙爆破',
  warp: '裂隙跃迁', chain: '四重连环冲', chainfinish: '四重冲锤·补射爆炸弹', fury: '裂隙狂冲',
  gravity: '虚空引力场', meteor: '星陨雨', sweep: '轨道撕裂光束', crossfire: '裂隙十字炮', chargeLance: '折跃穿刺', net: '裂隙丝网' };

// —— 逐关数据 ——
const LEVELS = {
  1: {
    id: 1, name: '小行星前哨', goal: '保护星核存活', core: true, coreHp: 5, music: '12.mp3',
    spawnPoints: 4, big: false,
    waves: [
      { list: ['grunt','grunt'], flag: false },                                          // 侦察兵试手
      { list: ['grunt','grunt','grunt','grunt'], flag: false },                          // 小队渗透
      { list: ['grunt','grunt','heavy','heavy','heavy'], flag: true, announce: 'heavy' }, // 旗帜：重铠壁垒坦现身
      { list: ['heavy','heavy','grunt','grunt','grunt','grunt'], flag: false },          // 混编推进
      { list: ['heavy','heavy','heavy','grunt','grunt','grunt','mortar'], flag: true, announce: 'mortar' }  // 收尾：星陨迫击坦压阵
    ]
  },
  2: {
    id: 2, name: '轨道空间站', goal: '保护星核存活', core: true, coreHp: 5, music: '12.mp3',
    spawnPoints: 6, big: false,
    waves: [
      { list: ['grunt','grunt','heavy','heavy','heavy','bomber'], flag: false, announce: 'bomber' },
      { list: ['shifter','shifter','grunt','grunt','grunt','heavy'], flag: false, announce: 'shifter' },   // 裂隙穿梭者登场
      { list: ['heavy','heavy','heavy','heavy','bomber','bomber','bomber'], flag: false },                  // 燃烧弹压制
      { list: ['shifter','shifter','shifter','shifter','grunt','grunt','grunt','grunt'], flag: true },      // 旗帜：穿墙渗透
      { list: ['sniper','sniper','heavy','heavy','heavy','heavy','bomber','bomber'], flag: false, announce: 'sniper' },  // 星轨狙击者
      { list: ['weaver','weaver','shifter','shifter','shifter','heavy','heavy','heavy','grunt','grunt'], flag: true, announce: 'weaver' }  // 旗帜：裂网织网者
    ]
  },
  3: {
    id: 3, name: '月球锚点', goal: '坚持所有波次', core: true, coreHp: 30, music: '34.mp3',
    spawnPoints: 10, big: false, coreCenter: true,  // 星核居中，产生点位于东西南北四面
    waves: [
      { list: ['heavy','heavy','heavy','sniper','bomber','bomber','bomber'], flag: false, announce: 'sniper' },
      { list: ['charger','charger','charger','sniper','sniper','heavy','heavy'], flag: false, announce: 'charger' },   // 陨星冲锋者
      { list: ['sniper','sniper','sniper','sniper','heavy','heavy','heavy','heavy','bomber','bomber'], flag: false, starQuake: true },  // 星震脉冲事件
      { list: ['shifter','shifter','shifter','shifter','charger','charger','charger','heavy','heavy'], flag: false },                    // 多线穿插
      { list: ['mortar','mortar','bomber','bomber','bomber','heavy','heavy','heavy','heavy','heavy'], flag: true, announce: 'mortar' }, // 旗帜：迫击轰炸
      { list: ['beacon','lancer','lancer','sniper','sniper','sniper','heavy','heavy','heavy','heavy'], flag: false, announce: 'beacon' },// 裂隙信标 + 穿刺者
      { list: ['phantom','lancer','weaver','weaver','shifter','shifter','shifter','bomber','bomber','bomber','charger','charger'], flag: true, announce: 'phantom' }  // 旗帜：次元先锋压轴
    ]
  },
  4: {
    id: 4, name: '碎星残骸', goal: '击败集群督军', core: false, music: '34.mp3',
    spawnPoints: 0, big: true, outside: true,
    waves: [
      // 新式敌军混编：回旋刃远程压制 + 光环使加韧 + 迫击骚扰
      { list: ['ripper','ripper','ripper','halo','halo','heavy','heavy','heavy','sniper','sniper','bomber','bomber','mortar'], flag: false, announce: 'ripper' },
      // 分裂孢子 + 冲锋队：清场顺序不对就会被孢子兵反推
      { list: ['splitter','splitter','splitter','charger','charger','charger','charger','ripper','ripper','halo','heavy','heavy','weaver','weaver'], flag: false, announce: 'splitter' },
      // 督军压阵，光环使随军（小Boss战期间高频星震）
      { list: ['overseer','splitter','splitter','halo','ripper','ripper','ripper','sniper','sniper','heavy','heavy','mortar'], flag: true, announce: 'overseer' }
    ],
    quakeFreq: true
  },
  5: {
    id: 5, name: '虚空母舰', goal: '击毁裂隙泰坦', core: false, music: '5advance.mp3',
    spawnPoints: 0, big: true, outside: true, bossLevel: true,
    waves: [
      // 第一轮：督军 + 新式混编（光环使护航，回旋刃封走位）
      { list: ['overseer','ripper','ripper','ripper','halo','halo','splitter','splitter','heavy','heavy','heavy','heavy','sniper','sniper','sniper','bomber','bomber','bomber','mortar'], flag: true, announce: 'overseer' },
      // 第二轮：次元先锋 + 星核屠夫（这里没有星核，屠夫改为扑玩家，仍然是血厚单位）+ 孢子潮
      { list: ['phantom','sieger','halo','halo','ripper','ripper','ripper','splitter','splitter','grunt','grunt','grunt','grunt','grunt','grunt','weaver','weaver','heavy','heavy','heavy','heavy','charger','charger','charger'], flag: true, announce: 'phantom' },
      // 第三轮：四重冲锤 + 满编新式部队，打完迎来最终Boss
      { list: ['raider','splitter','splitter','splitter','halo','halo','ripper','ripper','ripper','sniper','sniper','sniper','sniper','sieger','heavy','heavy','heavy','heavy','charger','charger','charger','charger','bomber','bomber','mortar','mortar'], flag: true, quakeFreq: true, announce: 'raider' }
    ]
  },
  6: {
    id: 6, name: '混沌深空', goal: '无尽模式·坚持越久越好', core: false, music: 'nonezone.mp3',
    spawnPoints: 0, big: true, outside: true, endless: true,
    waves: [] // 动态生成
  }
};
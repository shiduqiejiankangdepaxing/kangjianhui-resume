/* ===================== 苍穹铁壁：星际远征 —— 核心引擎 ===================== */

// —— 基础常量 ——
const TILE = 40;
const TAU = Math.PI * 2;
const DIRS4 = [[0,-1],[1,0],[0,1],[-1,0]];

// —— 工具 ——
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const max = (a, b) => a > b ? a : b;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
function rectOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
function angleDiff(a, b) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

// —— 背景图 ——
const BG = { img: null, ready: false };
(function () {
  try {
    const i = new Image();
    i.onload = () => { BG.ready = true; };
    i.src = 'data:image/png;base64,' + (window.BG_BASE64 || '');
    BG.img = i;
  } catch (e) {}
})();

// —— 音频管理 ——
const AudioMgr = {
  ctx: null,
  tracks: { main: 'main.mp3', s12: '12.mp3', s34: '34.mp3', s5advance: '5advance.mp3', boss: 'BOSSbattle.mp3', none: 'nonezone.mp3' },
  elems: {},
  current: null,
  enabled: false,
  init() {
    if (this._init) return;
    this._init = true;
    for (const k in this.tracks) {
      const b64 = window.MUSIC_BASE64 && window.MUSIC_BASE64[k];
      const src = b64 ? 'data:audio/mpeg;base64,' + b64 : this.tracks[k];
      const a = new Audio(src);
      a.loop = true; a.volume = 0.5; a.preload = 'auto';
      this.elems[k] = a;
    }
  },
  play(name) {
    if (!this.enabled) return;
    if (this.current === name) return;
    const target = this.elems[name];
    if (!target) return;
    if (this.current) { const old = this.elems[this.current]; if (old) { old.pause(); } }
    this.current = name;
    target.currentTime = 0;
    target.play().catch(() => {});
  },
  stop() { if (this.current) { const a = this.elems[this.current]; if (a) a.pause(); this.current = null; } },
  // 暂停/恢复当前曲目（供暂停键使用）
  pause() { if (this.current) { const a = this.elems[this.current]; if (a) a.pause(); } },
  resume() { if (this.current) { const a = this.elems[this.current]; if (a && a.paused) a.play().catch(() => {}); } },

  // ---------- 程序化音效（Web Audio 合成，无需外部素材） ----------
  sfxCtx: null,
  ensureCtx() {
    if (this.sfxCtx) return this.sfxCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.sfxCtx = new AC();
    return this.sfxCtx;
  },
  sfx(name) {
    if (!this.enabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    // 振荡器音（主音色）
    const tone = (type, f0, f1, dur, v0, at = 0) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t + at);
      if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + at + dur);
      g.gain.setValueAtTime(v0, t + at);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t + at); o.stop(t + at + dur + 0.02);
    };
    // 噪声音（爆炸/枪口）
    const burst = (dur, v0, lp, at = 0) => {
      const len = Math.max(1, (dur * ctx.sampleRate) | 0);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const g = ctx.createGain(); g.gain.setValueAtTime(v0, t + at);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp;
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      src.start(t + at); src.stop(t + at + dur + 0.02);
    };
    switch (name) {
      case 'shoot':   tone('square', 320, 120, 0.08, 0.10); burst(0.05, 0.08, 2400); break;          // 玩家开炮
      case 'eshoot':  tone('sawtooth', 200, 90, 0.09, 0.06); break;                                 // 敌炮
      case 'hit':     burst(0.07, 0.12, 2600); tone('square', 900, 420, 0.05, 0.045); break;        // 命中
      case 'boom':    burst(0.35, 0.28, 1200); tone('sine', 150, 40, 0.30, 0.18); break;            // 爆炸
      case 'boom2':   burst(0.6, 0.38, 900); tone('sine', 120, 30, 0.55, 0.24); break;              // 大爆炸
      case 'pdeath':  tone('sawtooth', 420, 40, 0.7, 0.16); burst(0.5, 0.16, 700); break;           // 玩家阵亡
      case 'corehit': tone('square', 520, 190, 0.16, 0.12); break;                                  // 星核受击
      case 'pickup':  tone('sine', 700, 1400, 0.13, 0.10); tone('sine', 1050, 1600, 0.13, 0.07, 0.08); break; // 拾取
      case 'dash':    burst(0.18, 0.12, 3200); tone('sine', 300, 700, 0.18, 0.06); break;           // 冲刺
      case 'skill':   tone('triangle', 480, 980, 0.14, 0.10); break;                                // 技能
      case 'alert':   tone('square', 660, 660, 0.09, 0.07); tone('square', 440, 440, 0.09, 0.07, 0.13); break; // 警示
      case 'heal':    tone('sine', 660, 1320, 0.18, 0.10); tone('sine', 880, 1760, 0.16, 0.06, 0.08); break;  // 纳米修复
      case 'shield':  burst(0.25, 0.12, 2600); tone('sine', 400, 900, 0.30, 0.10); break;                     // 星盾展开
      case 'warp':    burst(0.12, 0.10, 2000); tone('sine', 200, 900, 0.25, 0.12); tone('sine', 320, 1300, 0.2, 0.06, 0.05); break; // 泰坦瞬移
case 'sieger':  tone('sawtooth', 70, 44, 0.9, 0.16); burst(0.5, 0.16, 420); break;                    // 星核屠夫：低沉重型推进
case 'drill':   burst(0.09, 0.07, 3400); tone('square', 180, 120, 0.08, 0.05); break;                 // 钻头摩擦
    }
  }
};

// —— 地图：字符 -> 类型 ——
// 0 空 / 1 陨石 / 2 钢铁墙 / 3 永不摧毁墙 / 4 敌人产生点 / 5 星核 / 6 玩家出生
class GameMap {
  constructor(level) {
    this.level = level;
    this.cols = 0; this.rows = 0;
    this.grid = [];       // 2维 int
    this.spawns = [];     // 敌人产生点 {col,row}
    this.playerSpawn = { col: 0, row: 0 };
    this.coreSpawn = null;
    this.generate();
  }

  // 是否实心（阻挡移动与普通子弹）
  solid(c, r) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return true;
    const t = this.grid[r][c];
    return t === 1 || t === 2 || t === 3;
  }
  // 永不摧毁
  indestructible(c, r) { return this.grid[r] && this.grid[r][c] === 3; }
  coverage() { // 障碍覆盖率
    let n = 0, total = this.cols * this.rows;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.grid[r][c] >= 1 && this.grid[r][c] <= 3) n++;
    return n / total;
  }

  at(c, r) { if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return 3; return this.grid[r][c]; }
  set(c, r, v) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return;
    if (this.grid[r][c] !== v) G.mapLayerDirty = true;
    this.grid[r][c] = v;
  }

  // 摧毁某格障碍：陨石(1)可被普通子弹击碎；钢铁墙(2)仅能被爆炸击碎，星震不再误伤钢铁
  destroyTile(c, r, byExplosion = false) {
    const t = this.at(c, r);
    if (t === 1) { this.set(c, r, 0); G.spawnDebris(c, r); return; }
    if (t === 2 && byExplosion) { this.set(c, r, 0); G.spawnDebris(c, r); }
    // 3 永不摧毁，除非boss清除
  }

  generate() {
    const lv = this.level;
    // 地图尺寸：大关用小尺寸，big 关用大尺寸
    this.cols = lv.big ? 32 : 19;
    this.rows = lv.big ? 22 : 14;
    const C = this.cols, R = this.rows;
    this.grid = [];
    for (let r = 0; r < R; r++) { this.grid[r] = new Array(C).fill(0); }

    // 中央 KJH：改为大幅缩小的非阻挡发光标识（见 drawKJH），不再占用墙体

    // 干扰障碍（陨石与钢铁）（已移除地图四周的钢铁墙，四周留空）
    const density = [0.18, 0.20, 0.22, 0.24, 0.24, 0.22][lv.id - 1] ?? 0.20;
    for (let r = 1; r < R - 1; r++) {
      for (let c = 1; c < C - 1; c++) {
        if (this.grid[r][c] !== 0) continue;
        if (Math.random() < density) {
          this.grid[r][c] = Math.random() < 0.75 ? 1 : 2;
        }
      }
    }

    // 第3关特殊布局：星核位于地图正中央，敌人产生点围绕东西南北四面 + 四角，营造大军压境感
    if (lv.coreCenter) {
      const cc = Math.floor(C / 2), cr = Math.floor(R / 2);
      this.coreSpawn = { col: cc, row: cr };
      this.grid[cr][cc] = 5;
      this.grid[cr][cc] = 0; // 核心作为实体，不占用墙体格
      this.grid[cr][cc] = 5;
      // 玩家出生（星核正下方一格）
      const pr = cr + 1;
      this.playerSpawn = { col: cc, row: pr };
      // 产生点：正东南西北居中 + 两侧补充 + 四角，共 10 个，避免同一波敌人全从一个点挤出
      const off = Math.max(3, Math.floor(C / 6));   // 同一边相邻产生点间距
      this.spawns = [
        { col: cc - off, row: 1 }, { col: cc, row: 1 }, { col: cc + off, row: 1 },          // 北 ×3
        { col: cc - off, row: R - 2 }, { col: cc, row: R - 2 }, { col: cc + off, row: R - 2 }, // 南 ×3
        { col: C - 2, row: cr - 2 }, { col: C - 2, row: cr + 2 },                          // 东 ×2
        { col: 1, row: cr - 2 }, { col: 1, row: cr + 2 }                                   // 西 ×2
      ];
      const seen = new Set();
      this.spawns = this.spawns.filter(s => {
        s.col = clamp(s.col, 1, C - 2); s.row = clamp(s.row, 1, R - 2);
        const k = s.col + ',' + s.row;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      for (const s of this.spawns) this.grid[s.row][s.col] = 4;
      // 清空产生点周围
      for (const s of this.spawns)
        for (let rr = s.row - 1; rr <= s.row + 1 && rr >= 0 && rr < R; rr++)
          for (let c2 = s.col - 1; c2 <= s.col + 1 && c2 >= 0 && c2 < C; c2++)
            if (this.grid[rr][c2] === 1 || this.grid[rr][c2] === 2) this.grid[rr][c2] = 0;
      // 星核周围留空
      for (let r = cr - 1; r <= cr + 1; r++)
        for (let c = cc - 1; c <= cc + 1; c++)
          if (this.at(c, r) !== 3) this.set(c, r, 0);
      // 玩家出生区域清空
      for (let r = pr - 1; r <= Math.min(R - 2, pr + 1); r++)
        for (let c = cc - 1; c <= cc + 1; c++)
          if (this.at(c, r) === 1 || this.at(c, r) === 2) this.set(c, r, 0);
      return;
    }

    // 敌人产生点（1/2关）：全部位于地图上边缘，沿横轴均匀铺开
    if (lv.spawnPoints > 0) {
      const n = lv.spawnPoints;
      const seen = new Set();
      for (let i = 0; i < n; i++) {
        // 均匀分布：(i+1)/(n+1) 位置，避免贴边
        const c = clamp(Math.round((i + 1) * (C - 1) / (n + 1)), 1, C - 2);
        const r = 1;
        const k = c + ',' + r;
        if (seen.has(k)) continue;
        seen.add(k);
        this.spawns.push({ col: c, row: r });
        this.grid[r][c] = 4;
        // 清空周围
        for (let rr = r - 1; rr <= r + 1 && rr >= 0 && rr < R; rr++)
          for (let cc2 = c - 1; cc2 <= c + 1 && cc2 >= 0 && cc2 < C; cc2++)
            if (this.grid[rr][cc2] === 1 || this.grid[rr][cc2] === 2) this.grid[rr][cc2] = 0;
      }
    }

    // 星核（中心偏下）
    const cc = Math.floor(C / 2);
    const cr = R - 3;
    this.coreSpawn = { col: cc, row: cr };
    this.grid[cr][cc] = 5;
    this.grid[cr][cc] = 0; // 核心作为实体，不占用墙体格；用实体标记
    this.grid[cr][cc] = 5;

    // 玩家出生（星核正下方一格，与星核相互独立）
    const pr = cr + 1;
    this.playerSpawn = { col: cc, row: pr };
    // 清空出生区域
    for (let r = pr - 1; r <= Math.min(R - 2, pr + 1); r++)
      for (let c = cc - 1; c <= cc + 1; c++)
        if (this.at(c, r) === 1 || this.at(c, r) === 2) this.set(c, r, 0);

    // 核心周围留空 + 保护陨石
    for (let r = cr; r <= cr + 1; r++)
      for (let c = cc - 1; c <= cc + 1; c++)
        if (this.at(c, r) !== 3) this.set(c, r, 0);
    for (const [dc, dr] of [[-1,0],[1,0],[0,-1]]) {
      const t = this.at(cc + dc, cr + dr);
      if (t === 0) this.set(cc + dc, cr + dr, 1);
    }
  }
}

// （KJH 已改为 drawKJH 中绘制的小型发光标识，不再以墙体形成）

/* ===================== 实体 ===================== */

class Bullet {
  constructor(owner, x, y, angle, dmg, opt = {}) {
    this.owner = owner;       // 'player' | 'enemy'
    this.x = x; this.y = y;
    this.angle = angle;
    this.speed = opt.speed || 9;
    this.vx = Math.cos(angle) * this.speed;
    this.vy = Math.sin(angle) * this.speed;
    this.dmg = dmg;
    this.pierce = !!opt.pierce;      // 穿透子弹
    this.blast = !!opt.blast;        // 爆炸弹
    this.bomb = !!opt.bomb;          // 焚毁轰炸坦燃烧弹：慢速闪烁、命中实体/障碍后爆炸
    this.homing = !!opt.homing;      // 追踪弹
    this.gblow = !!opt.gblow;        // 巨型裂隙爆破弹
    this.mortar = !!opt.mortar;      // 迫击弹：空中飞行，落到目标点后爆炸
    this.tx = opt.tx; this.ty = opt.ty;   // 迫击弹落点（可为 null，则沿 angle 直飞）
    this.net = !!opt.net;            // 裂隙丝网：落点铺开黏着区，不直接造成伤害
    this.boomerang = !!opt.boomerang; // 回旋刃：飞出后折返
    this.boomT = 0;
    this.ally = !!opt.ally;          // 友军炮弹（不破坏墙体）
    this.arm = opt.arm || 0;         // 最小飞行距离（格）：达到前不造成伤害，防止贴脸弹幕瞬间灌满秒杀
    this.dist = 0;                   // 已飞行像素距离（累计）
    this.sx = x; this.sy = y;        // 出生点（用于点blank命中频率限制判定）
    this.r = opt.r || (this.blast ? 5 : this.gblow ? 12 : this.pierce ? 4 : 3.5);
    this.color = opt.color || (owner === 'player' ? '#9ff' : '#ff7b8f');
    this.alive = true;
    this.trail = [];
    this.life = 240;
    this.exploded = false;
  }
  get isPlayer() { return this.owner === 'player'; }
}

/* ===================== 游戏主控制器 ===================== */
const G = {
  canvas: null, ctx: null, dpr: 1, W: 0, H: 0,
  state: 'loading',
  level: null, map: null,
  player: null, enemies: [], allies: [], bullets: [], particles: [], pickups: [], pendingSpawns: [],
  camera: { x: 0, y: 0 },
  core: null,
  // 输入
  input: { moveX: 0, moveY: 0, aimAngle: 0, firing: false, mouseMovedAt: 0 },
  keys: {},
  touch: { move: { active: false, id: null, dx: 0, dy: 0 }, shoot: { active: false, id: null, dx: 0, dy: 0 } },
  // 关卡进度
  wave: 0, spawnQueue: [], spawnTimer: 0, aliveInWave: 0, totalInWave: 0, killedInWave: 0,
  waveDone: false, timer: 0, timerMax: 0, flagsTotal: 0, flagsReached: 0,
  // 事件
  starQuaking: false, quakeTimer: 0, quakeNext: 0, bannerQueue: [],
  cd: {},           // 技能冷却
  fireCd: 0,
  boss: null, bossPhase2: false,
  shake: 0,
  _lastWasBlow: false,
  endless: { score: 0, wave: 0, elapsed: 0 },
  quickPlay: false,        // 快速体验模式：满配（全技能+二代机型）+ 新敌人重新播报
  firstTimeHelp: false,    // 首次进入：作者声明后先展示操作教程，点击"开始吧"再进主菜单
  running: false,
  lastT: 0,
  // 主菜单粒子 + 入场跃迁 + 关卡过渡动画
  menuFx: { parts: [], shoot: null, spawn: 0 },
  enterFx: null,
  _menuFxLast: 0,

  // ---------- 启动 ----------
  init() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.fxCanvas = document.getElementById('fxoverlay');   // 主菜单粒子覆盖层
    this.fxCtx = this.fxCanvas ? this.fxCanvas.getContext('2d') : null;
    // 低端设备判定：触屏 / 核心数少 / 内存小 → 降低 DPR、恒星数与粒子预算
    const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    this.lowFx = coarse || cores <= 4 || mem <= 4;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindInput();
    this.bindUI();
    Save.load();
    // 初始引导到主菜单
    this.showLoading();
    // 预载完成后进入主菜单
    const t0 = performance.now();
    const checkReady = () => {
      const p = (BG.ready ? 50 : 0);
      document.getElementById('loadstatus').textContent = Math.round(p) + '%';
      // 兜底：最多等待4秒，即使背景图在个别浏览器/直开(file://)场景下加载异常，也绝不永久卡在加载界面
      if (BG.ready || performance.now() - t0 > 4000) { setTimeout(() => this.firstEnter(), 300); return; }
      requestAnimationFrame(checkReady);
    };
    checkReady();
    requestAnimationFrame((t) => this.loop(t));
  },

  resize() {
    // 手机端上限 1.5：高 DPR 全屏重绘是移动端最大的性能黑洞
    const cap = (this.touchMode || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) ? 1.5 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = this.W * this.dpr;
    this.canvas.height = this.H * this.dpr;
    this.canvas.style.width = this.W + 'px';
    this.canvas.style.height = this.H + 'px';
    if (this.fxCanvas) {
      this.fxCanvas.width = this.W * this.dpr;
      this.fxCanvas.height = this.H * this.dpr;
    }
    this.buildBgLayer();      // 背景层缓存重建
    this.mapLayer = null;     // 地图层缓存重建
    this.mapLayerDirty = true;
  },

  // 主菜单背景阶段：0 深空边境 → 1 破晓母港（通关第5关）→ 2 裂隙余波（真正进入过第6关后叠加）
  bgStage() {
    const s = (typeof Save !== 'undefined' && Save.data) ? Save.data : {};
    if (s.entered6) return 2;
    if ((s.completed || 0) >= 5) return 1;
    return 0;
  },

  // 静态背景缓存：战斗/关卡永远用冷色深空；主菜单按阶段用不同底图（两套缓存互不干扰）
  buildBgLayer() {
    if (!this.W || !this.H) return;
    this.bgStageCached = this.bgStage();
    this._buildBgInto('bgLayer', 0);           // 战斗背景
    this._buildBgInto('bgMenuLayer', this.bgStageCached);   // 主菜单背景
  },

  // ============ 主菜单背景（三阶段）============
  // 0 深空边境：轨道哨站巡览 —— 巨大轨道环 + 雷达扫掠 + 三层星野
  // 1 破晓母港：暖橙地平线 + 太阳光锥 + 母港剪影（塔吊/舰体）三层景深
  // 2 裂隙余波：在破晓之上撕开一道紫红天裂 + 极光绸带 + 逆光残骸
  _buildBgInto(prop, stage) {
    if (!this[prop]) this[prop] = document.createElement('canvas');
    const w = this.W, h = this.H, dpr = this.dpr;
    const cv = this[prop];
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 固定种子随机：同一分辨率的构图稳定，不会每次重画都变
    let seed = 1337 + stage * 977;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const sunX = w * 0.63, sunY = h * 0.88;
    this._bgSun = { x: sunX, y: sunY };

    // —— 天幕 ——
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    if (stage === 0) {
      sky.addColorStop(0, '#04070e'); sky.addColorStop(0.5, '#071019'); sky.addColorStop(1, '#03050a');
    } else if (stage === 1) {
      sky.addColorStop(0, '#0a0a1c'); sky.addColorStop(0.38, '#2a1526'); sky.addColorStop(0.68, '#7a3418'); sky.addColorStop(1, '#c9601f');
    } else {
      sky.addColorStop(0, '#100a1c'); sky.addColorStop(0.36, '#2b1428'); sky.addColorStop(0.66, '#5e2418'); sky.addColorStop(1, '#8f3a16');
    }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

    // —— 远景星云 / 大气 ——
    const blob = (x, y, r, color) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    };
    if (stage === 0) {
      blob(w * 0.18, h * 0.16, Math.max(w, h) * 0.55, 'rgba(35,120,160,.18)');
      blob(w * 0.86, h * 0.72, Math.max(w, h) * 0.5, 'rgba(96,60,180,.14)');
      blob(w * 0.55, h * 0.05, Math.max(w, h) * 0.4, 'rgba(10,60,80,.22)');
    } else {
      // 启明星还没落下：顶部残存冷色
      blob(w * 0.15, h * 0.08, Math.max(w, h) * 0.5, 'rgba(40,80,150,.16)');
      // 地平线暖光
      blob(sunX, sunY, Math.max(w, h) * 0.72, stage >= 2 ? 'rgba(255,130,60,.30)' : 'rgba(255,150,70,.34)');
      if (stage >= 2) blob(w * 0.7, h * 0.34, Math.max(w, h) * 0.42, 'rgba(150,60,220,.20)');
    }

    // —— 星野（三层：亮/中/暗，尺寸与透明度分层）——
    const starCount = this.lowFx ? 70 : 140;
    for (let i = 0; i < starCount; i++) {
      const x = rnd() * w;
      const yMax = stage === 0 ? h : h * 0.6;      // 破晓后下半空被地平线遮住
      const y = rnd() * yMax;
      const layer = i % 3;
      const r = layer === 0 ? 1.5 : layer === 1 ? 1 : 0.7;
      const a = layer === 0 ? 0.8 : layer === 1 ? 0.5 : 0.3;
      ctx.fillStyle = layer === 2 ? 'rgba(150,200,255,' + a + ')' : 'rgba(228,244,255,' + a + ')';
      ctx.fillRect(x, y, r, r);
      if (layer === 0 && rnd() < 0.25) {            // 少量亮星带十字星芒
        ctx.strokeStyle = 'rgba(190,225,255,.35)'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(x - 2.5, y + 0.7); ctx.lineTo(x + 3.5, y + 0.7);
        ctx.moveTo(x + 0.7, y - 2.5); ctx.lineTo(x + 0.7, y + 3.5); ctx.stroke();
      }
    }

    if (stage === 0) {
      // —— 轨道环：巨大的椭圆拱，带刻度与两层内环 ——
      const cx = w * 0.78, cy = h * 0.58, rx = Math.min(w, h) * 0.95, ry = rx * 0.27;
      ctx.save();
      ctx.strokeStyle = 'rgba(120,215,250,.30)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, -0.28, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,215,250,.13)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.93, ry * 0.93, -0.28, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, cy, rx * 1.06, ry * 1.06, -0.28, 0, TAU); ctx.stroke();
      // 刻度
      for (let i = 0; i < 48; i++) {
        const a = -0.28 + i / 48 * TAU;
        const t = i % 6 === 0 ? 1.9 : 1;
        const x1 = cx + Math.cos(a) * rx, y1 = cy + Math.sin(a) * ry;
        const x2 = cx + Math.cos(a) * rx * (1 - 0.018 * t), y2 = cy + Math.sin(a) * ry * (1 - 0.018 * t);
        ctx.strokeStyle = i % 6 === 0 ? 'rgba(150,235,255,.4)' : 'rgba(140,225,255,.16)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      // 哨站剪影（右下角）：几何塔体 + 天线
      ctx.restore();
      const baseY = h * 0.86;
      ctx.fillStyle = 'rgba(6,12,18,.9)';
      ctx.beginPath();
      ctx.moveTo(w * 0.72, h); ctx.lineTo(w * 0.735, baseY);
      ctx.lineTo(w * 0.79, baseY - h * 0.05); ctx.lineTo(w * 0.83, baseY);
      ctx.lineTo(w * 0.845, h); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(120,210,240,.35)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(w * 0.79, baseY - h * 0.05); ctx.lineTo(w * 0.79, baseY - h * 0.12); ctx.stroke();
      ctx.fillStyle = 'rgba(150,240,255,.9)';
      ctx.beginPath(); ctx.arc(w * 0.79, baseY - h * 0.12, 2.2, 0, TAU); ctx.fill();
      // 远处行星肢光（左下）+ 碎屑环小点，让深空不至于空
      const px0 = w * 0.12, py0 = h * 1.05, pr0 = Math.min(w, h) * 0.68;
      const pg0 = ctx.createRadialGradient(px0 - pr0 * 0.3, py0 - pr0 * 0.45, 0, px0, py0, pr0);
      pg0.addColorStop(0, 'rgba(70,130,170,.20)');
      pg0.addColorStop(0.7, 'rgba(10,24,36,.12)');
      pg0.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pg0;
      ctx.beginPath(); ctx.arc(px0, py0, pr0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(150,230,255,.28)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(px0, py0, pr0, 0, TAU); ctx.stroke();
      // 碎屑环
      for (let i = 0; i < 26; i++) {
        const a = rnd() * TAU;
        const rr = pr0 * (1.02 + rnd() * 0.05);
        ctx.fillStyle = 'rgba(180,225,245,' + (0.15 + rnd() * 0.25) + ')';
        ctx.fillRect(px0 + Math.cos(a) * rr, py0 + Math.sin(a) * rr, 1.6, 1.6);
      }      // 极细战术网格（仅下方 40%）
      ctx.strokeStyle = 'rgba(90,170,205,.035)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < w; x += 72) { ctx.moveTo(x, h * 0.6); ctx.lineTo(x, h); }
      for (let y = h * 0.6; y < h; y += 72) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();
    } else {
      // —— 破晓：太阳 + 光锥 + 母港剪影 ——
      // 光锥（体积光）
      for (let i = 0; i < 5; i++) {
        const spread = (i / 4 - 0.5) * 1.6;
        const g = ctx.createLinearGradient(sunX, sunY, sunX + spread * w * 0.6, 0);
        g.addColorStop(0, 'rgba(255,180,110,.10)');
        g.addColorStop(1, 'rgba(255,180,110,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(sunX - 12, sunY);
        ctx.lineTo(sunX + spread * w * 0.8 - 60, 0);
        ctx.lineTo(sunX + spread * w * 0.8 + 60, 0);
        ctx.lineTo(sunX + 12, sunY);
        ctx.closePath(); ctx.fill();
      }
      // 太阳本体 + 光晕
      const halo = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.min(w, h) * 0.42);
      halo.addColorStop(0, 'rgba(255,236,196,.95)');
      halo.addColorStop(0.18, 'rgba(255,190,110,.55)');
      halo.addColorStop(0.45, 'rgba(255,140,60,.20)');
      halo.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,244,214,.98)';
      ctx.beginPath(); ctx.arc(sunX, sunY, Math.min(w, h) * 0.055, 0, TAU); ctx.fill();
      // 地平线雾带
      const haze = ctx.createLinearGradient(0, h * 0.62, 0, h);
      haze.addColorStop(0, 'rgba(255,150,80,0)');
      haze.addColorStop(0.55, 'rgba(255,150,80,.12)');
      haze.addColorStop(1, 'rgba(255,140,70,.26)');
      ctx.fillStyle = haze; ctx.fillRect(0, h * 0.62, w, h * 0.38);

      // 三层母港剪影（后→前，越来越黑）
      const ridge = (baseY, amp, color, seedOff) => {
        let s2 = 8000 + seedOff;
        const r2 = () => { s2 = (s2 * 9301 + 49297) % 233280; return s2 / 233280; };
        ctx.beginPath();
        ctx.moveTo(0, h);
        let x = 0;
        while (x < w) {
          const step = 30 + r2() * 70;
          const y = baseY - r2() * amp;
          ctx.lineTo(x, y);
          x += step;
        }
        ctx.lineTo(w, h); ctx.closePath();
        ctx.fillStyle = color; ctx.fill();
        // 顶部逆光描边
        ctx.strokeStyle = 'rgba(255,170,100,.22)'; ctx.lineWidth = 1;
        ctx.stroke();
      };
      ridge(h * 0.80, h * 0.05, 'rgba(38,20,26,.62)', 11);
      ridge(h * 0.87, h * 0.04, 'rgba(22,12,18,.85)', 23);
      // 前排母港结构：塔吊 + 泊位 + 舰体
      ctx.fillStyle = 'rgba(10,6,10,.95)';
      const by = h * 0.95;
      ctx.fillRect(0, by, w, h - by);
      for (let i = 0; i < 6; i++) {
        const bx = w * (0.04 + i * 0.17) + rnd() * 30;
        const bw = 14 + rnd() * 26;
        const bh = h * (0.05 + rnd() * 0.1);
        ctx.fillRect(bx, by - bh, bw, bh);
        // 塔吊横臂
        if (i % 2 === 0) {
          ctx.fillRect(bx - 18, by - bh - 4, bw + 44, 4);
          ctx.fillRect(bx + bw * 0.5, by - bh - 26, 3, 22);
        }
        // 舷窗灯
        ctx.fillStyle = 'rgba(255,190,120,.75)';
        for (let k = 0; k < 3; k++) ctx.fillRect(bx + 4, by - bh + 8 + k * 10, 4, 3);
        ctx.fillStyle = 'rgba(10,6,10,.95)';
      }
      // 泊位灯光（暖色小点）
      for (let i = 0; i < 26; i++) {
        const x = rnd() * w, y = by - rnd() * h * 0.06;
        ctx.fillStyle = i % 4 === 0 ? 'rgba(255,240,200,.8)' : 'rgba(255,170,90,.55)';
        ctx.fillRect(x, y, 2, 2);
      }
    }

    if (stage >= 2) {
      // —— 天裂：主裂 + 两条分叉，宽暗底 + 亮紫核心 ——
      const rx0 = w * 0.7;
      const path = [];
      let x = rx0, y = -10;
      while (y < h * 0.72) {
        path.push([x, y]);
        y += h * 0.045 + rnd() * h * 0.02;
        x += (rnd() - 0.45) * w * 0.035;
      }
      const drawCrack = (pts, wide) => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.strokeStyle = wide ? 'rgba(60,10,70,.85)' : 'rgba(220,120,255,.9)';
        ctx.lineWidth = wide ? 16 : 2.4;
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.stroke();
        if (!wide) {
          ctx.strokeStyle = 'rgba(255,235,255,.85)'; ctx.lineWidth = 1;
          ctx.stroke();
        }
      };
      ctx.save(); ctx.shadowColor = 'rgba(190,90,255,.8)'; ctx.shadowBlur = 26;
      drawCrack(path, true);
      drawCrack(path, false);
      ctx.restore();
      // 分叉
      const fork = (from, dir) => {
        let px = path[from][0], py = path[from][1];
        const pts = [[px, py]];
        for (let i = 0; i < 4; i++) {
          px += dir * (w * 0.02 + rnd() * w * 0.02);
          py += h * 0.03 + rnd() * h * 0.02;
          pts.push([px, py]);
        }
        ctx.save(); ctx.shadowColor = 'rgba(190,90,255,.7)'; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.strokeStyle = 'rgba(230,150,255,.75)'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.restore();
      };
      fork(3, -1); fork(5, 1); fork(7, -1);
      // —— 极光绸带 ——
      for (let i = 0; i < 3; i++) {
        const y0 = h * (0.08 + i * 0.09);
        const g = ctx.createLinearGradient(0, y0, w, y0 + h * 0.12);
        g.addColorStop(0, 'rgba(120,90,255,0)');
        g.addColorStop(0.4, i === 1 ? 'rgba(130,220,255,.13)' : 'rgba(160,110,255,.15)');
        g.addColorStop(1, 'rgba(80,220,200,0)');
        ctx.strokeStyle = g; ctx.lineWidth = h * 0.03 + i * 6;
        ctx.beginPath();
        ctx.moveTo(-20, y0);
        ctx.bezierCurveTo(w * 0.3, y0 - h * 0.06, w * 0.55, y0 + h * 0.09, w + 20, y0 - h * 0.02);
        ctx.stroke();
      }
      // —— 逆光残骸 ——
      for (let i = 0; i < 8; i++) {
        const x2 = rnd() * w, y2 = h * (0.16 + rnd() * 0.46);
        const s2 = 8 + rnd() * 18;
        ctx.save(); ctx.translate(x2, y2); ctx.rotate(rnd() * TAU);
        ctx.fillStyle = 'rgba(16,10,20,.92)';
        ctx.beginPath();
        ctx.moveTo(-s2 / 2, -s2 / 4); ctx.lineTo(s2 / 3, -s2 / 2.4);
        ctx.lineTo(s2 / 2, s2 / 5); ctx.lineTo(-s2 / 3, s2 / 3);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,170,110,.5)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.restore();
      }
    }

    // —— 统一压暗与颗粒 ——
    const vg = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    // 顶部再压一层，保证菜单标题处文字可读
    const top = ctx.createLinearGradient(0, 0, 0, h * 0.35);
    top.addColorStop(0, 'rgba(0,0,0,.35)'); top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, w, h * 0.35);
  },

  ensureMapLayer() {
    if (!this.map) return null;
    const w = this.map.cols * TILE, h = this.map.rows * TILE;
    if (!this.mapLayer) this.mapLayer = document.createElement('canvas');
    if (this.mapLayer.width !== w || this.mapLayer.height !== h || this.mapLayerDirty) {
      this.mapLayer.width = w; this.mapLayer.height = h;
      const c = this.mapLayer.getContext('2d');
      c.clearRect(0, 0, w, h);
      for (let r = 0; r < this.map.rows; r++) {
        for (let col = 0; col < this.map.cols; col++) {
          const t = this.map.at(col, r);
          if (t === 0) continue;
          const x = col * TILE, y = r * TILE;
          if (t === 1) this.drawTile(c, x, y, '#6b4a2e', '#8a6238', false);
          else if (t === 2) this.drawTile(c, x, y, '#2e4a5e', '#4a7a9e', true, '#5599cc');
          else if (t === 3) this.drawTile(c, x, y, '#2b3a66', '#6c8cff', true, '#9fd0ff');
          else if (t === 4) { /* 产生点有动画，逐帧动态绘制 */ }
          else if (t === 5) this.drawTile(c, x, y, '#2e2e3e', '#8888aa', true);
        }
      }
      this.mapLayerDirty = false;
    }
    return this.mapLayer;
  },

  // ---------- 界面切换 ----------
  show(id) {
    document.querySelectorAll('.screen').forEach(s => { s.classList.add('hidden'); s.classList.remove('enter'); });
    const el = document.getElementById('screen-' + id);
    if (el) {
      el.classList.remove('hidden');
      void el.offsetWidth;
      el.classList.add('enter');
      el.scrollTop = 0;
    }
    const hud = document.getElementById('hud');
    if (id === 'hud') hud.classList.remove('hidden');
    else hud.classList.add('hidden');
    // 回到主菜单时同步背景阶段（通关第5关 / 进入第6关后会有不同底色）
    if (id === 'menu') {
      const st = this.bgStage();
      if (this.bgStageCached !== st) this.buildBgLayer();
      try { document.body.dataset.menuStage = String(st); } catch (e) {}
    }
    if (this.updateOrientationGate) this.updateOrientationGate();
    if (this.updateTouchLive) { this._touchLive = null; this.updateTouchLive(); }
  },
  updateMenuStats() {
    const st = this.bgStage();
    // 主菜单背景阶段：0 深空边境 / 1 破晓母港 / 2 裂隙余波
    try {
      document.body.dataset.menuStage = String(st);
      const meta = document.querySelector('.menu-top-meta span:last-child');
      if (meta) meta.textContent = 'VOL. 0' + (st + 1) + ' · 3247' + (st > 0 ? ' // ' + MENU_BG_TELL[st] : '');
    } catch (e) {}
    this.updateDisplaySetting();
    const unlocked = clamp(Save.data.unlocked || 1, 1, 6);
    const completed = clamp(Save.data.completed || 0, 0, 6);
    const progress = document.getElementById('menu-progress');
    const best = document.getElementById('menu-best');
    this.updateDisplaySetting();
    if (progress) progress.innerHTML = String(unlocked).padStart(2, '0') + ' <small>/ 06</small>';
    if (best) best.textContent = String(Save.data.best && Save.data.best.score || 0).padStart(4, '0');
    const lp = document.getElementById('level-progress');
    const lc = document.getElementById('level-cleared');
    if (lp) lp.textContent = String(unlocked).padStart(2, '0') + ' / 06';
    if (lc) lc.textContent = String(completed).padStart(2, '0');
  },
  // 主菜单「横屏提示」设置项的显示文字
  updateDisplaySetting() {
    const el = document.getElementById('menu-display-val');
    if (!el) return;
    el.textContent = (Save.data && Save.data.rotateSkip) ? '已关闭 ↗' : '首次提示 ↗';
  },

  goMenu() { this.state = 'menu'; this.quickPlay = false; this.paused = false; this.running = false; this.hidePauseOverlay(); this.AudioMgrPlay('main'); this.updateMenuStats(); this.show('menu'); },
  // 操作教程：首次进入时只显示"开始吧"，平时显示"返回主菜单"
  showHelp() {
    const start = document.getElementById('help-start');
    const back = document.getElementById('help-back');
    if (start) start.style.display = this.firstTimeHelp ? '' : 'none';
    if (back) back.style.display = this.firstTimeHelp ? 'none' : '';
    this.show('help');
  },
  // 首次进入：先展示作者声明，点击"知道了"后才正式进入主菜单
  firstEnter() {
    let seen = false;
    try { seen = !!localStorage.getItem('kjh_author_seen_v1'); } catch (e) {}
    if (seen) { this.goMenu(); return; }
    this.state = 'author';
    this.show('author');
  },
  showLoading() { this.state = 'loading'; this.show('loading'); },

  AudioMgrPlay(name) { if (AudioMgr.enabled) AudioMgr.play(name); },

  // ---------- 关卡加载 ----------
  startLevel(id) {
    const lv = LEVELS[id];
    this.level = lv;
    // 进入第6关（无尽）会永久给主菜单加一层"裂隙余波"，这是玩家真实推进过的痕迹
    if (id === 6 && !Save.data.entered6) { Save.data.entered6 = true; Save.save(); }
    // 难度系数：第 4/5/6 关偏高，用于缩短攻击冷却
    this.diff = lv.id >= 4 ? (lv.id === 4 ? 1.25 : lv.id === 5 ? 1.4 : 1.5) : 1.0;
    this.map = new GameMap(lv);
    this.mapLayer = null; this.mapLayerDirty = true;   // 换关必须重建地图缓存层
    this.enemies = []; this.allies = []; this.bullets = []; this.particles = []; this.pickups = []; this.pendingSpawns = [];
    this.wave = -1; this.spawnQueue = []; this.spawnTimer = 0;
    this.flagsTotal = lv.waves.filter(w => w.flag).length;
    this.flagsReached = 0;
    this.timer = lv.timer || 0; this.timerMax = lv.timer || 0;
    this.boss = null; this.bossPhase2 = false;
    this.cd = {};
    for (const id of SKILL_BAR_ORDER) if (id !== 'pulse') this.cd[id] = 0;   // 全部技能冷却初始为0
    this.fireCd = 0; this.shake = 0;
    this.starQuaking = false; this.quakeTimer = 0; this.quakeNext = lv.quakeFreq ? rand(6, 11) : rand(16, 26);
    this._lastWasBlow = false;
    this._finaleStarted = false;   // 最终Boss战是否已开始（防止 checkWaveProgress 反复触发生成多个泰坦）
    this._finalBlowActive = false;
    this._finalBlowGuard = 0;
    this.fullRedWarn = null; this.smallWarns = [];
    this.hazards = []; this.gravityField = null; this.meteors = []; this.sweeps = [];
    this.flashFx = 0;
    // 鼠标蓄力炮：按住左键蓄力，松开释放贯穿炮
    this.charge = { on: false, t: 0, max: 1.4 };
    this._victoryTimer = 0;   // 最终Boss死亡动画计时（非零时倒计时通关）
    this.lastKiller = null;   // 玩家死亡原因，进入关卡时清空
    this.paused = false;
    this.hidePauseOverlay();   // 进入关卡时清除残留的暂停遮罩
    this.endless = { score: 0, wave: 0, elapsed: 0 };
    // 脉冲释放（K）：充能机制，开局默认无释放次数；chargeT 设为满间隔，避免开局瞬间白送一次充能
    this.pulse = { charge: 0, chargeT: 5, combo: 0, lastT: 0 };
    // 纳米重构（5）：充能机制，开局满2层充能（可叠加2次），每10s恢复1层
    this.nano = { charge: 2, t: 10 };
    // 冲刺肘击（J）：充能机制，像脉冲释放一样叠加，每1s累计1次，最多4次；t 设为满间隔，开局不白送
    this.dash = { charge: 0, t: 1 };
    // 星域驰援（友军）：逐关触发状态
    this.reinforceCount = 0;   // 第4关已触发次数（2/3/4名）
    this.rfTimer = 0;          // 第5/6关补员冷却间隔
    // 快速体验模式：每关重新记录已播报的敌人类型
    if (this.quickPlay) this.quickSeen = {};
    // 第6关无尽独有机制：场上自动生成障碍物计时
    this.obsTimer = lv.endless ? rand(7, 12) : 0;
    this._obsNotified = false;

    // 创建星核
    if (lv.core) {
      const s = this.map.coreSpawn;
      this.core = { cx: (s.col + 0.5) * TILE, cy: (s.row + 0.5) * TILE, hp: lv.coreHp * 2, maxHp: lv.coreHp * 2, alive: true, w: TILE * 2, h: TILE * 2 };
    } else this.core = null;

    // 创建玩家
    this.spawnPlayer();

    // 音乐
    const mus = lv.music === '12.mp3' ? 's12' : lv.music === '34.mp3' ? 's34' : lv.music === '5advance.mp3' ? 's5advance' : lv.music === 'nonezone.mp3' ? 'none' : 's12';
    this.AudioMgrPlay(mus);

    // 进入剧情
    this.showStory(id);
  },

  showStory(id) {
    const st = STORIES[id];
    document.getElementById('story-chapter').textContent = st.chapter;
    document.getElementById('story-title').textContent = st.title;
    document.getElementById('story-text').textContent = st.text;
    // 第3关起难度提示：进入第3关前展示
    const tip = document.getElementById('story-tip');
    if (tip) {
      if (id === 3) {
        tip.textContent = '从第三关开始，难度直线上升，敌人掉落增益的概率已大幅上调！请合理利用增益坚持战斗，通关本关即可解锁强力生存技能——星盾与纳米重构！';
        tip.classList.remove('hidden');
      } else {
        tip.classList.add('hidden');
      }
    }
    this.state = 'story';
    this.show('story');
  },

  beginCombat() {
    if (!this.level || !this.map) return;   // 关卡未加载完成，防御性退出
    this.state = 'playing';
    this.show('hud');
    this.running = true;
    // 双保险：无论从"重新挑战"还是"下一关"进来，技能冷却一律从 0 开始
    this.cd = {};
    for (const id of SKILL_BAR_ORDER) if (id !== 'pulse') this.cd[id] = 0;
    this.setupSkillbar();
    this.setupKeyhint();
    // 开始第一波
    if (this.level.endless) this.nextEndlessWave();
    else this.nextWave();
    this.updateHUD();
    // 第3关开场固定触发星域驰援（3名援军前来支援）
    if (this.level.id === 3) this.triggerReinforce(3);
  },

  spawnPlayer() {
    const s = this.map.playerSpawn;
    const tank = (this.quickPlay || Save.data.completed >= 3) ? 'mk2' : 'mk1';
    const def = TANKS[tank];
    this.player = {
      tank,
      x: (s.col + 0.5) * TILE - TILE * 0.45, y: (s.row + 0.5) * TILE - TILE * 0.45,
      w: TILE * 0.9, h: TILE * 0.9,
      get cx() { return this.x + this.w / 2; },
      get cy() { return this.y + this.h / 2; },
      set cx(v) { this.x = v - this.w / 2; },
      set cy(v) { this.y = v - this.h / 2; },
      hp: def.hp, maxHp: def.hp, alive: true, invuln: 0,
      angle: -Math.PI / 2, aim: -Math.PI / 2, turret: -Math.PI / 2,
      speed: 3.4, fireAt: 0,
      dash: { active: false, t: 0, dx: 0, dy: 0, trail: [] },
      starShield: { active: false, t: 0 },   // 星盾：无敌力场
      buffs: { shield: 0, power: 0, powerStack: 0 },
      respawnAt: 0
    };
  },

  // ---------- 波次 ----------
  nextWave() {
    this.wave++;
    const lv = this.level;
    if (this.wave >= lv.waves.length) {
      // 波次全部完成
      if (lv.timer) {
        // 计时关卡：清完所有波次且场上已无敌时立即获胜，否则继续等待计时结束
        if (this.spawnQueue.length === 0 && this.enemies.length === 0) this.winLevel();
        return;
      }
      if (lv.bossLevel) { this.startBossFinale(); return; }
      this.winLevel();
      return;
    }
    const w = lv.waves[this.wave];
    this.spawnQueue = w.list.slice();
    this.totalInWave = w.list.length;
    this.killedInWave = 0; this.aliveInWave = 0;
    this.spawnTimer = 0.4;
    if (w.flag) { this.flagsReached++; this.bannerBig('大量敌军即将到达战场！'); }
    if (w.announce) this.announceEnemy(w.announce);
    if (w.starQuake) this.triggerStarQuake();
    // 星域驰援：第3关触发旗帜时固定3名援军；第4关每波分别2/3/4名援军
    if (lv.id === 3 && w.flag) this.triggerReinforce(3);
    if (lv.id === 4 && this.reinforceCount < 3) {
      this.triggerReinforce([2, 3, 4][this.reinforceCount]);
      this.reinforceCount++;
    }
  },

  // 每帧尝试刷怪
  spawnTick(dt) {
    if (this.spawnTimer > 0) { this.spawnTimer -= dt; return; }
    if (this.spawnQueue.length === 0) return;
    this.spawnTimer = 0.7;
    const type = this.spawnQueue.shift();
    this.spawnEnemyType(type);
  },

  spawnEnemyType(type) {
    // BOSS（小boss/大boss）必须远离玩家生成，绝不刷到玩家脸上
    const isBoss = !!ENEMY_TYPES[type].boss;
    const pos = this.pickSpawnPos(type, isBoss ? (type === 'titan' ? TILE * 10 : TILE * 8) : 0);
    // 无出生点的关卡：在玩家视野内（当面）生成前，先展示3s预警动画
    if (!this.map.spawns.length && this.inView(pos.x, pos.y)) {
      const s = ENEMY_TYPES[type].size;
      this.pendingSpawns.push({ x: pos.x, y: pos.y, w: TILE * s, h: TILE * s, type, t: 3 });
      this.aliveInWave++;
      return;
    }
    this.placeEnemy(type, pos);
  },

  // 实际生成一个敌人（预警结束或直接生成时调用）
  placeEnemy(type, pos) {
    const e = new Enemy(type, this);
    e.x = pos.x + (Math.random() - 0.5) * TILE * 0.6;
    e.y = pos.y + (Math.random() - 0.5) * TILE * 0.6;
    this.enemies.push(e);
    if (type === 'titan') this.boss = e;   // 无尽模式登场的大boss同样纳入Boss血条
    this.aliveInWave++;
    // 高危精英：入场警示 + 低吼（18血/重甲/免击退）
    if (ENEMY_TYPES[type] && ENEMY_TYPES[type].elite) {
      this.banner('⚠ 高危单位 · 星核屠夫入场：18 血 / 重甲 / 免疫击退', 'small danger');
      AudioMgr.sfx('sieger');
    }
    // 出生点拥挤撤离锚点（仅关卡存在敌人产生点时启用）
    if (this.map.spawns.length) e.spawnPt = { x: pos.x, y: pos.y };
    // 裂隙特效
    this.riftAt(pos.x + e.w / 2, pos.y + e.h / 2);
    // 小Boss出场：已移除出场锁血，登场即可被正常击伤（泰坦的过渡锁血机制仍保留）
    if (ENEMY_TYPES[type].boss && type !== 'titan') {
      this.banner('「' + ENEMY_TYPES[type].name + '」登场！', 'small danger');
    }
    // 首次遭遇记录：快速体验模式下不读历史存档，本关内每个敌人首次出现都重新播报
    const isNew = this.quickPlay ? this.markQuickSeen(type) : Save.markEncounter(type);
    if (type === 'titan') {
      // 无尽模式大boss登场
      Save.markEncounter('titan');
      this.megaBanner('「裂隙泰坦·碎星重铠」来袭');
    } else if (isNew && ENEMY_TYPES[type].kind === 'base') {
      this.pauseForNewEnemy(type);
    } else if (isNew && ENEMY_TYPES[type].boss) {
      this.banner('⚠ !!! 高危敌人：' + ENEMY_TYPES[type].name + ' 出现了 !!!', 'small danger');
    }
  },

  // 判断坐标是否在玩家视野（屏幕）内
  inView(x, y) {
    const cam = this.camera;
    const m = TILE;
    return x >= cam.x - m && x <= cam.x + this.W + m && y >= cam.y - m && y <= cam.y + this.H + m;
  },

  // 3s/1s预警：倒计时结束后正式生成敌人/友军
  updatePendingSpawns(dt) {
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const p = this.pendingSpawns[i];
      p.t -= dt;
      if (p.t <= 0) {
        this.pendingSpawns.splice(i, 1);
        if (p.ally) this.placeAlly(p.x, p.y);
        else this.placeEnemy(p.type, { x: p.x, y: p.y });
      }
    }
  },

  // 绘制生成预警动画（敌人3s红、友军1s绿：脉冲光环 + 倒计时）
  drawPendingSpawns(ctx) {
    const now = performance.now();
    for (const p of this.pendingSpawns) {
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const prog = 1 - (p.t / (p.ally ? 1 : 3));   // 0→1 进度
      const pulse = (Math.sin(now * 0.012) + 1) * 0.5;
      const col = p.ally ? '#7dffb0' : '#ff4d6d';
      // 地面警示圈
      ctx.save();
      ctx.globalAlpha = 0.8;
      const r = Math.max(p.w, p.h) * 0.7;
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (0.6 + pulse * 0.4), 0, TAU);
      ctx.stroke();
      // 收缩圆环：倒计时逐渐聚拢
      ctx.globalAlpha = 0.5;
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (1 - prog), 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // 中央警示叉
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - p.w * 0.3, cy - p.h * 0.3); ctx.lineTo(cx + p.w * 0.3, cy + p.h * 0.3);
      ctx.moveTo(cx + p.w * 0.3, cy - p.h * 0.3); ctx.lineTo(cx - p.w * 0.3, cy + p.h * 0.3);
      ctx.stroke();
      // 倒计时秒数
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd166';
      ctx.font = '900 20px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 6;
      ctx.fillText(Math.ceil(p.t) + 's', cx, cy);
      ctx.restore();
    }
  },

  pickSpawnPos(type, minPlayerDist = 0) {
    const p = this.player;
    let best = null, bestD = -1;
    const tries = minPlayerDist > 0 ? 40 : 1;   // BOSS需要远离玩家，多次尝试
    for (let i = 0; i < tries; i++) {
      let x, y;
      // 大关：屏幕外四面八方
      if (this.level.outside || this.level.big) {
        const side = Math.random() * 4 | 0;
        const cam = this.camera, W = this.W, H = this.H;
        const margin = 60;
        if (side === 0) { x = cam.x - margin + Math.random() * (W + margin * 2); y = cam.y - margin; }
        else if (side === 1) { x = cam.x + W + margin; y = cam.y - margin + Math.random() * (H + margin * 2); }
        else if (side === 2) { x = cam.x - margin + Math.random() * (W + margin * 2); y = cam.y + H + margin; }
        else { x = cam.x - margin; y = cam.y - margin + Math.random() * (H + margin * 2); }
      }
      // 1/2/3关：从产生点挑「当前最不拥挤」的一个，避免同一波敌人全从一个点挤成一坨
      else if (this.map.spawns.length) {
        let candList = [], bestCount = Infinity;
        for (const sp of this.map.spawns) {
          const sx = (sp.col + 0.5) * TILE, sy = (sp.row + 0.5) * TILE;
          let n = 0;
          for (const e of this.enemies) if (e.alive && Math.hypot(e.cx - sx, e.cy - sy) < TILE * 2.4) n++;
          for (const ps of this.pendingSpawns) if (Math.hypot(ps.x + ps.w / 2 - sx, ps.y + ps.h / 2 - sy) < TILE * 2.4) n++;
          if (n < bestCount) { bestCount = n; candList = [sp]; }
          else if (n === bestCount) candList.push(sp);
        }
        const sp = candList.length ? candList[Math.random() * candList.length | 0] : this.map.spawns[0];
        x = (sp.col + 0.5) * TILE; y = (sp.row + 0.5) * TILE;
        // 沿产生点方向做少量错位，进一步减少重叠（上/下边缘横向错位，左右边缘纵向错位）
        const jitter = TILE * 0.45;
        if (sp.row <= 1 || sp.row >= this.map.rows - 2) x += rand(-jitter, jitter);
        else y += rand(-jitter, jitter);
      }
      else { x = TILE * 2; y = TILE; }
      const pos = this.clampToMap(x, y);
      if (minPlayerDist <= 0) return pos;
      const d = (p && p.alive) ? dist(pos.x, pos.y, p.cx, p.cy) : Infinity;
      if (d >= minPlayerDist) return pos;
      if (d > bestD) { bestD = d; best = pos; }
    }
    return best || this.clampToMap(TILE * 2, TILE);
  },

  clampToMap(x, y) {
    const maxX = this.map.cols * TILE - TILE;
    const maxY = this.map.rows * TILE - TILE;
    return { x: clamp(x, TILE, maxX), y: clamp(y, TILE, maxY) };
  },

  // 无尽模式波次
  nextEndlessWave() {
    this.endless.wave++;
    const w = this.endless.wave;
    const wv = Math.min(w, 12);
    // 基础兵种池随波次逐步解锁（前几波不会一上来就满编）
    const pool = ['grunt', 'grunt', 'heavy'];
    if (w >= 2) pool.push('sniper');
    if (w >= 3) pool.push('charger', 'bomber');
    if (w >= 4) pool.push('shifter', 'mortar');
    if (w >= 6) pool.push('weaver');
    if (w >= 8) pool.push('lancer', 'ripper');
    if (w >= 10) pool.push('beacon', 'halo');
    if (w >= 12) pool.push('splitter', 'sieger');
    let list = [];
    const count = Math.min(6 + w * 2, 30);   // 数量随波次上升但设上限，避免后期一屏丧尸
    for (let i = 0; i < count; i++) {
      list.push(pool[Math.random() * pool.length | 0]);
    }
    // —— Boss 登场节奏重做 ——
    // 旧版第5波起每波必出小Boss，密度过高；改为：第9波起每4波一次小Boss，且每12波只有一次大Boss。
    if (w >= 9 && (w - 9) % 4 === 0) {
      let small = 1;
      if (w >= 18) small = 2;
      if (w >= 26) small = 3;
      const bossPool = ['overseer', 'phantom', 'raider'];
      for (let i = 0; i < small; i++) list.push(bossPool[Math.random() * 3 | 0]);
      this._endlessBossWave = true;
    } else {
      this._endlessBossWave = false;
    }
    // 大Boss：第15波起每12波登场一次（15/27/39…），且不与小Boss同波
    if (w >= 15 && (w - 15) % 12 === 0) {
      list.push('titan');
      this._endlessBossWave = true;
      if (this.level.id !== 6) list = list.filter(t => t !== 'beacon');
    }
    // 每 5 波安排一次“喘息波”：只出轻型单位，数量缩减，给玩家补状态
    if (w % 5 === 0 && !this._endlessBossWave) {
      list = list.map(t => (t === 'heavy' || t === 'charger' || t === 'beacon') ? 'grunt' : t);
      list = list.slice(0, Math.max(6, Math.floor(list.length * 0.7)));
    }
    this.spawnQueue = list;
    this.totalInWave = list.length; this.killedInWave = 0; this.aliveInWave = 0;
    this.spawnTimer = 0.5;
    if (this.level.id === 6) {
      // 第6关纯旗帜波次：独有播报 + 每轮旗帜固定触发星域驰援
      this.bannerBig('第' + this.endless.wave + '波敌军袭来了！');
      this.triggerReinforce(4);
    } else {
      this.bannerBig('大量敌军即将到达战场！');
    }
    // 无尽补给概率梯度提升到25%
  },

  // ---------- 敌人被击杀 ----------
  onEnemyKilled(e) {
    // 死亡爆炸：所有敌机（含Boss、无尽模式）阵亡时炸毁周围一圈陨石与钢铁障碍物
    this.deathExplosion(e.cx, e.cy, Math.max(1, Math.round(e.size * 1.2)), e.color);
    if (e.type === 'titan') {
      // Boss 阵亡后清空所有与其绑定的场效应，避免死亡后仍在伤害玩家
      this.gravityField = null; this.meteors = []; this.sweeps = [];
      this._finalBlowActive = false; this._finalBlowGuard = 0;
      this.fullRedWarn = null; this.smallWarns = [];
      if (this.boss === e) this.boss = null;
      if (this.level.endless) {
        // 无尽模式：击杀泰坦不结束游戏，巨额分数奖励并继续
        this.endless.score += 1000;
        this.banner('裂隙泰坦被摧毁！+1000 分', 'small');
      } else {
        // 最终Boss死亡：剧烈爆炸，场上其他敌人一同跟随死亡，播放完死亡动画后通关
        this.megaBanner('裂隙闭合 · 深空重归寂静');
        this.bannerBottom('边境哨站的灯，重新亮了起来。');
        this.explodeFx(e.cx, e.cy, TILE * 8, '#ff4d6d');
        this.shake = max(this.shake, 18);
        for (const en of this.enemies) {
          if (en === e || !en.alive) continue;
          en.alive = false;
          en.deadTimer = 0.8;
          this.deathExplosion(en.cx, en.cy, Math.max(1, Math.round(en.size * 1.2)), en.color);
        }
        this._victoryTimer = 7;   // 最终Boss死亡动画（7s）结束后通关
        // 防止胜利爆炸期间被残留敌方子弹击中而异常死亡：清空敌方子弹并让玩家全程无敌
        this.bullets = this.bullets.filter(b => b.isPlayer);
        if (this.player) this.player.invuln = Math.max(this.player.invuln || 0, 7);
      }
      return;
    }
    this.killedInWave++;
    // 分裂孢子：死亡后炸开孢子云（范围 1 点伤害）+ 分裂出 2 个碎岩步兵（召唤体不计入关卡进度）
    if (e.type === 'splitter') {
      this.hitFx(e.cx, e.cy, '#9be56f');
      this.ringFx(e.cx, e.cy, TILE * 1.5, '#9be56f');
      const pp = this.player;
      if (pp && pp.alive && !pp.dash.active && dist(e.cx, e.cy, pp.cx, pp.cy) < TILE * 1.5) this.damagePlayer(1, e);
      for (let i = 0; i < 10; i++) {
        const a = rand(0, TAU), sp = rand(1.5, 4);
        this.particles.push({ x: e.cx, y: e.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.6), max: 0.6, color: '#b6ff8a', size: rand(1.5, 3), type: 'spark' });
      }
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * TAU;
        const n = new Enemy('grunt', this);
        n.summoned = true;
        n.x = clamp(e.cx - n.w / 2 + Math.cos(a) * e.w * 0.6, TILE, this.map.cols * TILE - TILE * 2);
        n.y = clamp(e.cy - n.h / 2 + Math.sin(a) * e.w * 0.6, TILE, this.map.rows * TILE - TILE * 2);
        this.enemies.push(n);
        this.riftAt(n.cx, n.cy);
      }
      this.banner('分裂孢子爆开，分裂出 2 个碎岩步兵！', 'small');
    }
    // 无尽模式计分
    if (this.level.endless) this.endless.score += e.def.hp * 10;
    // 掉落补给
    let dropChance = 0.15;
    if (this.level.bossLevel || this.level.endless) dropChance = 1.0;   // BOSS关与无尽关：必然掉落
    else if (this.level.id === 4) dropChance = 0.4;                      // 第4关难度高，提高掉落维持生存
    else if (this.level.id === 3) dropChance = 0.35;                     // 第3关难度高，提高掉落维持生存
    if (Math.random() < dropChance) this.dropPickup(e.cx, e.cy);
    // 波次推进检测
    this.checkWaveProgress();
  },

  checkWaveProgress() {
    if (this.state !== 'playing') return;   // 已结束（win/lose/endless结算）不再推进
    const lv = this.level;
    // 只计算"敌人"的3s预警（友军援军会持续补员，其1s预警不算推进，否则第5/6关波次会被永久卡死）
    const pending = this.pendingSpawns.filter(p => !p.ally).length;
    // 普通关：场上所有敌人（含仍在播放死亡爆炸动画、尚未被移除的）全部清除后才判定，避免Boss死亡瞬间提前通关
    // Boss关（第5关）：小Boss一进入死亡动画就算"已清"，立刻推进下一波，不用干等 5 秒爆炸动画播完
    const gone = this.level.bossLevel
      ? !this.enemies.some(e => e.alive)   // 已死（含播放死亡动画中）的不再阻塞推进
      : this.enemies.length === 0;
    if (this.level.endless) {
      if (this.spawnQueue.length === 0 && pending === 0 && this.enemies.length === 0) this.nextEndlessWave();
      return;
    }
    if (this.spawnQueue.length === 0 && pending === 0 && gone) {
      this.waveDone = true;
      if (lv.timer && this.timer > 0) {
        // 计时关卡：出下一波杂兵持续施压
        this.nextWave();
      } else if (lv.bossLevel) {
        if (this.wave < lv.waves.length - 1) this.nextWave();
        else this.startBossFinale();
      } else {
        if (this.wave < lv.waves.length - 1) this.nextWave();
        else this.winLevel();
      }
    }
  },

  startBossFinale() {
    // 只触发一次：checkWaveProgress 每帧调用，若无守卫会在敌人清空后的1.6s延迟内反复排入定时器，
    // 导致1.6s后瞬间生成大量泰坦（场上多个最终Boss）并卡死
    if (this._finaleStarted) return;
    this._finaleStarted = true;
    // 切换Boss音乐
    this.AudioMgrPlay('boss');
    this.bannerBottom('深空的裂隙正在剧烈翻涌……');
    // 延迟生成泰坦：必须仍在进行最终Boss战的关卡中才触发（防止退出/切换关卡后延迟回调误刷泰坦）
    setTimeout(() => {
      if (!this.running || !this._finaleStarted || this.boss) return;
      this.spawnBoss();
    }, 1600);
  },

  spawnBoss() {
    // 出场瞬间：清空地图全场所有障碍物（陨石/钢铁/永不摧毁墙以破碎动画全部清除），地图仅保留玩家与Boss
    this.clearAllObstacles();
    this.megaBanner('「裂隙泰坦·碎星重铠」登场');
    // 大boss远离玩家生成，绝不刷到玩家脸上
    const pos = this.pickSpawnPos('titan', TILE * 10);
    const e = new Enemy('titan', this);
    e.x = pos.x - e.w / 2; e.y = pos.y - e.h / 2;
    e.summonCount = 0; e.phase2 = false; e._shown2 = false;
    e.born = 0;
    this.enemies.push(e);
    this.boss = e;
    Save.markEncounter('titan');
  },

  // 清空全场障碍物：陨石/钢铁/永不摧毁墙以破碎动画全部清除
  clearAllObstacles() {
    let n = 0;
    for (let r = 0; r < this.map.rows; r++)
      for (let c = 0; c < this.map.cols; c++) {
        const t = this.map.at(c, r);
        if (t === 1 || t === 2 || t === 3) { this.map.set(c, r, 0); this.spawnDebris(c, r); n++; }
      }
    if (n > 0) this.shake = Math.max(this.shake, 16);
    return n;
  },

  // 泰坦过渡阶段（血量<400）：锁血30s + 暗紫裂隙雾霭 + 立刻释放一次终末裂隙爆破（此后不再释放）
  bossEnterTransition(e) {
    this.megaBanner('裂隙核心彻底失控！终末裂隙崩塌在即');
    this.bossSkillText('裂隙泰坦', '终末裂隙爆破', 'warn');
    this.banner('裂隙泰坦锁血 · 30秒过渡期无法被击败！', 'danger');
    // 进入终末爆破前，清空所有敌方子弹并取消激光，避免残留的连发/爆破弹在爆破期间瞬秒玩家
    this.bullets = this.bullets.filter(b => b.isPlayer);
    if (e.laser) e.laser = null;
    this.transitionActive = true;         // 全图持续暗紫裂隙雾霭 + 屏幕边缘周期性扭曲晃动
    this.titanFinalBlow(e);               // 立刻释放终末裂隙爆破（仅一次）
    e.cd.fblow = 999999;
  },

  bossEnterPhase2(e) {
    this.bossPhase2 = true;
    this.transitionActive = false;        // 过渡雾霭结束
    this.megaBanner('泰坦进入二阶段·裂隙核心彻底解放');
    this.bossSkillText('裂隙泰坦', '末日反扑', 'done');
    // 末日反扑：立即各召唤一个之前的三个小Boss（仅召唤一次，此后不再召唤），远离玩家生成
    this.spawnEnemyType('phantom');
    this.spawnEnemyType('overseer');
    this.spawnEnemyType('raider');
  },

  // 最终Boss技能播报双模板：phase='warn'（即将发动，有预警/蓄力）｜phase='done'（已发动，瞬间生效）
  bossSkillText(name, skill, phase = 'warn') {
    const isTitan = name === '裂隙泰坦';
    let text;
    if (phase === 'done') text = '「' + name + '」已发动「' + skill + '」！';
    else text = '「' + name + '」即将发动「' + skill + '」——请立刻规避！';
    this.banner(text, isTitan ? 'skill-mega' : 'small');
    if (isTitan) this.shake = Math.max(this.shake, 10);
  },
  // 按技能判定"已发动/即将发动"：已发动=瞬间生效（召唤/连射/瞬移/爆破弹/妖星齐射等）；即将发动=有预警或蓄力（墙体/冲撞/八向激光/终末裂隙爆破）
  bossSkill(e, skillId, name) {
    const done = ['summon', 'doom', 'volley', 'warp', 'gblow', 'blink', 'barrage', 'pulse', 'chain', 'chainfinish', 'gravity', 'crossfire', 'meteor'].indexOf(skillId) >= 0;
    this.bossSkillText(name, SKILL_DISPLAY[skillId] || skillId, done ? 'done' : 'warn');
  },

  spawnAround(e, type, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const r = e.w * 0.7 + 20;
      const n = new Enemy(type, this);
      n.summoned = true;   // 召唤敌人：不计入关卡进度条
      n.x = e.cx - n.w / 2 + Math.cos(a) * r;
      n.y = e.cy - n.h / 2 + Math.sin(a) * r;
      n.x = clamp(n.x, TILE, this.map.cols * TILE - TILE * 2);
      n.y = clamp(n.y, TILE, this.map.rows * TILE - TILE * 2);
      // 无出生点的关卡：视野内召唤同样先展示3s预警
      if (!this.map.spawns.length && this.inView(n.x + n.w / 2, n.y + n.h / 2)) {
        this.pendingSpawns.push({ x: n.x, y: n.y, w: n.w, h: n.h, type, t: 3 });
        this.aliveInWave++;
        continue;
      }
      this.enemies.push(n);
      this.aliveInWave++;
    }
  },

  // ---------- Boss 技能实现 ----------
  aoePulse(e, radius, dmg, slowDur) {
    this.ringFx(e.cx, e.cy, radius, '#ff9e6a');
    if (this.player && this.player.alive && dist(e.cx, e.cy, this.player.cx, this.player.cy) < radius + TILE * 0.5) {
      if (this.player.dash.active) return; // 冲刺可躲避
      this.damagePlayer(dmg, e);
      this.player.slow = slowDur;
    }
    // 打断狙击者预瞄与穿梭者穿墙
    for (const en of this.enemies) {
      if (en.type === 'sniper' && en.state === 'aim') { en.state = 'wander'; en.stateTimer = 5; }
      if (en.type === 'shifter') { en.cd.shift = -7; }
    }
  },

  phantomBlink(e) {
    const p = this.player;
    if (!p || !p.alive) { e.state = 'idle'; return; }
    // 瞬移到玩家旁3格任意墙体后方
    const attempts = 30;
    for (let i = 0; i < attempts; i++) {
      const a = Math.random() * TAU;
      const r = TILE * 3;
      const tx = Math.floor((p.cx + Math.cos(a) * r) / TILE);
      const ty = Math.floor((p.cy + Math.sin(a) * r) / TILE);
      if (this.map.solid(tx, ty) && !this.map.indestructible(tx, ty)) {
        e.setPos(tx * TILE, ty * TILE);
        this.ringFx(e.cx, e.cy, TILE * 1.5, '#b388ff');
        // 环形空间波纹伤害
        if (dist(e.cx, e.cy, p.cx, p.cy) < TILE * 2) this.damagePlayer(1, e);
        e.cd.shift = 0; e.canPhase = true; // 获得穿墙能力
        e.state = 'idle';
        return;
      }
    }
    e.state = 'idle'; // 边界无法瞬移，直接冷却
  },

  // ①邪恶聚集/末日反扑：召唤小兵（星轨狙击者居多），全部从四周袭来
  titanSummon(e) {
    this.bossSkill(e, e.phase2 ? 'doom' : 'summon', '裂隙泰坦');
    const all = () => this.enemies.filter(x => x.alive && x !== e).length;
    // 最终BOSS战统一规则：场上敌军不少于7、不多于15（从四面八方涌来）
    const cur = all();
    let count = Math.max(0, Math.min(7 - cur, 15 - cur));
    const types = ['sniper', 'sniper', 'sniper', 'ripper', 'ripper', 'grunt', 'heavy', 'charger', 'shifter', 'bomber', 'splitter', 'halo', 'sieger'];
    for (let i = 0; i < count; i++) this.spawnFromEdge(e, types[Math.random() * types.length | 0]);
  },
  // 最终BOSS战敌军维护：场上敌军保持在[7,15]，不足则从四面八方补到7
  titanMaintainEnemies(e) {
    const all = () => this.enemies.filter(x => x.alive && x !== e).length;
    const cur = all();
    if (cur >= 15) return;
    const need = Math.min(15 - cur, Math.max(0, 7 - cur));
    if (need <= 0) return;
    const types = ['sniper', 'sniper', 'ripper', 'grunt', 'heavy', 'charger', 'shifter', 'bomber', 'splitter', 'halo'];
    for (let i = 0; i < need; i++) this.spawnFromEdge(e, types[Math.random() * types.length | 0]);
  },
  // 从屏幕四周（视野外边缘）袭来生成
  spawnFromEdge(e, type) {
    const cam = this.camera, W = this.W, H = this.H;
    const margin = 90;
    const side = Math.random() * 4 | 0;
    let x, y;
    if (side === 0) { x = cam.x - margin + Math.random() * (W + margin * 2); y = cam.y - margin; }
    else if (side === 1) { x = cam.x + W + margin; y = cam.y - margin + Math.random() * (H + margin * 2); }
    else if (side === 2) { x = cam.x - margin + Math.random() * (W + margin * 2); y = cam.y + H + margin; }
    else { x = cam.x - margin; y = cam.y - margin + Math.random() * (H + margin * 2); }
    const pos = this.clampToMap(x, y);
    const n = new Enemy(type, this);
    n.summoned = true;   // 召唤敌人：不计入关卡进度条
    n.x = clamp(pos.x, TILE, this.map.cols * TILE - TILE * 2);
    n.y = clamp(pos.y, TILE, this.map.rows * TILE - TILE * 2);
    this.enemies.push(n);
    this.aliveInWave++;
    this.riftAt(n.cx, n.cy);
  },

  // ②召唤墙体障碍物：从屏幕边界一侧直线延伸生成，最终连接到对面屏幕边界；混合陨石与钢铁；频率低，覆盖率≤20%
  titanWallStart(e) {
    this.bossSkill(e, 'wall', '裂隙泰坦');
    const C = this.map.cols, R = this.map.rows;
    const horizontal = Math.random() < 0.5;
    const p = this.player;
    const line = [];
    if (horizontal) {
      const pr = p ? Math.floor(p.cy / TILE) : -1;
      let r = 1 + (Math.random() * (R - 2) | 0);
      if (Math.abs(r - pr) < 2) r = 1 + ((r - 1 + 3) % (R - 2));
      for (let c = 1; c < C - 1; c++) line.push([c, r]);
    } else {
      const pc = p ? Math.floor(p.cx / TILE) : -1;
      let c = 1 + (Math.random() * (C - 2) | 0);
      if (Math.abs(c - pc) < 2) c = 1 + ((c - 1 + 3) % (C - 2));
      for (let r = 1; r < R - 1; r++) line.push([c, r]);
    }
    e.wallAnim = { line, t: 0, dur: 2.4, n: 0 };
    e.state = 'walling';
  },
  titanWallTick(e, dt) {
    const wa = e.wallAnim;
    if (!wa) { e.state = 'idle'; return; }
    wa.t += dt;
    const target = Math.floor((wa.t / wa.dur) * wa.line.length);
    for (let i = wa.n; i < target; i++) {
      const [c, r] = wa.line[i];
      if (!this.map.indestructible(c, r) && this.map.coverage() < 0.20) {
        this.map.set(c, r, Math.random() < 0.6 ? 1 : 2);
        this.spawnDebris(c, r);
      }
    }
    wa.n = Math.max(wa.n, target);
    // 玩家自动挤出墙体区域，不受伤
    this.displacePlayer();
    if (wa.t >= wa.dur) { e.wallAnim = null; e.state = 'idle'; }
  },

  displacePlayer() {
    const p = this.player;
    if (!p) return;
    const c = Math.floor(p.cx / TILE), r = Math.floor(p.cy / TILE);
    if (this.map.solid(c, r)) {
      // 尝试附近空格
      for (let rr = -2; rr <= 2 && this.map.solid(c, r); rr++)
        for (let cc = -2; cc <= 2; cc++) {
          if (!this.map.solid(c + cc, r + rr)) { p.cx = (c + cc + 0.5) * TILE; p.cy = (r + rr + 0.5) * TILE; return; }
        }
    }
  },

  titanCharge(e) {
    // ③带红预警冲撞：朝玩家高速冲锋，不会被友军碰撞阻拦，会把友军和玩家撞飞一大段距离
    const p = this.player;
    if (!p || !p.alive) { e.state = 'idle'; return; }
    const ang = Math.atan2(p.cy - e.cy, p.cx - e.cx);
    e.charge = { ang, t: 1.1, vx: Math.cos(ang) * TILE * 8, vy: Math.sin(ang) * TILE * 8, sx: e.cx, sy: e.cy };
    e.state = 'idle';
    // 红预警视觉
    this.warnCircle(e.cx, e.cy, e.w * 0.9, '#ff2b4a');
    AudioMgr.sfx('alert');
  },

  // 裂隙狂冲（二阶段）：连续5次锁定玩家冲撞，第3次后瞬移再冲2次，伴随残影/拖影；与一阶段冲撞相同仅次数不同
  titanFuryCharge(e) {
    const p = this.player;
    if (!p || !p.alive) { e.state = 'idle'; return; }
    e.fury = { total: 5, seg: 1 };
    this._furyChargeStart(e);
  },
  _furyChargeStart(e) {
    const p = this.player;
    if (!p || !p.alive) { e.fury = null; e.state = 'idle'; return; }
    const ang = Math.atan2(p.cy - e.cy, p.cx - e.cx);
    e.charge = { ang, t: 1.1, vx: Math.cos(ang) * TILE * 8, vy: Math.sin(ang) * TILE * 8, fury: true, sx: e.cx, sy: e.cy };
    this.warnCircle(e.cx, e.cy, e.w * 0.9, '#ff2b4a');
    AudioMgr.sfx('alert');
  },

  // 将实体沿方向推飞一大段距离（遇墙/实体停止，避免卡出墙外）
  // 冲撞/肘击的击退特效：player=玩家撞飞敌人（青蓝劲风环 + 外扩箭头）
  //                        enemy =敌人撞飞玩家（橙红冲击环 + 碎裂火花，幅度更大、颜色区分明显）
  shoveFx(x, y, dx, dy, who = 'player') {
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len, ny = dy / len;
    const friendly = who === 'player';
    const col = friendly ? '#7ff0ff' : '#ff5a3c';
    // 冲击环
    this.ringFx(x, y, TILE * (friendly ? 1.15 : 1.6), col);
    // 沿击退方向的扇形劲风线
    const base = Math.atan2(ny, nx);
    const n = friendly ? 7 : 12;
    for (let i = 0; i < n; i++) {
      const a = base + (i / (n - 1) - 0.5) * (friendly ? 1.5 : 2.1);
      const sp = rand(friendly ? 2.2 : 3.4, friendly ? 5.0 : 8.0);
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.22, 0.45), max: 0.45,
        color: i % 3 === 0 ? '#ffffff' : col,
        size: rand(1.8, 3.4), type: 'spark'
      });
    }
    // 命中点冲击十字 / 碎裂块（敌方撞飞玩家更重）
    for (let i = 0; i < (friendly ? 4 : 8); i++) {
      const a = base + Math.PI + rand(-0.9, 0.9);
      this.particles.push({
        x, y, vx: Math.cos(a) * rand(1, friendly ? 2.5 : 4.5), vy: Math.sin(a) * rand(1, friendly ? 2.5 : 4.5),
        life: rand(0.35, 0.7), max: 0.7, color: friendly ? '#9be7ff' : '#ffb347',
        size: rand(2, 4.2), type: 'debris', grav: 0.16
      });
    }
    this.shake = Math.max(this.shake, friendly ? 4 : 9);
    AudioMgr.sfx('hit');
  },

  // 将实体沿方向推飞一大段距离（遇墙停止，避免卡出墙外）
  // 只做墙体阻挡：撞击瞬间双方还重叠着，若再判实体阻挡，第一次位移就会被判"被挡"，导致推不动
  // 敌人被玩家撞飞：设置平滑推退（连续位移，不是瞬移），走 updateEnemy 里的 knockT
  shoveEnemy(e, dx, dy, dist, dur = 0.3) {
    if (e && e.def && e.def.elite) { e.knockT = 0; return; }   // 高危精英太重，肘击推不动
    const len = Math.hypot(dx, dy) || 1;
    e.knockVX = dx / len; e.knockVY = dy / len;
    e.knockSpeed = dist / (dur * TILE);
    e.knockT = dur;
  },

  // 玩家被敌人撞飞：平滑推退 + 红屏 + 力度提示
  shovePlayer(p, dx, dy, dist, dur = 0.34, srcName) {
    if (!p || !p.alive) return;
    const len = Math.hypot(dx, dy) || 1;
    p.knock = { vx: dx / len, vy: dy / len, speed: dist / (dur * TILE), t: dur };
    this.hurtT = 0.65; this.hurtMax = 0.65;
    this.flashFx = Math.max(this.flashFx || 0, 40);
    this.shake = Math.max(this.shake, 14);
    this.bannerBig('被撞飞！', 'danger');
    this.bannerBottom('冲击来源：' + (srcName || '敌方冲撞'));
  },

  knockbackEntity(ent, dx, dy, dist) {
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len, ny = dy / len;
    const step = TILE * 0.5;
    for (let i = 0; i < Math.round(dist / step); i++) {
      ent.x += nx * step; ent.y += ny * step;
      if (this.entityHitWall(ent, false)) { ent.x -= nx * step; ent.y -= ny * step; break; }
    }
    ent.x = clamp(ent.x, TILE, this.map.cols * TILE - ent.w - TILE * 0.5);
    ent.y = clamp(ent.y, TILE, this.map.rows * TILE - ent.h - TILE * 0.5);
  },

  // 裂隙泰坦瞬移（全阶段可用）：卡墙脱困 + 高频机动，瞬移到开阔地带（优先远离玩家≥4格，兜底清空地保证永不失败）
  titanBlink(e) {
    const p = this.player;
    const ox = e.x, oy = e.y;
    // 采样合法落点：可选"远离玩家"约束
    const sample = (requireDist) => {
      const cand = [];
      for (let i = 0; i < 220; i++) {
        const c = 1 + (Math.random() * (this.map.cols - 2) | 0);
        const r = 1 + (Math.random() * (this.map.rows - 2) | 0);
        e.setPos((c + 0.5) * TILE, (r + 0.5) * TILE);
        if (this.entityHitWall(e, false)) continue;   // 车身覆盖范围不能有墙
        if (this.entityBlocked(e)) continue;          // 不能与任何实体重叠
        if (requireDist && p && p.alive && Math.hypot(e.cx - p.cx, e.cy - p.cy) < TILE * 4) continue;  // 优先远离玩家
        cand.push({ x: e.x, y: e.y });
      }
      return cand;
    };
    let cand = sample(true);
    if (!cand.length) cand = sample(false);   // 开阔地带不足时放宽"远离玩家"
    if (!cand.length) {
      // 终极兜底：在随机位置清出一小块空地再瞬移，保证脱困永不失败
      for (let i = 0; i < 240; i++) {
        const c = 3 + (Math.random() * (this.map.cols - 6) | 0);
        const r = 3 + (Math.random() * (this.map.rows - 6) | 0);
        e.setPos((c + 0.5) * TILE, (r + 0.5) * TILE);
        if (this.entityBlocked(e)) continue;
        if (p && p.alive && Math.hypot(e.cx - p.cx, e.cy - p.cy) < TILE * 3) continue;
        const c0 = Math.floor(e.x / TILE), r0 = Math.floor(e.y / TILE);
        const c1 = Math.floor((e.x + e.w) / TILE), r1 = Math.floor((e.y + e.h) / TILE);
        for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
          const t = this.map.at(cc, rr);
          if (t === 1 || t === 2) { this.map.set(cc, rr, 0); this.spawnDebris(cc, rr); }
        }
        cand.push({ x: e.x, y: e.y });
        break;
      }
    }
    if (!cand.length) { e.setPos(ox + e.w / 2, oy + e.h / 2); return false; }
    const spot = cand[Math.random() * cand.length | 0];
    // 原地残影 + 目的地涌现特效
    this.ringFx(e.cx, e.cy, TILE * 1.8, '#ff3d5e');
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      this.particles.push({ x: e.cx + Math.cos(a) * TILE * 0.8, y: e.cy + Math.sin(a) * TILE * 0.8, vx: Math.cos(a) * rand(1, 3.2), vy: Math.sin(a) * rand(1, 3.2), life: rand(0.3, 0.6), max: 0.6, color: '#ff3d5e', size: rand(2, 4), type: 'spark' });
    }
    // 闪现补帧动画：记录起点→终点，供 drawEnemy 绘制残影与插值移动（不吞已触发技能）
    e.blinkAnim = { t: 0, dur: 0.2, fromX: e.cx, fromY: e.cy, toX: spot.x + e.w / 2, toY: spot.y + e.h / 2 };
    e.setPos(spot.x + e.w / 2, spot.y + e.h / 2);
    this.ringFx(e.cx, e.cy, TILE * 1.8, '#ff3d5e');
    this.shake = Math.max(this.shake, 8);
    AudioMgr.sfx('warp');
    return true;
  },

  // ⑥虚空引力场：以Boss为圆心拉扯玩家，减速并持续小伤害；向外跑需要顶着吸力
  titanGravity(e) {
    this.gravityField = { x: e.cx, y: e.cy, r: TILE * 7.5, t: 3.6, hitT: 0 };
    this.ringFx(e.cx, e.cy, TILE * 3, '#c74bff');
  },
  // ⑦星陨雨：全图随机9个落点红预警，2.6s后陨星砸落
  titanMeteorRain(e) {
    this.meteors = this.meteors || [];
    const n = e.phase2 ? 12 : 9;
    for (let i = 0; i < n; i++) {
      const x = TILE + Math.random() * (this.map.cols * TILE - TILE * 2);
      const y = TILE + Math.random() * (this.map.rows * TILE - TILE * 2);
      this.meteors.push({ x, y, t: 2.6 });
      this.warnCircle(x, y, TILE * 1.6, '#ff9640');
    }
  },
  // ⑧轨道扫射：以Boss当前坐标为中心的两条旋转激光，持续4.5s缓慢扫过全场
  titanSweepLaser(e) {
    this.sweeps = this.sweeps || [];
    const base = Math.random() * TAU;
    for (let i = 0; i < 2; i++) {
      this.sweeps.push({ x: e.cx, y: e.cy, a: base + i * Math.PI / 2, rot: (i ? -1 : 1) * 0.38, t: 4.5, hitT: 0 });
    }
    AudioMgr.sfx('laser');
  },
  // ⑨裂隙十字炮：以Boss为中心分两轮打出 8 向 + 斜 8 向弹幕
  titanCrossfire(e) {
    this.crossFlash = { t: 0.4, x: e.cx, y: e.cy };
    for (let k = 0; k < 2; k++) {
      setTimeout(() => {
        if (!this.running || !e.alive || this._finalBlowActive || !this.player || !this.player.alive) return;
        for (let s = 0; s < 8; s++) {
          const a = s / 8 * TAU + (k ? Math.PI / 8 : 0);
          this.enemyShoot(e, a, 2, { speed: 7, color: '#ff4d6d' });
        }
        this.ringFx(e.cx, e.cy, TILE * 2, '#ff4d6d');
      }, k * 420);
    }
  },

  titanVolley(e) {
    // ④定向连射：锁定玩家定向48连射（每次射击都会重新定位玩家位置）
    const p = this.player;
    if (!p || !p.alive) return;
    for (let i = 0; i < 48; i++) {
      setTimeout(() => {
        if (!this.running || !e.alive || this._finalBlowActive) return;
        const pp = this.player;
        if (!pp || !pp.alive) return;
        const ang = Math.atan2(pp.cy - e.cy, pp.cx - e.cx) + (Math.random() - 0.5) * 0.12;
        this.enemyShoot(e, ang, 3, { speed: 8 });
      }, i * (80 + Math.random() * 10));
    }
  },

  titanLaser(e) {
    // ⑤八向激光：1.2s红色预警线 → 长时间8向旋转激光（期间Boss移动，玩家碰到重复扣血，每次扣血后有短暂无敌）
    e.laser = { warn: 1.2, active: false, dur: 5, base: Math.random() * TAU, baseRot: 0, lastHit: 0 };
  },

  titanGiantBlow(e) {
    // ❸巨型裂隙爆破弹（伤害3点）：向玩家当前坐标连续投射，投掷物弹道、空中飞行、不被任何实体阻拦、速度慢可绕掩体
    const p = this.player;
    if (!p || !p.alive) return;
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        if (!this.running || !e.alive || this._finalBlowActive) return;
        const pp = this.player;
        if (!pp || !pp.alive) return;
        const b = new Bullet('enemy', e.cx, e.cy, 0, 3, { mortar: true, tx: pp.cx, ty: pp.cy, speed: 4, color: '#ff6a9e', r: 12 });
        b.shooter = e;
        this.bullets.push(b);
        this.ringFx(e.cx, e.cy, TILE * 0.8, '#ff6a9e');
        AudioMgr.sfx('eshoot');
      }, i * 500);
    }
  },

  titanFinalBlow(e) {
    // 终末裂隙爆破：释放期间Boss停止移动与施展其他技能；两波：第一波全屏超大红色预警圈8s，第二波10个小圈5s
    this._finalBlowActive = true;
    this.finalBlowWave1(e);
    setTimeout(() => {
      if (!this.running || !this._finalBlowActive || !e.alive) return;   // 防止关卡切换/重置后误触发第二波
      this.finalBlowWave2(e);
    }, 8000);
  },

  finalBlowWave1(e) {
    // 以自身为中心的大范围红色预警圈（范围已适当调小，不再覆盖整屏）
    const r = Math.min(TILE * 13, Math.max(this.map.rows * TILE, this.H * 1.2) * 0.9);
    this.fullRedWarn = { t: 8, x: e.cx, y: e.cy, r };
    this.ringFx(e.cx, e.cy, r * 0.5, '#ff2b4a');
    AudioMgr.sfx('alert');
  },
  finalBlowWave2(e) {
    this.fullRedWarn = null;
    this.smallWarns = [];
    for (let i = 0; i < 10; i++) {
      const x = TILE + Math.random() * (this.map.cols * TILE - TILE * 2);
      const y = TILE + Math.random() * (this.map.rows * TILE - TILE * 2);
      this.smallWarns.push({ x, y, t: 5 });
      this.warnCircle(x, y, TILE * 1.6, '#ff4d6d');
    }
  },

  // ---------- 射击 ----------
  enemyShoot(e, angle, dmg, opt = {}) {
    const b = new Bullet('enemy', e.cx, e.cy, angle, dmg, { ...opt, color: opt.color || '#ff7b8f' });
    b.shooter = e;   // 记录发射者，用于玩家死亡原因归属
    this.bullets.push(b);
  },

  playerShoot(angle) {
    const p = this.player;
    const baseDmg = 1 + (p.buffs.power > 0 ? p.buffs.powerStack : 0);
    const b = new Bullet('player', p.cx, p.cy, angle, baseDmg, { color: '#37f6ff' });
    this.bullets.push(b);
    this.muzzleFx(p.cx + Math.cos(angle) * TILE * 0.6, p.cy + Math.sin(angle) * TILE * 0.6);
  },

  // ---------- 鼠标专用：蓄力贯穿炮 ----------
  // 按住左键蓄力，松开时按蓄力时长发射一发贯穿全场的光束炮（3~9伤害）
  fireChargeShot(held) {
    const p = this.player;
    if (!p || !p.alive) return;
    const power = clamp((held - 0.5) / (this.charge.max - 0.5), 0, 1);
    const dmg = 3 + Math.round(power * 6);       // 3 / 4 / ... / 9
    const b = new Bullet('player', p.cx, p.cy, p.aim, dmg, {
      pierce: true, color: '#9be7ff', speed: 17 + power * 7, r: 8 + power * 6, arm: 0
    });
    b.chargeShot = true;
    b.chargePower = power;      // 记下蓄力程度，用于命中边界/墙体时的爆炸强度
    b.trail = [];
    this.bullets.push(b);
    // 后坐力 + 枪口闪光 + 屏幕震动
    this.shake = Math.max(this.shake, 4 + power * 8);
    this.muzzleFx(p.cx + Math.cos(p.aim) * TILE * 0.7, p.cy + Math.sin(p.aim) * TILE * 0.7);
    this.ringFx(p.cx, p.cy, TILE * (0.8 + power), '#9be7ff');
    this.flashFx = Math.max(this.flashFx, 12 + power * 26);
    AudioMgr.sfx('laser');
    // 满蓄力额外沿路径炸开沿线障碍（体现“炮”的威力）
    if (power >= 0.99) {
      for (let d = 1; d <= 6; d++) {
        const c = Math.floor((p.cx + Math.cos(p.aim) * TILE * d) / TILE);
        const r = Math.floor((p.cy + Math.sin(p.aim) * TILE * d) / TILE);
        if (this.map.at(c, r) === 1) this.map.destroyTile(c, r, true);
      }
    }
  },

  // ---------- 技能 ----------
  useSkill(id) {
    const sk = SKILLS[id];
    if (!sk) return;
    if (!this.skillUnlocked(id)) return;
    const p = this.player;
    if (!p || !p.alive) return;
    if (id === 'pulse') { this.releasePulse(); return; }   // 脉冲释放：充能机制
    if (id === 'nano') { this.releaseNano(); return; }     // 纳米重构：充能机制
    if (id === 'shield') { this.activateShield(); return; }  // 星盾：无敌力场
    if (id === 'dash') { this.releaseDash(); return; }     // 冲刺肘击：充能机制（可叠加4次）
    if (this.cd[id] > 0) return;
    this.cd[id] = sk.cd;
    const ang = p.aim;
    if (id === 'pierce') {
      for (let i = 0; i < 10; i++) {
        setTimeout(() => {
          if (!this.running) return;
          const b = new Bullet('player', p.cx, p.cy, p.aim, 3, { pierce: true, color: '#c3a6ff', arm: 0.6 });
          this.bullets.push(b);
        }, i * 120);
      }
    } else if (id === 'blast') {
      for (let i = 0; i < 14; i++) {
        setTimeout(() => {
          if (!this.running) return;
          const a = p.aim + (i - 6.5) * 0.055;   // 密集锥形散射
          const b = new Bullet('player', p.cx, p.cy, a, 3, { blast: true, color: '#ffcf6a', arm: 0.6 });
          this.bullets.push(b);
        }, i * 90);
      }
    } else if (id === 'homing') {
      for (let i = 0; i < 20; i++) {
        setTimeout(() => {
          if (!this.running) return;
          const b = new Bullet('player', p.cx, p.cy, ang + (Math.random() - 0.5), 1, { homing: true, color: '#6aff9e', speed: 6, arm: 0.6 });
          this.bullets.push(b);
        }, i * 70);
      }
    } else if (id === 'rapid') {
      for (let i = 0; i < 16; i++) {
        setTimeout(() => {
          if (!this.running) return;
          const a = p.aim + (Math.random() - 0.5) * 0.55;
          const b = new Bullet('player', p.cx, p.cy, a, 1, { color: '#ffd166', arm: 0.6 });
          this.bullets.push(b);
        }, i * 55);
      }
    }
  },

  startDash() {
    const p = this.player;
    p.dash.active = true;
    p.dash.t = 0.2;
    // 冲刺方向以移动输入为准（键盘/左摇杆），而非鼠标瞄准位置；无移动输入时回退到最后一次移动方向
    let dmx = (this.keys['d'] || this.keys['arrowright'] ? 1 : 0) - (this.keys['a'] || this.keys['arrowleft'] ? 1 : 0);
    let dmy = (this.keys['s'] || this.keys['arrowdown'] ? 1 : 0) - (this.keys['w'] || this.keys['arrowup'] ? 1 : 0);
    if (this.touch.move.active) { dmx = this.touch.move.dx; dmy = this.touch.move.dy; }
    const dlen = Math.hypot(dmx, dmy);
    if (dlen > 0.05) { p.dash.dx = dmx / dlen; p.dash.dy = dmy / dlen; }
    else if (p.lastMoveDx !== undefined) { p.dash.dx = p.lastMoveDx; p.dash.dy = p.lastMoveDy; }
    else { p.dash.dx = Math.cos(p.aim); p.dash.dy = Math.sin(p.aim); }
    p.dash.trail = [];
    // 起手特效：能量爆发光晕 + 冲击环 + 火花
    this.explodeFx(p.cx, p.cy, TILE * 0.7, '#7ff0ff');
    this.ringFx(p.cx, p.cy, TILE * 0.45, '#bffbff');
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU), sp = rand(2, 6);
      this.particles.push({ x: p.cx, y: p.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.25, 0.5), max: 0.5, color: '#7ff0ff', size: rand(1.5, 3), type: 'spark' });
    }
    AudioMgr.sfx('dash');
  },
  // ---------- 冲刺肘击（J 键）充能：像脉冲释放一样叠加，最多4次 ----------
  updateDash(dt) {
    const d = this.dash;
    if (!d) return;
    d.t -= dt;
    if (d.t <= 0 && d.charge < 4) { d.charge++; d.t = 1; }   // 每1s累计1次，最多4次
  },
  releaseDash() {
    const d = this.dash, p = this.player;
    if (!d || d.charge <= 0 || !p || !p.alive) return;
    d.charge--;
    this.startDash();
    this.banner('冲刺肘击', 'small');
    this.updateHUD();
  },

  // ---------- 脉冲释放（K 键） ----------
  updatePulse(dt) {
    const pr = this.pulse;
    if (!pr) return;
    pr.chargeT -= dt;
    if (pr.chargeT <= 0 && pr.charge < 3) { pr.charge++; pr.chargeT = 5; }   // 每5s累计1次，最多3次
    if (pr.combo > 0 && performance.now() - pr.lastT > 2500) pr.combo = 0;    // 2.5s未连击则重置
  },
  releasePulse() {
    const pr = this.pulse, p = this.player;
    if (!pr || pr.charge <= 0 || !p || !p.alive) return;
    pr.charge--;
    // 连续释放叠加连击（1/2/3 级）；已达 Lv.3（连击顶点）后下一次连击重新从 Lv.1 开始，避免连续按压时反复出现两次 Lv.3
    pr.combo = (performance.now() - pr.lastT < 2500) ? (pr.combo >= 3 ? 1 : pr.combo + 1) : 1;
    pr.lastT = performance.now();
    const dmg = pr.combo + 2;                                                // 3 / 4 / 5
    const radius = TILE * (pr.combo >= 3 ? 4.9 : (1.9 + 0.9 * (pr.combo - 1)));  // 范围随连击增大，Lv.3 显著放大
    AudioMgr.sfx('boom2');
    this.shake = Math.max(this.shake, 8 + pr.combo * 4);
    // 华丽特效：双重冲击环 + 星光粒子
    this.ringFx(p.cx, p.cy, radius, '#7ff0ff');
    this.ringFx(p.cx, p.cy, radius * 0.7, '#c3f6ff');
    for (let i = 0; i < 34; i++) {
      const a = rand(0, TAU), sp = rand(3, 7 + pr.combo * 2);
      this.particles.push({ x: p.cx, y: p.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.4, 0.9), max: 0.9, color: i % 3 ? '#7ff0ff' : '#ffffff', size: rand(2, 4.5), type: 'spark' });
    }
    // 命中圆形范围内所有敌人
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(p.cx, p.cy, e.cx, e.cy) <= radius + e.w / 2) {
        // 阻挡小Boss的冲击/冲刺（打断蓄力与冲刺状态，并使其进入10s眩晕）；但无法阻挡最终Boss裂隙泰坦的冲击
        if (e.def.boss && e.type !== 'titan' && (e.state === 'dash' || e.state === 'warn')) {
          e.state = 'idle';
          e.chainSeg = 1; e.chainTimer = 0; e._chainHit = false;
          e.stunT = 10;   // 10s眩晕：期间无法行动，头顶显示眩晕符号
          this.hitFx(e.cx, e.cy, '#7ff0ff');
          this.banner('「' + e.def.name + '」被脉冲震晕了！', 'small');
        }
        e.hit(dmg);
        this.hitFx(e.cx, e.cy, '#7ff0ff');
      }
    }
    // 摧毁脉冲范围内的敌方子弹（玩家/友军子弹不受影响）
    for (const b of this.bullets) {
      if (!b.alive || b.isPlayer) continue;
      if (dist(p.cx, p.cy, b.x, b.y) <= radius + b.r) b.alive = false;
    }
    // 连击清障：Lv.2 摧毁陨石(1)；Lv.3 额外摧毁钢铁墙(2)（范围已放大）
    if (pr.combo >= 2) {
      const cc = Math.floor(p.cx / TILE), cr = Math.floor(p.cy / TILE);
      const cells = Math.ceil(radius / TILE) + 1;
      for (let r = cr - cells; r <= cr + cells; r++) {
        for (let c = cc - cells; c <= cc + cells; c++) {
          const t = this.map.at(c, r);
          if (t !== 1 && t !== 2) continue;
          const wx = (c + 0.5) * TILE, wy = (r + 0.5) * TILE;
          if (dist(p.cx, p.cy, wx, wy) > radius + TILE) continue;
          if (t === 1) this.map.destroyTile(c, r, false);
          else if (t === 2 && pr.combo >= 3) this.map.destroyTile(c, r, true);
        }
      }
    }
    this.banner('脉冲释放 · 连击 Lv.' + pr.combo, 'small');
    this.updateHUD();
  },

  // ---------- 纳米重构（5 键）：回满血量，10s冷却，可叠加2层充能 ----------
  updateNano(dt) {
    if (!this.nano) return;
    this.nano.t -= dt;
    if (this.nano.t <= 0 && this.nano.charge < 2) { this.nano.charge++; this.nano.t = 10; }
  },
  releaseNano() {
    const p = this.player;
    if (!p || !p.alive) return;
    if (!this.nano || this.nano.charge <= 0) return;
    this.nano.charge--;
    p.hp = p.maxHp;
    AudioMgr.sfx('heal');
    this.banner('纳米重构 · 机体完全修复！', 'small');
    // 修复特效：翠绿能量环 + 上浮纳米粒子
    this.ringFx(p.cx, p.cy, TILE * 0.7, '#5eff8a');
    for (let i = 0; i < 30; i++) {
      const a = rand(0, TAU), sp = rand(0.6, 2.6);
      this.particles.push({ x: p.cx + Math.cos(a) * TILE * 0.4, y: p.cy + Math.sin(a) * TILE * 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.6, life: rand(0.4, 0.9), max: 0.9, color: i % 3 ? '#5eff8a' : '#d8ffd0', size: rand(2, 4), type: 'spark' });
    }
    this.updateHUD();
  },

  // ---------- 星盾（6 键）：8s无敌力场，20s冷却 ----------
  updateShield(dt) {
    const p = this.player;
    if (!p || !p.starShield || !p.starShield.active) return;
    p.starShield.t -= dt;
    if (p.starShield.t <= 0) { p.starShield.active = false; this.banner('星盾失效', 'small'); this.updateHUD(); }
  },
  activateShield() {
    const p = this.player;
    if (!p || !p.alive) return;
    if (this.cd.shield > 0) return;
    this.cd.shield = 20;
    p.starShield.active = true; p.starShield.t = 8;
    AudioMgr.sfx('shield');
    this.shake = max(this.shake, 4);
    this.banner('星盾展开 · 8秒无敌！', 'small');
    // 特效：湛蓝双层护盾环 + 扩散光波
    this.ringFx(p.cx, p.cy, TILE * 0.8, '#4da6ff');
    this.ringFx(p.cx, p.cy, TILE * 0.5, '#8fd4ff');
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU), sp = rand(1.5, 5);
      this.particles.push({ x: p.cx, y: p.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.7), max: 0.7, color: i % 3 ? '#4da6ff' : '#bdf0ff', size: rand(1.5, 3.5), type: 'spark' });
    }
    this.updateHUD();
  },

  // ---------- 星域驰援（友军坦克） ----------
  allyShoot(a, ang) {
    const b = new Bullet('player', a.cx, a.cy, ang, 3, { ally: true, color: '#7dffb0', speed: 7 });
    this.bullets.push(b);
    AudioMgr.sfx('shoot');
    this.muzzleFx(a.cx + Math.cos(ang) * TILE * 0.5, a.cy + Math.sin(ang) * TILE * 0.5);
  },
  spawnAllies(n) {
    const p = this.player;
    const cx = p ? p.cx : this.map.cols * TILE / 2;
    const cy = p ? p.cy : this.map.rows * TILE / 2;
    // 无尽模式：队友上限 8 名（含1s预警中尚未出场的）
    if (this.level && this.level.id === 6) {
      const cur = this.allies.filter(x => x.alive).length + this.pendingSpawns.filter(x => x.ally).length;
      n = Math.min(n, Math.max(0, 8 - cur));
      if (n <= 0) return 0;
    }
    let spawned = 0;
    for (let i = 0; i < n; i++) {
      const a = new AllyTank(this, cx, cy);
      let ok = false;
      // 优先在玩家周围找空位（范围更大、尝试更多）
      for (let t = 0; t < 40 && !ok; t++) {
        const ang = rand(0, TAU), d = rand(TILE * 2, TILE * 5);
        a.x = clamp(cx + Math.cos(ang) * d, TILE, this.map.cols * TILE - TILE) - a.w / 2;
        a.y = clamp(cy + Math.sin(ang) * d, TILE, this.map.rows * TILE - TILE) - a.h / 2;
        if (!this.entityBlocked(a) && !this.entityHitWall(a, false)) ok = true;
      }
      // 玩家周围实在找不到：整图随机扫描兜底，保证援军必定登场
      for (let t = 0; t < 60 && !ok; t++) {
        const c = 1 + (Math.random() * (this.map.cols - 2) | 0);
        const r = 1 + (Math.random() * (this.map.rows - 2) | 0);
        a.x = c * TILE; a.y = r * TILE;
        if (!this.entityBlocked(a) && !this.entityHitWall(a, false)) ok = true;
      }
      if (!ok) continue;   // 仍找不到空位则本次跳过
      // 生成前先展示1s预警，给玩家反应时间
      this.pendingSpawns.push({ x: a.x, y: a.y, w: a.w, h: a.h, ally: true, t: 1 });
      spawned++;
    }
    return spawned;
  },
  // 1s预警结束后正式登场
  placeAlly(x, y) {
    const a = new AllyTank(this, x + TILE / 2, y + TILE / 2);
    a.x = x; a.y = y;
    this.allies.push(a);
    this.riftAt(a.cx, a.cy);
  },
  triggerReinforce(n) {
    const cnt = this.spawnAllies(Math.max(1, n | 0));
    if (cnt <= 0) return;   // 没有援军成功登场时不再播报
    AudioMgr.sfx('alert');
    this.banner('星域驰援！');
    this.banner('「' + cnt + '」个坦克前来支援！', 'small');
  },
  updateAllies(dt) {
    const p = this.player;
    // 队友自动避让：检测玩家四周是否被（队友或队友+障碍物）堵住，被队友堵住的方向立即让该队友平滑移开腾出位置
    if (p && p.alive) {
      for (const dir of DIRS4) {
        if (this.playerDirFree(dir[0], dir[1])) continue;
        const blocker = this.findBlockingAlly(p, dir[0], dir[1]);
        if (blocker) this.allyMakeRoom(blocker);
      }
    }
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      if (!a.alive && a.deadTimer <= 0) { this.allies.splice(i, 1); continue; }
      // 避让动画进行中：优先执行逐帧插值移动（强制撤离必须先滑到目标空地，期间暂停自主AI避免拉扯）
      if (a.rooming && a.alive) {
        if (a.roomForce || a.roomGoal) { this.allyRoomStep(a, dt); continue; }
        if (this.allyBlocksPlayer(a)) { this.allyRoomStep(a, dt); continue; }
        // 已为玩家让出空间：平滑收尾并恢复自主AI
        a.rooming = false; a.roomT = 0;
      }
      a.update(dt);
    }
  },
  // 玩家向(dx,dy)方向移动一格时与之碰撞的队友（若有）；仅队友可被调离，墙/障碍不可移动
  findBlockingAlly(p, dx, dy) {
    const px = p.x, py = p.y;
    p.x += dx * TILE; p.y += dy * TILE;
    let found = null;
    for (const a of this.allies) if (a.alive && this.collide(a, p)) { found = a; break; }
    p.x = px; p.y = py;
    return found;
  },
  // 玩家在方向(dx,dy)上是否可移动（无墙、无实体阻挡）
  playerDirFree(dx, dy) {
    const p = this.player;
    if (!p || !p.alive) return true;
    const px = p.x, py = p.y;
    p.x += dx * 8; p.y += dy * 8;
    const free = !this.entityHitWall(p, false) && !this.entityBlocked(p);
    p.x = px; p.y = py;
    return free;
  },
  // 让某位友军朝远离玩家的方向平滑移动，腾出位置（逐帧插值，消除瞬移感）
  allyMakeRoom(a) {
    const p = this.player;
    if (!p || !p.alive) return;
    if (!a.rooming) { a.rooming = true; a.roomT = 0; a.roomForce = false; }
  },
  // 是否仍阻挡玩家四个方向之一
  allyBlocksPlayer(a) {
    const p = this.player;
    if (!p || !p.alive) return false;
    const px = p.x, py = p.y;
    let blocks = false;
    for (const dir of DIRS4) {
      p.x = px + dir[0] * TILE * 0.9; p.y = py + dir[1] * TILE * 0.9;
      if (this.collide(a, p)) { blocks = true; break; }
    }
    p.x = px; p.y = py;
    return blocks;
  },
  // 逐帧向远离玩家的方向移动一小步（补帧式平滑避让）
  allyRoomStep(a, dt) {
    const p = this.player;
    if (!p || !p.alive) { a.rooming = false; return; }
    // 强制滑移：先锁定一处合法空地作为目标，再平滑滑移过去（终点必定是空地，避免卡在墙里）
    if (a.roomForce && !a.roomGoal) {
      a.roomGoal = this.findAllyFreeSpot(a);
      if (!a.roomGoal) { a.rooming = false; a.roomForce = false; a.roomT = 0; return; }
    }
    if (a.roomGoal) {
      const gx = a.roomGoal.x - a.x, gy = a.roomGoal.y - a.y;
      const d = Math.hypot(gx, gy);
      if (d < 2) { a.rooming = false; a.roomForce = false; a.roomGoal = null; a.roomT = 0; return; }
      const step = Math.min(d, TILE * 5 * dt);
      a.x += gx / d * step; a.y += gy / d * step;
      return;
    }
    // 常规避让：远离玩家方向逐帧插值移动（带碰撞检测，正面受阻则垂直微调绕开）
    const dx = a.cx - p.cx, dy = a.cy - p.cy;
    const L = Math.hypot(dx, dy) || 1;
    const ax = dx / L, ay = dy / L;
    const step = TILE * 3.4 * dt;
    const bx = a.x, by = a.y;
    let didMove = 0;
    if (this.moveEntity(a, ax * step, ay * step)) didMove = Math.hypot(a.x - bx, a.y - by);
    else {
      const px = -ay, py = ax;
      if (this.moveEntity(a, px * step, py * step)) didMove = step;
      else if (this.moveEntity(a, -px * step, -py * step)) didMove = step;
    }
    a.roomT = didMove > 1 ? 0 : a.roomT + dt;
    if (a.roomT > 0.5) a.roomForce = true;   // 持续无法移动 → 切换为平滑强制撤离
  },
  // 在附近搜索一块空地（队友避让被完全堵死时的撤离目标点）
  findAllyFreeSpot(a) {
    const cx = a.cx, cy = a.cy;
    for (let t = 0; t < 80; t++) {
      const ang = rand(0, TAU);
      const d = rand(TILE * 2, TILE * 6);
      const nx = clamp(cx + Math.cos(ang) * d, TILE, this.map.cols * TILE - TILE) - a.w / 2;
      const ny = clamp(cy + Math.sin(ang) * d, TILE, this.map.rows * TILE - TILE) - a.h / 2;
      const ox = a.x, oy = a.y;
      a.x = nx; a.y = ny;
      const ok = !this.entityBlocked(a) && !this.entityHitWall(a, false);
      a.x = ox; a.y = oy;
      if (ok) return { x: nx, y: ny };
    }
    return null;
  },
  updateReinforce(dt) {
    const id = this.level.id;
    if (id === 5) {
      // 第5关：保持场上始终不少于4名援军（含1s预警中尚未出场的）
      const alive = this.allies.filter(x => x.alive).length + this.pendingSpawns.filter(p => p.ally).length;
      if (alive < 4 && this.rfTimer <= 0) {
        this.triggerReinforce(4 - alive);
        this.rfTimer = 4;
      }
    } else if (id === 6) {
      // 无尽模式：队友上限 8 名，持续补员补满至8（上限由 spawnAllies 兜底）
      const alive = this.allies.filter(x => x.alive).length + this.pendingSpawns.filter(p => p.ally).length;
      if (alive < 8 && this.rfTimer <= 0) {
        this.triggerReinforce(8 - alive);
        this.rfTimer = 4;
      }
    }
    if (this.rfTimer > 0) this.rfTimer -= dt;
  },

  skillReady(id) {
    if (!this.skillUnlocked(id)) return false;
    if (id === 'pulse') return this.pulse ? this.pulse.charge > 0 : false;
    if (id === 'dash') return this.dash ? this.dash.charge > 0 : false;
    return this.cd[id] <= 0;
  },
  // 快速体验模式：全部技能视为已解锁
  skillUnlocked(id) {
    if (this.quickPlay) return true;
    return Save.data.completed >= SKILLS[id].unlockAt;
  },
  // 快速体验模式：本关内首次见到的敌人记为"新"，触发重新播报
  markQuickSeen(type) {
    if (!this.quickSeen) this.quickSeen = {};
    if (this.quickSeen[type]) return false;
    this.quickSeen[type] = true;
    return true;
  },

  // ---------- 伤害 ----------
  // 玩家死亡原因归属：从伤害来源解析击杀者显示名（敌人实体 / 敌方子弹）
  killerName(src) {
    if (!src) return null;
    const t = src.shooter ? src.shooter.type : src.type;
    const def = t && ENEMY_TYPES[t];
    return def ? def.name : null;
  },

  damagePlayer(dmg, src) {
    const p = this.player;
    if (!p || !p.alive) return;
    if (p.invuln > 0 || p.dash.active) return;
    // 星盾：持续8s无敌力场，期间完全免疫伤害
    if (p.starShield && p.starShield.active) { this.hitFx(p.cx, p.cy, '#4da6ff'); return; }
    if (p.buffs.shield > 0) { p.buffs.shield = 0; this.banner('护盾抵挡了伤害！', 'small'); return; }
    p.hp -= dmg;
    p.invuln = 0.7;
    this.shake = max(this.shake, 6);
    this.hitFx(p.cx, p.cy, '#7ff');
    if (p.hp <= 0) {
      const killer = this.killerName(src);
      if (killer) this.lastKiller = killer;
      p.hp = 0; p.alive = false;
      AudioMgr.sfx('pdeath');
      // 机体阵亡爆炸：炸毁周围一圈陨石与钢铁障碍物
      this.deathExplosion(p.cx, p.cy, 1, '#39d0ff');
      // 失败判定
      const lv = this.level;
      if (lv.core && this.core && this.core.alive) {
        // 可复活：播报阵亡，等待基地星核复活
        p.respawnAt = performance.now() + 1500;
        this.banner('机体死亡，将在基地星核复活');
      } else {
        this.loseLevel();
      }
    }
    this.updateHUD();
  },

  damageCore(dmg) {
    if (!this.core || !this.core.alive) return;
    this.core.hp -= dmg;
    this.shake = max(this.shake, 8);
    this.hitFx(this.core.cx, this.core.cy, '#ffd166');
    AudioMgr.sfx('corehit');
    if (this.core.hp <= 0) { this.core.hp = 0; this.core.alive = false; this.loseLevel(); }
    this.updateHUD();
  },

  // ---------- 胜负 ----------
  winLevel() {
    if (this.state !== 'playing') return;
    this.state = 'win'; this.running = false;
    // 结算时清空所有 Boss 场效应与蓄力状态，避免遮罩后仍在扣血/闪屏
    this.gravityField = null; this.meteors = []; this.sweeps = []; this.hazards = [];
    this.fullRedWarn = null; this.smallWarns = [];
    this._finalBlowActive = false; this._finalBlowGuard = 0;
    if (this.charge) { this.charge.on = false; this.charge.t = 0; }
    this.AudioMgrPlay('main');
    const lv = this.level;
    // 存档解锁
    if (lv.id === 6) { this.state = 'endless'; this.showEndless(); return; }
    Save.unlockUntil(lv.id + 1);
    Save.completeLevel(lv.id);
    // 计算解锁内容
    const unlocks = [];
    if (lv.id === 1) unlocks.push({ type: 'skill', id: 'pierce' });
    if (lv.id === 2) unlocks.push({ type: 'skill', id: 'dash' }, { type: 'skill', id: 'blast' });
    if (lv.id === 3) unlocks.push({ type: 'skill', id: 'homing' }, { type: 'skill', id: 'pulse' }, { type: 'tank', id: 'mk2' });
    if (lv.id === 4) unlocks.push({ type: 'skill', id: 'rapid' });
    this.unlocks = unlocks;
    const ending = ENDINGS[lv.id] && ENDINGS[lv.id].victory;
    if (ending) {
      // 第5关专属结局：不是普通"关卡完成"，而是收束式结局播报
      document.getElementById('win-title').innerHTML = '<span style="color:var(--gold)">' + ending.tag + '</span><br>' + ending.title;
      document.getElementById('win-text').innerHTML =
        ending.lines.map(l => '<div>' + l + '</div>').join('') +
        '<div style="margin-top:12px;color:var(--cyan)">' + ending.unlock + '</div>';
    } else {
      document.getElementById('win-title').textContent = '关卡完成 · ' + lv.name;
      document.getElementById('win-text').textContent = lv.goal;
    }
    const ub = document.getElementById('unlock-box');
    if (unlocks.length) {
      ub.style.display = 'block';
      ub.innerHTML = '<h3 style="color:var(--gold);margin-bottom:8px;">🎉 新解锁：</h3>' + unlocks.map(u => {
        if (u.type === 'skill') { const s = SKILLS[u.id]; return '<div class="card"><h3>' + s.icon + ' ' + s.name + '</h3><p class="lore">' + s.desc + '</p></div>'; }
        const t = TANKS[u.id]; return '<div class="card"><h3>🛡 ' + t.name + '</h3><p class="lore">' + t.desc + '</p></div>';
      }).join('');
    } else ub.style.display = 'none';
    const next = lv.id + 1 <= 6;
    document.getElementById('win-next').style.display = next ? '' : 'none';
    this.show('win');
  },

  loseLevel() {
    if (this.state !== 'playing') return;
    this.state = 'lose'; this.running = false;
    // 死亡结算同样清场，防止遮罩后仍有陨星/激光/黏着区继续生效
    this.gravityField = null; this.meteors = []; this.sweeps = []; this.hazards = [];
    this.fullRedWarn = null; this.smallWarns = [];
    this._finalBlowActive = false; this._finalBlowGuard = 0;
    if (this.charge) { this.charge.on = false; this.charge.t = 0; }
    this.AudioMgrPlay('main');
    const lv = this.level;
    const endLose = ENDINGS[lv.id] && ENDINGS[lv.id].defeat;
    if (endLose) {
      // 第5关失败：另一套结局（长夜降临），与胜利结局形成对照
      const loseEl = document.getElementById('lose-text');
      loseEl.innerHTML = '<div style="color:var(--danger,#ff5a7a);letter-spacing:.2em;font-size:11px;margin-bottom:8px">' + endLose.tag + ' · ' + endLose.title + '</div>' +
        endLose.lines.map(l => '<div>' + l + '</div>').join('') +
        '<div style="margin-top:12px;color:var(--amber);font-size:11px">' + (endLose.hint || '') + '</div>';
    } else {
      // 死亡原因优先指向实际击杀者，其次按关卡类型兜底
      let text;
      if (lv.core) text = '基地星核已被摧毁！';
      else if (this.lastKiller) text = '玩家坦克被「' + this.lastKiller + '」摧毁……';
      else text = lv.bossLevel ? '玩家坦克被裂隙泰坦摧毁……' : '玩家坦克已被摧毁！';
      document.getElementById('lose-text').textContent = text;
    }
    this.show('lose');
  },

  showEndless() {
    this.AudioMgrPlay('main');
    document.getElementById('endless-text').innerHTML =
      '存活波数：<b style="color:var(--gold);">' + this.endless.wave + '</b><br>' +
      '最终得分：<b style="color:var(--gold);">' + this.endless.score + '</b><br>' +
      '历史最高：<b>' + Save.data.best.score + '</b> 分 / ' + Save.data.best.waves + ' 波';
    this.show('endless');
  },

  // ---------- 星震脉冲 ----------
  triggerStarQuake() {
    this.starQuaking = true;
    this.quakeTimer = 1.8;
    // 星震播报：主标题 + 小字说明（多条播报竖向并列）
    this.banner('星震脉冲发生了！');
    this.banner('星震会清除 15% 陨石障碍物', 'small');
    // 随机清除15%陨石（钢铁墙保持坚固，不被星震破坏）
    const meteor = [];
    for (let r = 1; r < this.map.rows - 1; r++)
      for (let c = 1; c < this.map.cols - 1; c++) {
        if (this.map.at(c, r) === 1) meteor.push([c, r]);
      }
    const clear = (arr, ratio) => {
      const n = Math.floor(arr.length * ratio);
      for (let i = 0; i < n; i++) {
        const idx = Math.random() * arr.length | 0;
        const [c, r] = arr[idx];
        this.map.set(c, r, 0);
        this.spawnDebris(c, r);
        arr.splice(idx, 1);
      }
    };
    clear(meteor, 0.15);
    this.shake = max(this.shake, 10);
  },

  // ---------- 补给掉落 ----------
  dropPickup(x, y) {
    let t;
    if (this.level.bossLevel || this.level.endless) {
      // BOSS关与无尽关：50% 恢复生命 / 25% 无敌护盾 / 25% 增强火力
      const r = Math.random();
      t = r < 0.5 ? 'life' : (r < 0.75 ? 'shield' : 'power');
    } else {
      const types = ['shield', 'life', 'power'];
      t = types[Math.random() * 3 | 0];
    }
    this.pickups.push({ x, y, type: t, t: 10, r: 16 });
  },

  pickupEffect(pk) {
    const p = this.player;
    if (pk.type === 'shield') { p.buffs.shield = 6; this.banner('获得护盾！', 'small'); }
    else if (pk.type === 'life') { p.hp = Math.min(p.maxHp, p.hp + 1); this.banner('生命 +1！', 'small'); }
    else if (pk.type === 'power') { p.buffs.power = 6; p.buffs.powerStack = Math.min(3, (p.buffs.powerStack || 0) + 1); this.banner('火力增强 +1！', 'small'); }
    this.updateHUD();
  },

  // ---------- 移动与碰撞 ----------
  moveEntity(e, dx, dy, phase = false, noEntity = false) {
    let moved = false;
    // X轴
    if (dx !== 0) {
      e.x += dx;
      if (this.entityHitWall(e, phase) || (!noEntity && this.entityBlocked(e))) { e.x -= dx; }
      else moved = true;
    }
    // Y轴
    if (dy !== 0) {
      e.y += dy;
      if (this.entityHitWall(e, phase) || (!noEntity && this.entityBlocked(e))) { e.y -= dy; }
      else moved = true;
    }
    // 边界
    e.x = clamp(e.x, TILE, this.map.cols * TILE - e.w - TILE * 0.5);
    e.y = clamp(e.y, TILE, this.map.rows * TILE - e.h - TILE * 0.5);
    return moved;
  },

  entityHitWall(e, phase) {
    if (phase) return false;
    const c0 = Math.floor(e.x / TILE), r0 = Math.floor(e.y / TILE);
    const c1 = Math.floor((e.x + e.w) / TILE), r1 = Math.floor((e.y + e.h) / TILE);
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++)
        if (this.map.solid(c, r)) return true;
    return false;
  },

  collide(a, b) {
    return rectOverlap({ x: a.cx - a.w / 2, y: a.cy - a.h / 2, w: a.w, h: a.h }, { x: b.cx - b.w / 2, y: b.cy - b.h / 2, w: b.w, h: b.h });
  },

  // 与Boss重合被挤住时：沿远离Boss方向逐帧平滑推出，直到不再重叠可以移动（补帧丝滑）
  pushPlayerFromBosses(dt) {
    const p = this.player;
    if (!p || !p.alive || p.dash.active) return;
    for (const e of this.enemies) {
      if (!e.alive || !e.def.boss || e.type === 'titan') continue;   // 仅小Boss
      if (!this.collide(p, e)) continue;
      const dx = p.cx - e.cx, dy = p.cy - e.cy;
      const d = Math.hypot(dx, dy);
      // 中心完全重合时选一个稳定方向推出
      const nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0;
      const minDist = (p.w + e.w) / 2;
      const overlap = minDist - d;
      if (overlap <= 0) continue;
      // 每帧推进一部分（非瞬移），速度较快但平滑
      const step = Math.min(overlap + 1, TILE * 0.9) * Math.min(1, dt * 22);
      this.moveEntity(p, nx * step, ny * step, false, true);
    }
  },

  // 实体间碰撞体积：坦克（玩家/敌人）不能互相重叠
  entityBlocked(e) {
    const p = this.player;
    if (p && p !== e && p.alive && this.collide(e, p)) return true;
    for (const o of this.enemies) {
      if (o === e || !o.alive) continue;
      if (this.collide(e, o)) return true;
    }
    for (const a of this.allies) {
      if (a === e || !a.alive) continue;
      if (this.collide(e, a)) return true;
    }
    return false;
  },

  // 敌人卡死超时：脱离卡死，避免关卡无法推进
  // 优先在敌人当前位置附近逐圈寻找合法空地"滑移"脱困，绝不跨图瞬移；无产生点时兜底才使用产生点/随机空地
  relocateEnemy(e) {
    const ox = e.x, oy = e.y;
    const freeAt = (c, r) => {
      if (c < 0 || r < 0 || c >= this.map.cols || r >= this.map.rows) return false;
      if (this.map.solid(c, r)) return false;
      e.x = (c + 0.5) * TILE - e.w / 2; e.y = (r + 0.5) * TILE - e.h / 2;
      return !this.entityHitWall(e, false) && !this.entityBlocked(e);
    };
    // 1) 近处优先：以自身所在格为中心，向外逐圈搜索（半径1~8格），找到即滑移过去，避免闪现
    const cc = Math.floor(e.cx / TILE), cr = Math.floor(e.cy / TILE);
    for (let rad = 1; rad <= 8; rad++) {
      for (let r = cr - rad; r <= cr + rad; r++) {
        for (let c = cc - rad; c <= cc + rad; c++) {
          if (Math.max(Math.abs(c - cc), Math.abs(r - cr)) !== rad) continue;   // 只在当前环上找
          if (freeAt(c, r)) return;
        }
      }
    }
    // 2) 兜底：有关卡产生点则传送到产生点，否则随机空地（均需验证非墙非实体）
    const cand = [];
    if (this.map.spawns.length) {
      for (const s of this.map.spawns) cand.push({ c: s.col, r: s.row });
    } else {
      for (let i = 0; i < 60; i++) {
        const c = 1 + (Math.random() * (this.map.cols - 2) | 0);
        const r = 1 + (Math.random() * (this.map.rows - 2) | 0);
        if (!this.map.solid(c, r)) cand.push({ c, r });
      }
    }
    for (let i = 0; i < cand.length; i++) if (freeAt(cand[i].c, cand[i].r)) return;
    // 3) 全部失败：恢复原位，绝不把实体遗留在非法（墙内/重叠）位置
    e.x = ox; e.y = oy;
  },

  // 出生点拥挤撤离：出生点周围敌军 >2 时，立刻离开出生点（撤离优先于攻击）
  // 仅在关卡存在产生点时生效；撤到"较远位置"后恢复攻击
  enemyFleeCheck(e) {
    if (!e.spawnPt || this.map.spawns.length === 0) return false;
    const R = TILE * 2.5;      // 出生点拥挤判定半径
    const FAR = TILE * 3.2;    // 视为"较远位置"，到达后才可攻击
    const d = dist(e.cx, e.cy, e.spawnPt.x, e.spawnPt.y);
    if (e.flee === 0 && d > FAR) return false;         // 早已远离出生点，正常行动
    // 统计该出生点周围存活敌军密度
    let n = 0;
    for (const o of this.enemies) if (o.alive && dist(o.cx, o.cy, e.spawnPt.x, e.spawnPt.y) < R) n++;
    if (e.flee === 0 && n <= 2) return false;          // 不拥挤 → 正常行动
    if (e.flee && d >= FAR) { e.flee = 0; return false; } // 已撤到较远位置 → 恢复攻击
    // 拥挤或仍在撤离：优先远离出生点
    e.flee = 1;
    const a = Math.atan2(e.cy - e.spawnPt.y, e.cx - e.spawnPt.x);
    const dc = Math.cos(a), ds = Math.sin(a);
    e.desiredDir = Math.abs(dc) > Math.abs(ds) ? (dc > 0 ? 1 : 3) : (ds > 0 ? 2 : 0);
    e.randomDir = 0;
    return true;
  },

  // ---------- 特效 ----------
  spawnDebris(c, r) {
    const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
    for (let i = 0; i < 6; i++) {
      this.particles.push({ x, y, vx: rand(-2.5, 2.5), vy: rand(-3, 1), life: rand(0.4, 0.9), max: 0.9, color: '#9aa4b8', size: rand(2, 5), type: 'debris', grav: 0.08 });
    }
  },
  riftAt(x, y) {
    for (let i = 0; i < 12; i++) {
      const a = rand(0, TAU), r = rand(0, TILE);
      this.particles.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: -Math.cos(a) * 2, vy: -Math.sin(a) * 2, life: rand(0.4, 0.8), max: 0.8, color: '#b388ff', size: rand(1.5, 3), type: 'rift' });
    }
  },
  ringFx(x, y, radius, color) {
    this.particles.push({ x, y, radius, maxR: radius, life: 0.5, max: 0.5, color, type: 'ring' });
  },
  warnCircle(x, y, radius, color) {
    this.particles.push({ x, y, radius: radius, maxR: radius, life: 2, max: 2, color, type: 'warn' });
  },
  muzzleFx(x, y) {
    for (let i = 0; i < 4; i++) this.particles.push({ x, y, vx: rand(-1, 1), vy: rand(-1, 1), life: 0.2, max: 0.2, color: '#9ff', size: 2, type: 'spark' });
  },
  hitFx(x, y, color) {
    for (let i = 0; i < 8; i++) {
      const a = rand(0, TAU), sp = rand(1, 4);
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.2, 0.5), max: 0.5, color, size: rand(1.5, 3), type: 'spark' });
    }
  },
  explodeFx(x, y, radius, color) {
    AudioMgr.sfx('boom');
    this.ringFx(x, y, radius, color);
    for (let i = 0; i < 16; i++) {
      const a = rand(0, TAU), sp = rand(1, 5);
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.7), max: 0.7, color, size: rand(2, 4), type: 'spark' });
    }
  },
  deathExplosion(x, y, cells, color) {
    // 死亡爆炸：炸毁周围一圈陨石与钢铁障碍物（cells为网格半径，体型越大范围越大）
    const rad = cells * TILE;
    this.shake = max(this.shake, 3 + cells * 2.5);   // 爆炸冲击震屏（体型越大震动越强）
    this.explodeFx(x, y, rad + TILE * 0.5, color || '#ffcf6a');
    if (!this.map) return;
    const c0 = Math.floor((x - rad) / TILE), c1 = Math.floor((x + rad) / TILE);
    const r0 = Math.floor((y - rad) / TILE), r1 = Math.floor((y + rad) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.map.destroyTile(c, r, true);
  },

  // Boss死亡：长达数秒的死亡爆炸动画（初始大爆炸 + 阶段化连爆，随 deadTimer 递减持续表现）
  startBossDeathAnim(e, dur = 5) {
    e.bossDeath = { dur };
    // 初始大爆炸：巨大冲击环 + 大量火星 + 碎片 + 强震屏
    this.deathExplosion(e.cx, e.cy, Math.max(1, Math.round(e.size * 1.4)), e.color);
    this.ringFx(e.cx, e.cy, e.w * 1.4, '#ffcf6a');
    this.shake = Math.max(this.shake, 22);
    AudioMgr.sfx('boom');
    // 阶段化连爆：小Boss 5s（1.2/2.2/3.4/4.2）；最终Boss 7s（1.5/3/4.5/6），构成持续的连锁爆炸
    const bursts = dur >= 7 ? [1.5, 3, 4.5, 6] : [1.2, 2.2, 3.4, 4.2];
    for (const t of bursts) {
      setTimeout(() => {
        if (!this.running || !e || !e.bossDeath) return;
        if (e.deadTimer <= 0) return;               // 动画已结束
        const bx = e.cx + (Math.random() - 0.5) * e.w;
        const by = e.cy + (Math.random() - 0.5) * e.h;
        this.explodeFx(bx, by, e.w * (0.5 + Math.random() * 0.5), Math.random() < 0.5 ? e.color : '#ff8c3c');
        this.ringFx(e.cx, e.cy, e.w * (0.6 + t * 0.12), '#ffb347');
        this.shake = Math.max(this.shake, 6 + Math.random() * 6);
        AudioMgr.sfx('boom');
      }, t * 1000);
    }
  },

  // 绘制小Boss 5s死亡爆炸动画（drawEnemy 中替代常规模型绘制）
  drawBossDeath(ctx, e) {
    const t = e.deadTimer;                  // 5→0 剩余秒数
    const p = clamp(1 - t / e.bossDeath.dur, 0, 1);   // 0→1 爆炸进度
    const tm = performance.now() * 0.001;
    const col = e.color;
    ctx.save();
    // 1) 多层冲击环：随进度持续外扩、淡出
    for (let i = 0; i < 3; i++) {
      const k = (p + i / 3) % 1;
      const rr = e.w * (0.5 + k * 2.6);
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.strokeStyle = i % 2 ? '#ffb347' : '#ff6a3c';
      ctx.lineWidth = 3 + (1 - k) * 3;
      ctx.beginPath(); ctx.arc(e.cx, e.cy, rr, 0, TAU); ctx.stroke();
    }
    // 2) 核心火球：先膨胀后收缩熄灭（整体发光）
    const coreR = e.w * (0.45 + 0.35 * Math.sin(p * Math.PI) * (0.6 + 0.4 * Math.sin(tm * 20)));
    const glow = ctx.createRadialGradient(e.cx, e.cy, 2, e.cx, e.cy, coreR * 2.2);
    glow.addColorStop(0, 'rgba(255,235,190,.95)');
    glow.addColorStop(0.4, 'rgba(255,140,60,.7)');
    glow.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(e.cx, e.cy, coreR * 2.2, 0, TAU); ctx.fill();
    // 3) 碎片抛洒：沿径向向外飞散（确定性伪随机，无需额外状态）
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + p * 1.4 + Math.sin(i * 12.9898) * 0.6;
      const r = e.w * 0.3 + p * e.w * (1.2 + (i % 5) * 0.35);
      const fx = e.cx + Math.cos(a) * r;
      const fy = e.cy + Math.sin(a) * r * (0.7 + 0.3 * Math.sin(i));
      const life = clamp(1 - p * (0.6 + (i % 4) * 0.2), 0, 1);
      ctx.globalAlpha = life;
      ctx.fillStyle = i % 3 ? col : '#9aa4b8';
      ctx.save();
      ctx.translate(fx, fy); ctx.rotate(a + tm * 6);
      ctx.fillRect(-3, -2, 6 + (i % 3) * 2, 4);
      ctx.restore();
    }
    // 4) 余烬火花：上浮粒子
    for (let i = 0; i < 14; i++) {
      const px = e.cx + Math.sin(i * 7.13 + tm * 3) * 0.7 * e.w;
      const py = e.cy - p * e.w * (1.5 + (i % 4) * 0.4) - Math.sin(i + tm * 5) * 8;
      ctx.globalAlpha = clamp((1 - p) * 0.9, 0, 1);
      ctx.fillStyle = i % 2 ? '#ffd166' : '#ff7a3c';
      ctx.beginPath(); ctx.arc(px, py, 2 + (i % 3), 0, TAU); ctx.fill();
    }
    // 5) 残骸轮廓：逐渐缩小、变暗消散
    const wr = 1 - p * 0.55;
    ctx.globalAlpha = clamp((1 - p) * 0.85, 0, 1);
    ctx.translate(e.cx, e.cy);
    ctx.scale(wr, wr);
    ctx.rotate(e.aim);
    try { ctx.filter = 'brightness(0.35) saturate(0.3)'; } catch (err) {}
    this.drawEnemyModel(ctx, e);
    try { ctx.filter = 'none'; } catch (err) {}
    ctx.restore();
    // 6) 最后1秒额外爆炸效果：强烈白光闪烁 + 收束冲击环 + 迸射火星，明确提示Boss正在最终爆炸
    if (t <= 1) {
      const f = clamp(1 - t, 0, 1);   // 0→1（最后1秒内随时间推进）
      // 白光爆发脉冲
      const glowR = e.w * (0.6 + f * 1.4) * (0.85 + 0.3 * Math.sin(tm * 40));
      const finGlow = ctx.createRadialGradient(e.cx, e.cy, 2, e.cx, e.cy, glowR);
      finGlow.addColorStop(0, 'rgba(255,255,255,.95)');
      finGlow.addColorStop(0.5, 'rgba(255,210,120,.55)');
      finGlow.addColorStop(1, 'rgba(255,80,30,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = finGlow;
      ctx.beginPath(); ctx.arc(e.cx, e.cy, glowR, 0, TAU); ctx.fill();
      // 收束冲击环
      ctx.globalAlpha = t;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 + (1 - t) * 3;
      ctx.beginPath(); ctx.arc(e.cx, e.cy, e.w * (0.5 + f * 2.2), 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      // 迸射火星粒子（加入粒子系统，随帧累积）
      for (let i = 0; i < 3; i++) {
        if (Math.random() > 0.7) continue;
        const a = Math.random() * TAU, sp = rand(3, 10);
        this.particles.push({ x: e.cx, y: e.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.2, 0.55), max: 0.55, color: Math.random() < 0.5 ? '#fff5c0' : '#ff5a3c', size: rand(1.5, 4.5), type: 'spark' });
      }
      // 小Boss：爆炸尾声在动画旁弹出 "BOOM!" 字幕（泰坦的最终爆裂已足够震撼，不加字幕）
      if (e.type !== 'titan') {
        const pop = clamp((1 - t) * 1.6, 0, 1);   // 0→1 弹出
        const scale = 0.6 + 0.5 * (1 - t);         // 随时间轻微放大
        const yoff = -e.w * (0.7 + f * 0.6);       // 字幕位于爆炸上方
        ctx.save();
        ctx.translate(e.cx, e.cy + yoff);
        ctx.scale(scale, scale);
        ctx.globalAlpha = Math.min(1, pop * 1.4);
        ctx.font = '900 ' + Math.max(24, e.w * 0.55) + 'px Arial Black, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(30,0,0,.9)';
        ctx.strokeText('BOOM!', 0, 0);
        ctx.shadowColor = '#ff5a00';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#ffcf3f';
        ctx.fillText('BOOM!', 0, 0);
        ctx.restore();
      }
    }
  },

  // ---------- 播报 ----------
  banner(text, cls = '') {
    const el = document.getElementById('banner');
    const line = document.createElement('div');
    line.className = 'banner-line ' + cls;
    line.textContent = text;
    el.appendChild(line);
    while (el.children.length > 3) el.removeChild(el.firstChild);
    setTimeout(() => { if (line.parentNode) line.remove(); }, 3000);
  },
  bannerBig(text, cls = '') {
    const el = document.getElementById('banner');
    const line = document.createElement('div');
    line.className = 'banner-line ' + (cls || 'big');
    line.textContent = text;
    el.appendChild(line);
    while (el.children.length > 3) el.removeChild(el.firstChild);
    setTimeout(() => { if (line.parentNode) line.remove(); }, 3400);
  },
  // 屏幕底部紫色播报（最终Boss裂隙场景气氛用）
  bannerBottom(text) {
    let el = document.getElementById('banner-bottom');
    if (!el) {
      el = document.createElement('div');
      el.id = 'banner-bottom';
      document.body.appendChild(el);
    }
    const line = document.createElement('div');
    line.className = 'banner-line fissure';
    line.textContent = text;
    el.appendChild(line);
    while (el.children.length > 2) el.removeChild(el.firstChild);
    setTimeout(() => { if (line.parentNode) line.remove(); }, 3000);
  },
  // 最终Boss超级播报：超大深红文字 + 全屏红色暗角 + 强震屏
  megaBanner(text) {
    const el = document.getElementById('banner');
    const line = document.createElement('div');
    line.className = 'banner-line mega';
    line.textContent = text;
    el.appendChild(line);
    while (el.children.length > 3) el.removeChild(el.firstChild);
    setTimeout(() => { if (line.parentNode) line.remove(); }, 4200);
    this.shake = Math.max(this.shake, 24);
    AudioMgr.sfx('boom');
    // 仅在此处（BOSS播报）触发红色暗角动画，避免页面加载/主菜单时自动闪红
    const vig = document.getElementById('titan-vignette');
    if (vig) { vig.style.animation = 'none'; void vig.offsetWidth; vig.style.animation = 'titanVig 1.6s ease-out both'; }
  },
  // 基础兵种首次出现：暂停游戏并弹出播报，玩家确认后继续
  // 触控层只在"真正在战斗且未暂停"时接管触摸：
  // 菜单/暂停/结算界面绝不能让左右半屏摇杆区吃掉滑动事件（旧版会导致主菜单滑不动）
  updateTouchLive() {
    if (!this.touchMode) return;
    const live = this.state === 'playing' && !this.paused;
    if (live === this._touchLive) return;
    this._touchLive = live;
    const ui = document.getElementById('touch-ui');
    if (!ui) return;
    ui.classList.toggle('live', live);
    if (!live) {
      // 关掉摇杆时清空输入，避免残留方向导致角色自己跑
      this.touch.move = { active: false, id: null, dx: 0, dy: 0 };
      this.touch.shoot = { active: false, id: null, dx: 0, dy: 0 };
      if (this.charge) { this.charge.on = false; this.charge.t = 0; }
    }
  },

  pauseForNewEnemy(type) {
    const d = ENEMY_TYPES[type];
    AudioMgr.sfx('alert');
    this.paused = true;
    this.updateTouchLive();
    document.getElementById('newenemy-title').textContent = '！' + d.name + '出现了！';
    document.getElementById('newenemy-desc').textContent = d.desc;
    document.getElementById('screen-newenemy').classList.remove('hidden');
  },
  announceEnemy(type) {
    const d = ENEMY_TYPES[type];
    if (d.boss) this.banner('⚠ !!! 高危敌人：' + d.name + ' 出现了 !!!', 'small');
  },

  // ---------- 暂停/恢复（P 键 / 暂停按钮），音乐同步暂停恢复 ----------
  togglePause() {
    if (this.state !== 'playing') return;
    // 新敌人播报暂停期间禁止用暂停键切换，避免冲突
    const ne = document.getElementById('screen-newenemy');
    if (ne && !ne.classList.contains('hidden')) return;
    this.paused = !this.paused;
    this.updateTouchLive();
    const el = document.getElementById('pause-overlay');
    if (this.paused) { AudioMgr.pause(); if (el) el.classList.remove('hidden'); }
    else { AudioMgr.resume(); if (el) el.classList.add('hidden'); }
  },
  hidePauseOverlay() {
    const el = document.getElementById('pause-overlay');
    if (el) el.classList.add('hidden');
    if (this.updateTouchLive) { this._touchLive = null; this.updateTouchLive(); }
  },

  // ---------- 主循环 ----------
  loop(t) {
    requestAnimationFrame((tt) => this.loop(tt));
    if (!this.lastT) this.lastT = t;
    let dt = (t - this.lastT) / 1000;
    this.lastT = t;
    dt = Math.min(dt, 0.05);
    if (!this.paused && (this.state === 'playing' || this.state === 'win' || this.state === 'lose')) this.update(dt);
    this.render();
  },

  update(dt) {
    if (!this.map) return;   // 地图尚未加载或已切换界面时跳过
    // 最终Boss死亡动画播放结束后通关
    if (this._victoryTimer) {
      this._victoryTimer -= dt;
      if (this._victoryTimer <= 0) { this._victoryTimer = 0; this.winLevel(); }
    }
    // 技能冷却逐帧递减（脉冲/纳米为充能机制，不在此列）
    if (this.cd) for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] = Math.max(0, this.cd[k] - dt);
    if (this.starQuaking) {
      this.quakeTimer -= dt;
      if (this.quakeTimer <= 0) this.starQuaking = false;
      // 边缘碎石飘落
      if (Math.random() < 0.6) {
        this.particles.push({ x: rand(0, this.map.cols * TILE), y: this.camera.y - 20, vx: rand(-0.5, 0.5), vy: rand(1, 3), life: 2, max: 2, color: '#7d8590', size: rand(2, 4), type: 'fall' });
      }
    }
    if (this.shake > 0) this.shake *= 0.9;
    if (this.hurtT > 0) this.hurtT = Math.max(0, this.hurtT - dt);
    if (this.flashFx > 0) this.flashFx = Math.max(0, this.flashFx - dt * 900);
    this.updateHazards(dt);
    this.updateCamera();
    this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.updateAllies(dt);
    this.updateDash(dt);
    this.updatePulse(dt);
    this.updateNano(dt);
    this.updateShield(dt);
    this.updateReinforce(dt);
    this.updateBullets(dt);
    this.updatePickups(dt);
    this.updatePendingSpawns(dt);
    this.updateParticles(dt);
    this.updateWave(dt);
    this.updateObstacleSpawn(dt);
    this.updateBossExtra(dt);
    // HUD 改为 ~12Hz 刷新（原来是每帧重建 innerHTML，是手机端最大的 CPU 热点之一）
    this.hudT = (this.hudT || 0) + dt;
    if (this.hudT >= 0.08) { this.hudT = 0; this.updateHUD(); }
    // 触控层开关自愈：每帧按 state/paused 校正一次（内部有变化才动 DOM）
    this.updateTouchLive();
  },

  updateWave(dt) {
    if (this.level.endless) {
      this.endless.elapsed += dt;
      this.spawnTick(dt);
      // 每帧兜底检测：场上敌人（含死亡动画中的）全部移除且无待刷时进入下一波（不依赖 waveDone，避免进度卡死）；友军1s预警不计入
      if (this.spawnQueue.length === 0 && this.pendingSpawns.filter(p => !p.ally).length === 0 && this.enemies.length === 0) {
        this.nextEndlessWave();
      }
      return;
    }
    if (this.timerMax > 0 && this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 0;
        // 计时关：存活即胜
        if (this.level.core) { if (this.core && this.core.alive) this.winLevel(); }
        else { if (this.player.alive) this.winLevel(); }
      }
    }
    // 每帧推进检测：等所有敌人（含死亡爆炸动画）移除后再推进/通关，Boss死亡动画结束后才判定
    this.checkWaveProgress();
    // 高频星震（第4关整关 / 第5关特定波次标记 quakeFreq）
    const qfWave = this.level.waves[this.wave] && this.level.waves[this.wave].quakeFreq;
    if ((this.level.quakeFreq || qfWave) && !this.starQuaking) {
      this.quakeNext -= dt;
      if (this.quakeNext <= 0) { this.quakeNext = rand(6, 11); this.triggerStarQuake(); }
    }
    this.spawnTick(dt);
  },

  // 第6关无尽独有机制：每隔一段时间场上自动生成一批障碍物
  updateObstacleSpawn(dt) {
    if (!this.level || !this.level.endless || !this.map || this.state !== 'playing') return;
    this.obsTimer -= dt;
    if (this.obsTimer > 0) return;
    // 首次触发时播报提示
    if (!this._obsNotified) {
      this._obsNotified = true;
      this.banner('裂隙翻涌，新的障碍物不断从虚空中涌出……', 'small');
    }
    // 每批生成 3-5 块：75% 陨石 / 25% 钢铁墙，避开实体与玩家附近
    const n = 3 + (Math.random() * 3 | 0);
    let placed = 0, guard = 0;
    while (placed < n && guard++ < 80) {
      const c = 1 + (Math.random() * (this.map.cols - 2) | 0);
      const r = 1 + (Math.random() * (this.map.rows - 2) | 0);
      if (this.map.at(c, r) !== 0) continue;
      if (this.map.spawns && this.map.spawns.some(s => s.col === c && s.row === r)) continue;
      if (this.map.coreSpawn && this.map.coreSpawn.col === c && this.map.coreSpawn.row === r) continue;
      const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
      // 避开发实体与玩家/星核周围2格，避免障碍物"砸"在目标脸上
      if (this.player && this.player.alive && Math.hypot(x - this.player.cx, y - this.player.cy) < TILE * 2) continue;
      if (this.core && this.core.alive && Math.hypot(x - this.core.cx, y - this.core.cy) < TILE * 2) continue;
      let blocked = false;
      for (const e of this.enemies) if (e.alive && Math.abs(e.cx - x) < e.w + TILE * 0.5 && Math.abs(e.cy - y) < e.h + TILE * 0.5) { blocked = true; break; }
      if (blocked) continue;
      this.map.set(c, r, Math.random() < 0.75 ? 1 : 2);
      // 生成特效（碎石飘落）
      this.particles.push({ x, y: y - TILE * 0.3, vx: rand(-1, 1), vy: rand(0.5, 1.5), life: 0.5, max: 0.5, color: '#9aa4b8', size: rand(2, 4), type: 'spark' });
      placed++;
    }
    this.obsTimer = rand(6, 10);   // 下一批
  },

  updateBossExtra(dt) {
    // —— 泰坦新技能场：引力场 / 星陨雨 / 轨道扫射 ——
    if (this.gravityField) {
      const g = this.gravityField;
      g.t -= dt;
      const p = this.player;
      if (p && p.alive) {
        const d = Math.hypot(p.cx - g.x, p.cy - g.y) || 1;
        if (d < g.r) {
          const pull = TILE * 1.9 * (1 - d / g.r) * dt;
          this.moveEntity(p, (g.x - p.cx) / d * pull, (g.y - p.cy) / d * pull, false, true);
          p.slow = Math.max(p.slow || 0, 0.35);
          g.hitT -= dt;
          if (g.hitT <= 0 && d < TILE * 2.4) { g.hitT = 1.1; this.damagePlayer(1, this.boss); }
        }
      }
      if (g.t <= 0) this.gravityField = null;
    }
    if (this.meteors && this.meteors.length) {
      for (let i = this.meteors.length - 1; i >= 0; i--) {
        const m = this.meteors[i];
        m.t -= dt;
        if (m.t <= 0) {
          const p = this.player;
          if (p && p.alive && !p.dash.active && dist(m.x, m.y, p.cx, p.cy) < TILE * 1.6) this.damagePlayer(2, this.boss);
          this.explodeFx(m.x, m.y, TILE * 1.6, '#ff9640');
          this.shake = Math.max(this.shake, 6);
          this.meteors.splice(i, 1);
        }
      }
    }
    if (this.sweeps && this.sweeps.length) {
      for (let i = this.sweeps.length - 1; i >= 0; i--) {
        const s = this.sweeps[i];
        s.t -= dt; s.a += s.rot * dt;
        if (s.hitT > 0) s.hitT -= dt;
        const p = this.player;
        if (p && p.alive && !p.dash.active && s.hitT <= 0 && this.pointOnRay(p.cx, p.cy, s.x, s.y, s.a, TILE * 0.7)) {
          this.damagePlayer(2, this.boss); s.hitT = 0.8;
        }
        if (s.t <= 0) this.sweeps.splice(i, 1);
      }
    }
    // 过渡阶段：全图持续暗紫裂隙雾霭微粒
    if (this.transitionActive) {
      if (Math.random() < dt * 22) {
        this.particles.push({ x: rand(0, this.W), y: this.H + 10, vx: rand(-2, 2), vy: -rand(4, 12), life: rand(1.5, 3), max: 3, color: Math.random() < 0.5 ? '#7a3ce8' : '#4a1a8a', size: rand(2, 5), type: 'mist' });
      }
    }
    // Boss冲撞驱动：不会被友军碰撞阻拦，会把友军和玩家撞飞一大段距离
    for (const e of this.enemies) {
      if (e.type === 'titan' && e.charge) {
        this.moveEntity(e, e.charge.vx * dt, e.charge.vy * dt, false, true);
        // 裂隙狂冲：残影/拖影粒子
        if (e.charge.fury && Math.random() < dt * 40) {
          this.particles.push({ x: e.cx + rand(-e.w * 0.4, e.w * 0.4), y: e.cy + rand(-e.h * 0.4, e.h * 0.4), vx: rand(-12, 12), vy: rand(-12, 12), life: rand(0.4, 0.8), max: 0.8, color: '#ff5a7a', size: rand(4, 8), type: 'trail' });
        }
        let end = false;
        if (this.player && this.player.alive && this.collide(e, this.player)) {
          this.damagePlayer(3, e);
          // 泰坦冲撞击飞幅度最大（5.5 格），平滑推退 + 红屏 + 橙红冲击特效
          this.shovePlayer(this.player, e.charge.vx, e.charge.vy, TILE * 5.5, 0.4, '裂隙泰坦');
          this.shoveFx(this.player.cx, this.player.cy, e.charge.vx, e.charge.vy, 'enemy');
          this.explodeFx(this.player.cx, this.player.cy, TILE * 1.2, '#ff7a3c');
          end = true;
        }
        // 友军被撞飞并受伤
        for (const a of this.allies) {
          if (!a.alive) continue;
          if (this.collide(e, a)) {
            a.hit(3);
            this.knockbackEntity(a, e.charge.vx, e.charge.vy, TILE * 4);
            end = true;
          }
        }
        e.charge.t -= dt;
        if (end || e.charge.t <= 0) {
          e.charge = null;
          // 裂隙狂冲：连续5次锁定冲撞，第3次结束后瞬移再冲2次
          if (e.fury) {
            e.fury.seg++;
            if (e.fury.seg > e.fury.total) e.fury = null;
            else {
              if (e.fury.seg === 4) this.titanBlink(e);   // 冲完第3次后瞬移，再锁定玩家冲撞2次
              this._furyChargeStart(e);
            }
          }
        }
      }
    }
    // 泰坦闪现补帧动画（0.2s 残影）与八向激光判定
    for (const e of this.enemies) {
      if (e.type !== 'titan') continue;
      if (e.blinkAnim) {
        e.blinkAnim.t += dt;
        if (e.blinkAnim.t >= e.blinkAnim.dur) e.blinkAnim = null;
      }
      if (e.laser && e.laser.active) {
        const L = e.laser;
        L.baseRot += dt * 0.5;
        const now = performance.now() / 1000;
        if (now - L.lastHit > 0.8) {
          const p = this.player;
          if (p && p.alive) {
            let hit = false;
            for (let i = 0; i < 8 && !hit; i++) {
              const a = L.base + i / 8 * TAU + L.baseRot;
              hit = this.pointOnRay(p.cx, p.cy, e.cx, e.cy, a, TILE * 0.5);
            }
            if (hit && !p.dash.active) { this.damagePlayer(3, e); L.lastHit = now; }
          }
        }
      }
    }
    // 终末裂隙爆破第一波：以Boss为中心的全屏红色超大预警圈
    if (this.fullRedWarn) {
      this.fullRedWarn.t -= dt;
      if (this.fullRedWarn.t <= 0) {
        const wx = this.fullRedWarn.x, wy = this.fullRedWarn.y;
        const R = this.fullRedWarn.r;
        // 红色区域大爆炸：给玩家充足规避时间后爆发（伤害仅限预警范围内，范围已调小）
        if (this.player && !this.player.dash.active && dist(wx, wy, this.player.cx, this.player.cy) < R) this.damagePlayer(3, this.boss);
        // 第一波爆炸特效增强：多道冲击环 + 高亮闪光 + 迸射粒子 + 强震屏
        this.explodeFx(wx, wy, R, '#ff4d6d');
        for (let i = 0; i < 3; i++) {
          const rr = R * (0.5 + i * 0.35);
          this.ringFx(wx, wy, rr, i % 2 ? '#ffb347' : '#ff2b4a');
        }
        for (let i = 0; i < 40; i++) {
          const a = rand(0, TAU), sp = rand(4, 12);
          this.particles.push({ x: wx, y: wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.4, 0.9), max: 0.9, color: i % 2 ? '#ff4d6d' : '#ffd166', size: rand(2, 5), type: 'spark' });
        }
        this.flashFx = R * 0.9;
        this.shake = Math.max(this.shake, 30);
        this.fullRedWarn = null;
      }
    }
    // 终末裂隙爆破第二波：全图10个红色小预警圈
    if (this.smallWarns && this.smallWarns.length) {
      let remaining = 0;
      for (const w of this.smallWarns) {
        w.t -= dt;
        if (w.t <= 0) {
          if (this.player && dist(w.x, w.y, this.player.cx, this.player.cy) < TILE * 1.6 && !this.player.dash.active) this.damagePlayer(3, this.boss);
          this.explodeFx(w.x, w.y, TILE * 1.6, '#ff4d6d');
        } else remaining++;
      }
      this.smallWarns = this.smallWarns.filter(w => w.t > 0);
      // 两波全部结束：Boss恢复移动与技能
      if (remaining === 0 && this._finalBlowActive) this._finalBlowActive = false;
    }
    // 兜底：终末裂隙爆破若因关卡切换/长时间无 end 状态而卡在 active，
    // 会导致泰坦永久停止移动与施法（旧版真 bug）。这里加超时保险。
    if (this._finalBlowActive) {
      this._finalBlowGuard = (this._finalBlowGuard || 0) + dt;
      if (this._finalBlowGuard > 20) {
        this._finalBlowActive = false;
        this._finalBlowGuard = 0;
        this.fullRedWarn = null;
        this.smallWarns = [];
      }
    } else this._finalBlowGuard = 0;
  },

  // 点到射线最近距离判定（射线自 (x,y) 沿角度 a 延伸；投影为负=在身后，不命中）
  pointOnRay(px, py, x, y, a, maxDist) {
    const dx = Math.cos(a), dy = Math.sin(a);
    const rx = px - x, ry = py - y;
    if (rx * dx + ry * dy < 0) return false;
    return Math.abs(rx * dy - ry * dx) <= maxDist;
  },

  updateCamera() {
    const p = this.player;
    let tx = this.W / 2, ty = this.H / 2;
    if (p) { tx = p.cx; ty = p.cy; }
    const mw = this.map.cols * TILE, mh = this.map.rows * TILE;
    this.camera.x = clamp(tx - this.W / 2, Math.min(0, mw - this.W), Math.max(0, mw - this.W));
    this.camera.y = clamp(ty - this.H / 2, Math.min(0, mh - this.H), Math.max(0, mh - this.H));
    // 边界窄于视口时居中
    if (mw <= this.W) this.camera.x = (mw - this.W) / 2;
    if (mh <= this.H) this.camera.y = (mh - this.H) / 2;
  },

  // ---------- 玩家更新 ----------
  updatePlayer(dt) {
    const p = this.player;
    if (!p) return;
    if (!p.alive) {
      if (p.respawnAt && performance.now() >= p.respawnAt) {
        // 复活
        const s = this.map.playerSpawn;
        p.cx = (s.col + 0.5) * TILE; p.cy = (s.row + 0.5) * TILE;
        p.hp = p.maxHp; p.alive = true; p.invuln = 2; p.respawnAt = 0;
        this.banner('星卫坦克重新部署！', 'small');
      }
      return;
    }
    // 无敌计时
    if (p.invuln > 0) p.invuln -= dt;
    if (p.buffs.shield > 0) p.buffs.shield -= dt;
    if (p.buffs.power > 0) { p.buffs.power -= dt; if (p.buffs.power <= 0) p.buffs.powerStack = 0; }
    if (p.slow > 0) p.slow -= dt;
    // 鼠标蓄力：蓄力期间停止普通射击、移速降低（原地压炮），松开时由 mouseup 统一发射
    if (this.charge && this.charge.on) {
      this.charge.t = Math.min(this.charge.max, this.charge.t + dt);
      if (this.touchMode) {
        const btn = this.$chargeBtn || (this.$chargeBtn = document.getElementById('t-charge'));
        if (btn) {
          const pct = Math.round(Math.min(1, this.charge.t / this.charge.max) * 100);
          if (pct !== this._chargePct) { this._chargePct = pct; btn.style.setProperty('--p', pct); btn.classList.toggle('full', pct >= 100); }
        }
      }
      if (this.charge.t >= this.charge.max && !this._chargeFullShown) {
        this._chargeFullShown = true;
        this.banner('蓄力已满 · 松开左键发射贯穿炮！', 'small');
      }
    } else this._chargeFullShown = false;
    const charging = !!(this.charge && this.charge.on);

    // 冲刺
    if (p.dash.active) {
      p.dash.t -= dt;
      const m = this.moveEntity(p, p.dash.dx * TILE * 17 * dt, p.dash.dy * TILE * 17 * dt, false, true);
      // 冲刺特效：拖尾残影 + 火花粒子
      p.dash.trail.push({ x: p.cx, y: p.cy, a: p.angle });
      if (p.dash.trail.length > 7) p.dash.trail.shift();
      if (Math.random() < 0.9) {
        this.particles.push({ x: p.cx - p.dash.dx * TILE * 0.4 + rand(-4, 4), y: p.cy - p.dash.dy * TILE * 0.4 + rand(-4, 4), vx: -p.dash.dx * rand(1, 3), vy: -p.dash.dy * rand(1, 3), life: rand(0.2, 0.4), max: 0.4, color: '#7ff0ff', size: rand(1.5, 3), type: 'spark' });
      }
      // 撞击敌人：冲刺肘击命中 → 伤害 + 连续推退（不是瞬移）+ 特效
      for (const e of this.enemies) {
        if (e.alive && this.collide(p, e)) {
          e.hit(3);
          if (e.type === 'titan') {
            // 大Boss 太重：撞不动，只出金属撞击火花与反冲
            this.shoveFx(e.cx, e.cy, p.dash.dx, p.dash.dy, 'clank');
            this.banner('重型装甲纹丝不动！', 'small');
            this.shake = Math.max(this.shake, 7);
          } else {
            this.shoveEnemy(e, p.dash.dx, p.dash.dy, TILE * 3.6);   // 平滑推退约 3.6 格
            this.shoveFx(e.cx, e.cy, p.dash.dx, p.dash.dy, 'player');
          }
          p.dash.active = false;
          p.dash.trail = [];
          break;
        }
      }
      if (p.dash.t <= 0) { p.dash.active = false; p.dash.trail = []; }
    }
    // 被撞飞：平滑推退（击退速度逐帧位移），撞墙即停
    if (p.knock && p.knock.t > 0) {
      p.knock.t -= dt;
      const sp = TILE * p.knock.speed * dt;
      const moved = this.moveEntity(p, p.knock.vx * sp, p.knock.vy * sp, false, true);
      if (!moved) p.knock.t = 0;
      if (Math.random() < 0.6) {
        this.particles.push({ x: p.cx, y: p.cy, vx: -p.knock.vx * rand(1, 3), vy: -p.knock.vy * rand(1, 3), life: 0.3, max: 0.3, color: '#ffd0c8', size: rand(1.5, 3), type: 'spark' });
      }
    }
    // 移动输入（键盘 / 触控左摇杆）：提到外部，供车体朝向使用
    let mx = (this.keys['d'] || this.keys['arrowright'] ? 1 : 0) - (this.keys['a'] || this.keys['arrowleft'] ? 1 : 0);
    let my = (this.keys['s'] || this.keys['arrowdown'] ? 1 : 0) - (this.keys['w'] || this.keys['arrowup'] ? 1 : 0);
    if (this.touch.move.active) { mx = this.touch.move.dx; my = this.touch.move.dy; }
    const inLen = Math.hypot(mx, my);
    if (inLen > 0.05) { p.lastMoveDx = mx / inLen; p.lastMoveDy = my / inLen; }   // 记录最后的移动方向（冲刺回退用）
    if (!p.dash.active) {
      const len = Math.hypot(mx, my);
      if (len > 0.05) {
        const nx = mx / len, ny = my / len;
        const sp = p.speed * TILE * (p.slow > 0 ? 0.8 : 1) * (charging ? 0.55 : 1) * dt;   // 减速仅降低20%，温和减益，不再强控玩家；蓄力时压低移速
        this.moveEntity(p, nx * sp, ny * sp);
      }
    }
    // 与Boss重合被挤住时，逐帧丝滑推出（补帧），直到可以移动
    this.pushPlayerFromBosses(dt);

    // 瞄准角度：右摇杆（触控）或鼠标（桌面），按设备彻底分隔
    let firing = false;
    if (this.touchMode) {
      // 触控：仅右摇杆控制瞄准，绝不受触屏合成鼠标事件影响
      if (this.touch.shoot.active) {
        const d = Math.hypot(this.touch.shoot.dx, this.touch.shoot.dy);
        if (d > 0.2) p.aim = Math.atan2(this.touch.shoot.dy, this.touch.shoot.dx);
        firing = d > 0.2;
      }
    } else {
      // 桌面端：朝鼠标，鼠标移动即持续攻击
      if (this.pointer && this.pointer.active) {
        const wx = this.camera.x + this.pointer.x, wy = this.camera.y + this.pointer.y;
        const na = Math.atan2(wy - p.cy, wx - p.cx);
        if (Math.abs(angleDiff(p.aim, na)) > 0.003 || this.input.mouseMoving) p.aim = na;
      }
      // 鼠标移动判定（150ms内移动则视为持续攻击）；蓄力期间不开普通火
      firing = !charging && this.pointer.active && (performance.now() - this.input.mouseMovedAt < 180);
    }
    // 炮塔：独立于车体，丝滑转向瞄准（射击方向）
    p.turret += angleDiff(p.turret, p.aim) * Math.min(1, dt * 14);
    // 车体：朝向移动方向（冲刺时朝冲刺方向），静止时保持原朝向
    if (p.dash.active) p.angle += angleDiff(p.angle, Math.atan2(p.dash.dy, p.dash.dx)) * Math.min(1, dt * 12);
    else if (Math.hypot(mx, my) > 0.2) p.angle += angleDiff(p.angle, Math.atan2(my, mx)) * Math.min(1, dt * 12);

    // 开火
    this.fireCd -= dt;
    if (firing && this.fireCd <= 0) {
      this.fireCd = 0.22;
      this.playerShoot(p.aim);
    }
  },

  updateEnemies(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        e.deadTimer -= dt;
        if (e.deadTimer <= 0) this.enemies.splice(i, 1);
        continue;
      }
      updateEnemyAI(e, dt);
    }
  },

  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (!b.alive) { this.bullets.splice(i, 1); continue; }
      // 子弹不因寿命消失，直到命中实体或离开地图边界
      // 追踪弹：导向最近敌人
      if (b.homing && b.isPlayer) {
        let nearest = null, nd = Infinity;
        for (const e of this.enemies) if (e.alive) { const d = dist(b.x, b.y, e.cx, e.cy); if (d < nd) { nd = d; nearest = e; } }
        if (nearest) {
          const ta = Math.atan2(nearest.cy - b.y, nearest.cx - b.x);
          const steer = angleDiff(b.angle, ta);
          b.angle += clamp(steer, -0.09, 0.09);
          b.vx = Math.cos(b.angle) * b.speed; b.vy = Math.sin(b.angle) * b.speed;
        }
      }
      // 迫击弹：持续朝落点修正航向（真正的抛物线式追踪），到达落点即引爆
      if (b.mortar) {
        if (b.tx != null) {
          const dd = Math.hypot(b.tx - b.x, b.ty - b.y);
          const ta = Math.atan2(b.ty - b.y, b.tx - b.x);
          b.angle += clamp(angleDiff(b.angle, ta), -0.14, 0.14);
          b.vx = Math.cos(b.angle) * b.speed; b.vy = Math.sin(b.angle) * b.speed;
          b.x += b.vx * dt * TILE; b.y += b.vy * dt * TILE;
          if (dd < TILE * 0.35) { this.mortarExplode(b); continue; }
          continue;   // 空中飞行：不参与墙体/实体碰撞
        }
      }
      // 回旋刃：0.55s 后掉头飞回，去程/回程都能命中
      if (b.boomerang && !b._returned) {
        b.boomT += dt;
        if (b.boomT >= 0.55) {
          b._returned = true;
          b.vx = -b.vx; b.vy = -b.vy;
          b.angle = Math.atan2(b.vy, b.vx);
          b.speed *= 1.15;
        }
      }
      // 移动
      b.x += b.vx * dt * TILE; b.y += b.vy * dt * TILE;
      b.dist += Math.hypot(b.vx * dt * TILE, b.vy * dt * TILE);
      b.trail.push({ x: b.x, y: b.y, life: 6 });
      if (b.trail.length > 10) b.trail.shift();
      for (const t of b.trail) t.life--;

      // 蓄力炮：飞出发射点后撞墙/撞地图边界 → 按蓄力程度爆炸（贯穿敌人但会被掩体拦下）
      if (b.chargeShot && b.dist > TILE * 0.6) {
        const c = Math.floor(b.x / TILE), r = Math.floor(b.y / TILE);
        const out = b.x < TILE * 0.25 || b.y < TILE * 0.25 || b.x > this.map.cols * TILE - TILE * 0.25 || b.y > this.map.rows * TILE - TILE * 0.25;
        if (out || this.map.solid(c, r)) { this.chargeExplode(b); continue; }
      }
      // 墙壁碰撞
      if (!b.pierce && !b.gblow) {
        const c = Math.floor(b.x / TILE), r = Math.floor(b.y / TILE);
        if (this.map.solid(c, r)) {
          if (b.blast || (b.isPlayer && !b.ally)) this.map.destroyTile(c, r, b.blast);
          // 子弹擦肩嘲讽检测
          if (b.isPlayer && !b.ally) this.checkTaunt(b);
          this.onBulletHit(b, c, r, true);
          if (b.bomb) this.bombExplode(b);
          else if (!b.pierce) b.alive = false;   // 非穿透弹命中墙体即销毁，不再穿墙
          continue;
        }
      }
      // 巨型爆破弹到达地图边界/击墙 -> 十字爆破
      if (b.gblow) {
        const c = Math.floor(b.x / TILE), r = Math.floor(b.y / TILE);
        if (b.x < TILE || b.y < TILE || b.x > this.map.cols * TILE - TILE || b.y > this.map.rows * TILE - TILE || this.map.solid(c, r)) {
          this.giantBlowExplode(b, c, r);
          continue;
        }
      }

      // 命中实体
      if (b.isPlayer) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          // 最小飞行距离：未飞出 arm 格前不造成伤害，防止贴脸弹幕瞬间灌满秒杀
          if (b.arm > 0 && b.dist < b.arm * TILE) break;
          if (Math.abs(e.cx - b.x) < e.w / 2 + b.r && Math.abs(e.cy - b.y) < e.h / 2 + b.r) {
            // 穿透弹修复：同一颗穿透弹对同一敌人只命中一次，避免穿过时逐帧重复伤害（帧伤→远程秒杀小Boss的巨额伤害）
            if (b.pierce && b._hit && b._hit.has(e)) continue;
            // 连发技能子弹贴脸命中同一敌人时限制命中频率（~150ms），保证贴脸不会一帧灌满秒杀；远处敌人不受影响
            if (b.arm > 0 && dist(b.sx, b.sy, e.cx, e.cy) < TILE * 1.5) {
              const now = performance.now();
              if (e._volleyHitAt && now - e._volleyHitAt < 150) continue;
              e._volleyHitAt = now;
            }
            e.hit(b.dmg);
            this.hitFx(b.x, b.y, '#7ff');
            if (b.pierce) (b._hit = b._hit || new Set()).add(e);
            if (b.blast) { this.explodeFx(b.x, b.y, TILE * 1.5, '#ffcf6a'); this.blastArea(b.x, b.y); }
            if (!b.pierce && !b.blast) b.alive = false;
            if (b.blast) b.alive = false;
            break;
          }
        }
        if (!b.alive) continue;
        // 嘲讽检测：未命中就检测附近的敌人
      } else {
        // 敌方子弹命中玩家
        const p = this.player;
        if (p && p.alive && Math.abs(p.cx - b.x) < p.w / 2 + b.r && Math.abs(p.cy - b.y) < p.h / 2 + b.r) {
          this.damagePlayer(b.dmg, b);
          if (b.bomb) this.bombExplode(b, { skipPlayer: true });
          else b.alive = false;
          continue;
        }
        // 命中星核
        if (this.core && this.core.alive && Math.abs(this.core.cx - b.x) < this.core.w / 2 + b.r && Math.abs(this.core.cy - b.y) < this.core.h / 2 + b.r) {
          this.damageCore(b.dmg);
          if (b.bomb) this.bombExplode(b);
          else b.alive = false;
          continue;
        }
        // 命中友军援军坦克
        let hitAlly = false;
        for (const a of this.allies) {
          if (!a.alive) continue;
          if (Math.abs(a.cx - b.x) < a.w / 2 + b.r && Math.abs(a.cy - b.y) < a.h / 2 + b.r) {
            a.hit(b.dmg);
            this.hitFx(b.x, b.y, '#ffb37f');
            if (b.bomb) this.bombExplode(b);
            else b.alive = false;
            hitAlly = true;
            break;
          }
        }
        if (hitAlly) continue;
        // 敌方爆炸弹（boss 巨型/敌机爆炸）也可破坏钢铁墙
        if (b.blast) {
          const c = Math.floor(b.x / TILE), r = Math.floor(b.y / TILE);
          if (this.map.at(c, r) === 2) { this.map.destroyTile(c, r, true); }
          if (this.map.at(c, r) === 1) { this.map.destroyTile(c, r, true); }
        }
      }
      // 超出地图边界才清除（子弹全程飞行直至命中，不因离屏/距离消失）
      if (b.x < -200 || b.x > this.map.cols * TILE + 200 || b.y < -200 || b.y > this.map.rows * TILE + 200) {
        if (b.isPlayer && !b.ally) this.checkTaunt(b);
        b.alive = false;
      }
    }
  },

  onBulletHit(b, c, r) {
    this.hitFx(b.x, b.y, b.isPlayer ? '#7ff' : '#ff7b8f');
    // 增强：玩家子弹撞击障碍物 —— 反向火星飞溅 + 岩石碎片(重力下坠) + 冲击环
    if (b.isPlayer && !b.ally && !b.blast) {
      const hitA = Math.atan2(b.vy, b.vx);            // 子弹入射方向
      for (let i = 0; i < 16; i++) {                  // 反向飞溅火星（偏向后弹）
        const a = hitA + Math.PI + rand(-1.1, 1.1);
        const sp = rand(2, 7);
        this.particles.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.25, 0.55), max: 0.55, color: i % 3 ? '#7ff0ff' : '#ffffff', size: rand(1.5, 3.2), type: 'spark' });
      }
      for (let i = 0; i < 7; i++) {                   // 岩石碎片（带重力，落地消散）
        const a = hitA + Math.PI + rand(-1.4, 1.4);
        const sp = rand(1.5, 4.5);
        this.particles.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.5, life: rand(0.5, 0.9), max: 0.9, color: ['#9aa4b8', '#7d8590', '#b9c0ca'][i % 3], size: rand(2, 4.5), type: 'debris', grav: 0.12 });
      }
      this.particles.push({ x: b.x, y: b.y, maxR: TILE * 0.7, life: 0.3, max: 0.3, color: '#7ff0ff', type: 'ring' });  // 冲击环
    }
    if (b.blast) { this.explodeFx(b.x, b.y, TILE * 1.5, '#ffcf6a'); this.blastArea(b.x, b.y); }
  },

  blastArea(x, y) {
    // 爆炸破坏周围墙体+伤害周围敌人
    const c0 = Math.floor((x - TILE) / TILE), c1 = Math.floor((x + TILE) / TILE);
    const r0 = Math.floor((y - TILE) / TILE), r1 = Math.floor((y + TILE) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.map.destroyTile(c, r, true);
    for (const e of this.enemies) if (e.alive && dist(x, y, e.cx, e.cy) < TILE * 1.6) e.hit(3);
  },

  // 焚毁轰炸坦燃烧弹：命中实体/障碍后爆炸，范围伤害 + 破坏周围障碍
  bombExplode(b, opts = {}) {
    this.explodeFx(b.x, b.y, TILE * 1.5, '#ffb347');
    this.shake = max(this.shake, 5);
    const c0 = Math.floor((b.x - TILE) / TILE), c1 = Math.floor((b.x + TILE) / TILE);
    const r0 = Math.floor((b.y - TILE) / TILE), r1 = Math.floor((b.y + TILE) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.map.destroyTile(c, r, true);
    if (!opts.skipPlayer) {
      const p = this.player;
      if (p && p.alive && dist(b.x, b.y, p.cx, p.cy) < TILE * 1.5 && !p.dash.active) this.damagePlayer(b.dmg, b);
    }
    b.alive = false;
  },

  giantBlowExplode(b, c, r) {
    // 超大十字爆破区域，摧毁所有墙体
    this.explodeFx(b.x, b.y, TILE * 3, '#ff6a9e');
    for (let i = -4; i <= 4; i++) {
      this.map.destroyTile(c + i, r, true);
      this.map.destroyTile(c, r + i, true);
    }
    if (this.player && dist(b.x, b.y, this.player.cx, this.player.cy) < TILE * 2.5 && !this.player.dash.active) this.damagePlayer(3, b);
    b.alive = false;
  },

  // ---------- 新兵种弹体 ----------
  // 星陨迫击坦：抛射迫击弹，落点爆炸（2点范围伤害）
  enemyMortar(e, target, dmg) {
    const b = new Bullet('enemy', e.cx, e.cy, Math.atan2(target.cy - e.cy, target.cx - e.cx), dmg,
      { mortar: true, tx: target.cx, ty: target.cy, speed: 4.4, color: '#d9b25e', r: 6 });
    b.shooter = e;
    this.bullets.push(b);
    this.ringFx(e.cx, e.cy, TILE * 0.6, '#d9b25e');
  },
  // 裂网织网者：抛射丝网弹，落点铺开黏着区
  enemyNet(e, target) {
    const b = new Bullet('enemy', e.cx, e.cy, Math.atan2(target.cy - e.cy, target.cx - e.cx), 0,
      { mortar: true, net: true, tx: target.cx, ty: target.cy, speed: 3.8, color: '#b06bff', r: 8 });
    b.shooter = e;
    this.bullets.push(b);
    this.ringFx(e.cx, e.cy, TILE * 0.6, '#b06bff');
  },
  // 迫击弹落地：爆炸或铺网
  mortarExplode(b) {
    b.alive = false;
    if (b.net) {
      this.hazards.push({ x: b.x, y: b.y, r: TILE * 1.7, t: 4, hitT: 0 });
      this.ringFx(b.x, b.y, TILE * 1.7, '#b06bff');
      for (let i = 0; i < 10; i++) {
        const a = rand(0, TAU);
        this.particles.push({ x: b.x, y: b.y, vx: Math.cos(a) * rand(1, 2.4), vy: Math.sin(a) * rand(1, 2.4), life: rand(0.3, 0.6), max: 0.6, color: '#d9a6ff', size: rand(1.5, 3), type: 'spark' });
      }
      return;
    }
    const R = TILE * 1.6;
    this.explodeFx(b.x, b.y, R, '#ffcf6a');
    this.shake = Math.max(this.shake, 5);
    const p = this.player;
    if (p && p.alive && !p.dash.active && dist(b.x, b.y, p.cx, p.cy) < R) this.damagePlayer(b.dmg || 2, b.shooter || b);
    if (this.core && this.core.alive && dist(b.x, b.y, this.core.cx, this.core.cy) < R + this.core.w * 0.5) this.damageCore(1);
    for (const a of this.allies) if (a.alive && dist(b.x, b.y, a.cx, a.cy) < R) a.hit(1);
    const c = Math.floor(b.x / TILE), r = Math.floor(b.y / TILE);
    for (let rr = -1; rr <= 1; rr++) for (let cc = -1; cc <= 1; cc++) {
      if (this.map.at(c + cc, r + rr) === 1) this.map.destroyTile(c + cc, r + rr, true);
    }
  },

  // 黏着区：踩到减速并持续受伤
  updateHazards(dt) {
    if (!this.hazards || !this.hazards.length) return;
    const p = this.player;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.t -= dt;
      if (h.t <= 0) { this.hazards.splice(i, 1); continue; }
      if (h.hitT > 0) h.hitT -= dt;
      if (p && p.alive && dist(h.x, h.y, p.cx, p.cy) < h.r) {
        p.slow = Math.max(p.slow || 0, 0.5);
        if (h.hitT <= 0) { h.hitT = 0.9; this.damagePlayer(1, { type: 'hazard', cx: h.x, cy: h.y }); }
      }
    }
  },

  // 蓄力炮命中边界/掩体：按蓄力时间分程度爆炸（0~1）
  chargeExplode(b) {
    const power = clamp(b.chargePower || 0, 0, 1);
    const R = TILE * (1.8 + 3.4 * power);        // 半径 1.8~5.2 格
    const dmg = 2 + Math.round(power * 6);        // 2~8 点范围伤害
    b.alive = false;
    AudioMgr.sfx(power > 0.7 ? 'boom2' : 'boom');
    this.shake = Math.max(this.shake, 6 + power * 14);
    this.flashFx = Math.max(this.flashFx || 0, 20 + power * 60);
    // 多层冲击环 + 星火
    this.ringFx(b.x, b.y, R, power > 0.7 ? '#ffffff' : '#9be7ff');
    this.ringFx(b.x, b.y, R * 0.62, '#7fe0ff');
    for (let i = 0; i < 18 + Math.round(power * 26); i++) {
      const a = rand(0, TAU), sp = rand(2, 5 + power * 9);
      this.particles.push({
        x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.3, 0.7), max: 0.7,
        color: i % 4 === 0 ? '#ffffff' : (power > 0.7 ? '#cfefff' : '#7fe0ff'),
        size: rand(1.6, 3.6), type: 'spark'
      });
    }
    // 范围伤害
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.cx - b.x, e.cy - b.y) < R + e.w * 0.4) e.hit(dmg);
    }
    // 破坏掩体：陨石必碎；钢铁墙在蓄力 ≥60% 时也能炸开
    const c0 = Math.floor((b.x - R) / TILE), c1 = Math.floor((b.x + R) / TILE);
    const r0 = Math.floor((b.y - R) / TILE), r1 = Math.floor((b.y + R) / TILE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (Math.hypot((c + 0.5) * TILE - b.x, (r + 0.5) * TILE - b.y) > R) continue;
        const t = this.map.at(c, r);
        if (t === 1) this.map.destroyTile(c, r, true);
        else if (t === 2 && power >= 0.6) this.map.destroyTile(c, r, true);
      }
    }
  },

  checkTaunt(b) {
    // 子弹擦肩而过未命中基础兵种 -> 嘲讽
    for (const e of this.enemies) {
      if (!e.alive || e.def.kind !== 'base') continue;
      if (dist(b.x, b.y, e.cx, e.cy) < TILE * 1.2 && !e.taunt && Math.random() < 0.5) {
        e.taunt = TAUNTS[Math.random() * TAUNTS.length | 0];
        e.tauntTimer = 1.6;
      }
    }
  },

  updatePickups(dt) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.t -= dt;
      if (pk.t <= 0) { this.pickups.splice(i, 1); continue; }
      // 玩家拾取
      const p = this.player;
      if (p && p.alive && dist(pk.x, pk.y, p.cx, p.cy) < TILE * 0.8 + pk.r) {
        this.pickupEffect(pk);
        this.ringFx(pk.x, pk.y, 30, '#ffd166');
        AudioMgr.sfx('pickup');
        this.pickups.splice(i, 1);
      }
    }
  },

  updateParticles(dt) {
    // 粒子预算上限：低端机/触屏设备超限时丢弃最早的一批，避免一屏爆特效时掉帧
    const cap = this.lowFx ? 180 : 320;
    if (this.particles.length > cap) this.particles.splice(0, this.particles.length - cap);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { this.particles.splice(i, 1); continue; }
      if (pt.vx !== undefined) { pt.x += pt.vx; pt.y += pt.vy; }
      if (pt.grav) pt.vy += pt.grav;
    }
  },

  // ---------- 渲染 ----------
  render() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    // 背景
    this.drawBackground(ctx);

    // 点击"开始吧"后的入场跃迁动画
    if (this.enterFx) {
      this.updateMenuEnter();
      if (this.enterFx) this.drawMenuEnter(ctx);
      return;
    }
    // 主菜单粒子动效（绘制到覆盖层画布，位于UI之上，保证清晰可见）
    if (this.state === 'menu') { this.updateMenuFx(); this.drawMenuFxOverlay(); }
    else this.clearMenuFxOverlay();

    if (this.state === 'playing' || this.state === 'win' || this.state === 'lose') {
      // 屏幕抖动
      const sx = this.shake ? rand(-this.shake, this.shake) : 0;
      const sy = this.shake ? rand(-this.shake, this.shake) : 0;
      ctx.save();
      ctx.translate(sx, sy);
      this.drawWorld(ctx);
      ctx.restore();
      // 二阶段雾霭
      if (this.bossPhase2) this.drawPhase2Fog(ctx);
      // 被撞飞：红色冲击渐晕 + 力度提示（让"被打飞"有重量）
      if (this.hurtT > 0) {
        const a = Math.min(0.6, (this.hurtT / (this.hurtMax || 0.65)) * 0.6);
        const hg = ctx.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.22, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.72);
        hg.addColorStop(0, 'rgba(255,0,0,0)');
        hg.addColorStop(0.55, 'rgba(255,26,48,' + (a * 0.45).toFixed(3) + ')');
        hg.addColorStop(1, 'rgba(255,0,26,' + a.toFixed(3) + ')');
        ctx.fillStyle = hg; ctx.fillRect(0, 0, this.W, this.H);
      }
      // 过渡阶段：全图持续暗紫裂隙雾霭 + 屏幕边缘周期性扭曲晃动
      if (this.transitionActive) this.drawTransitionFx(ctx);
    }
  },

  drawBackground(ctx) {
    // 背景阶段变化（通关第5关 / 解锁第6关）时自动重建缓存层
    if (this.bgStageCached !== this.bgStage()) this.buildBgLayer();
    const menuish = (this.state === 'menu' || this.state === 'author');
    const layer = menuish ? (this.bgMenuLayer || this.bgLayer) : this.bgLayer;
    if (layer && layer.width) {
      ctx.drawImage(layer, 0, 0, this.W, this.H);
    } else {
      ctx.fillStyle = '#02050b'; ctx.fillRect(0, 0, this.W, this.H);
    }
    // 只有这一层是动态的：缓慢飘移的微粒（数量少、开销可忽略）
    const w = this.W, h = this.H;
    const now = performance.now() * .001;
    const n = this.lowFx ? 10 : 18;
    for (let i = 0; i < n; i++) {
      const x = (i * 97 + now * (4 + i % 4)) % (w + 20) - 10;
      const y = (i * 191 + Math.sin(now * .2 + i) * 30) % h;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(115,241,255,.22)' : 'rgba(179,136,255,.14)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    // 菜单三阶段的动态层：各阶段只做一件"活"的东西，克制但显眼
    const st = this.bgStageCached;
    if (menuish && st === 0) {
      // 雷达扫掠：以哨站为圆心缓慢旋转的扇形
      const cx = w * 0.79, cy = h * 0.86;
      const R = Math.min(w, h) * 0.55;
      const a = now * 0.55;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(a);
      const sweep = ctx.createLinearGradient(0, 0, R, 0);
      sweep.addColorStop(0, 'rgba(120,220,255,.16)');
      sweep.addColorStop(1, 'rgba(120,220,255,0)');
      ctx.fillStyle = sweep;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, -0.32, 0.02);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(160,235,255,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, 0); ctx.stroke();
      ctx.restore();
      // 雷达上的信号点（呼吸闪烁）
      for (let i = 0; i < 5; i++) {
        const ang = now * 0.2 + i * 1.7;
        const rr = R * (0.45 + 0.4 * ((i * 37) % 10) / 10);
        const bx = cx + Math.cos(ang) * rr, by = cy + Math.sin(ang) * rr * 0.7;
        ctx.fillStyle = 'rgba(150,240,255,' + (0.25 + 0.4 * Math.abs(Math.sin(now * 1.4 + i))) + ')';
        ctx.fillRect(bx, by, 2, 2);
      }
    }
    if (menuish && st >= 1) {
      // 破晓：太阳光锥随呼吸轻微明暗 + 上升余烬
      const sun = this._bgSun || { x: w * 0.63, y: h * 0.88 };
      const breath = 0.55 + 0.45 * Math.sin(now * 0.7);
      const halo = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, Math.min(w, h) * 0.34);
      halo.addColorStop(0, 'rgba(255,210,150,' + (0.10 * breath) + ')');
      halo.addColorStop(0.5, 'rgba(255,150,80,' + (0.05 * breath) + ')');
      halo.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);
      const en = this.lowFx ? 12 : 24;
      for (let i = 0; i < en; i++) {
        const t2 = now * (10 + i % 5) + i * 53;
        const x = (i * 149.7) % w + Math.sin(now * 0.4 + i) * 8;
        const y = h - (t2 % (h * 0.8));
        ctx.fillStyle = 'rgba(255,168,96,' + (0.12 + 0.2 * ((i * 13) % 10) / 10) + ')';
        ctx.fillRect(x, y, 2, 2);
      }
    }
    if (menuish && st >= 2) {
      // 裂隙余波：天裂脉动辉光 + 极光带缓慢摆动 + 紫红飘尘
      const rx = w * 0.7;
      const pulse = 0.5 + 0.5 * Math.sin(now * 1.6);
      const rg = ctx.createLinearGradient(rx - 60, 0, rx + 60, h * 0.7);
      rg.addColorStop(0, 'rgba(150,60,220,0)');
      rg.addColorStop(0.5, 'rgba(190,90,255,' + (0.06 + 0.06 * pulse) + ')');
      rg.addColorStop(1, 'rgba(150,60,220,0)');
      ctx.fillStyle = rg; ctx.fillRect(rx - 60, 0, 120, h * 0.72);
      // 极光摆动
      for (let i = 0; i < 2; i++) {
        const y0 = h * (0.1 + i * 0.12);
        const g3 = ctx.createLinearGradient(0, y0, w, y0 + h * 0.1);
        g3.addColorStop(0, 'rgba(120,90,255,0)');
        g3.addColorStop(0.5, 'rgba(150,120,255,' + (0.05 + 0.05 * Math.sin(now * 0.9 + i)) + ')');
        g3.addColorStop(1, 'rgba(80,220,200,0)');
        ctx.strokeStyle = g3; ctx.lineWidth = h * 0.022;
        ctx.beginPath();
        ctx.moveTo(-20, y0 + Math.sin(now * 0.6 + i) * 8);
        ctx.bezierCurveTo(w * 0.32, y0 - h * 0.05, w * 0.6, y0 + h * 0.07, w + 20, y0 - h * 0.01);
        ctx.stroke();
      }
      for (let i = 0; i < (this.lowFx ? 8 : 16); i++) {
        const ang = now * 0.5 + i * 1.7;
        const x = w * 0.7 + Math.cos(ang) * (40 + i * 11);
        const y = h * 0.34 + Math.sin(ang * 1.3) * (30 + i * 8);
        ctx.fillStyle = 'rgba(185,110,255,' + (0.16 + 0.22 * Math.abs(Math.sin(ang))) + ')';
        ctx.fillRect(x, y, 2.5, 2.5);
      }
    }
  },

  // ---------- 主菜单粒子动效（星空微尘 + 偶尔流星） ----------
  updateMenuFx() {
    const now = performance.now();
    const dt = this._menuFxLast ? Math.min(0.05, (now - this._menuFxLast) / 1000) : 0.016;
    this._menuFxLast = now;
    const f = this.menuFx;
    // 持续补充上升的星光微尘
    f.spawn -= dt;
    if (f.spawn <= 0) {
      f.spawn = 0.06;
      if (f.parts.length < 70) f.parts.push({
        x: rand(0, this.W), y: this.H + 8,
        vx: rand(-5, 5), vy: -rand(8, 22),
        size: rand(1, 3.4), life: rand(4, 9), tw: rand(0, TAU),
        color: Math.random() < 0.3 ? '#b388ff' : (Math.random() < 0.5 ? '#00e5ff' : '#cfe8ff')
      });
    }
    // 偶尔划过一颗流星
    if (!f.shoot && Math.random() < dt * 0.5) {
      f.shoot = { x: rand(-60, this.W), y: rand(0, this.H * 0.4), vx: rand(140, 240), vy: rand(50, 100), life: 1.1 };
    }
    if (f.shoot) {
      f.shoot.x += f.shoot.vx * dt; f.shoot.y += f.shoot.vy * dt; f.shoot.life -= dt;
      if (f.shoot.life <= 0) f.shoot = null;
    }
    for (let i = f.parts.length - 1; i >= 0; i--) {
      const p = f.parts[i];
      p.life -= dt; p.y += p.vy * dt;
      p.x += p.vx * dt + Math.sin(now * 0.0012 + p.tw) * 0.4;
      if (p.life <= 0 || p.y < -12) f.parts.splice(i, 1);
    }
  },
  drawMenuFx(ctx) {
    const f = this.menuFx, now = performance.now();
    for (const p of f.parts) {
      const a = Math.min(1, p.life / 2) * (0.45 + 0.55 * Math.sin(now * 0.004 + p.tw));
      if (a <= 0) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (f.shoot) {
      const tx = f.shoot.x - f.shoot.vx * 0.16, ty = f.shoot.y - f.shoot.vy * 0.16;
      const g = ctx.createLinearGradient(f.shoot.x, f.shoot.y, tx, ty);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(0,229,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(f.shoot.x, f.shoot.y); ctx.lineTo(tx, ty); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },
  // 主菜单粒子：绘制到覆盖层画布（先清屏再以dpr缩放绘制）
  drawMenuFxOverlay() {
    const c = this.fxCtx;
    if (!c || !this.fxCanvas) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawMenuFx(c);
  },
  clearMenuFxOverlay() {
    if (!this.fxCtx || !this.fxCanvas) return;
    this.fxCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.fxCtx.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
  },

  // ---------- 点击"开始吧"后的入场跃迁动画 ----------
  startMenuEnter() {
    document.getElementById('screen-help').classList.add('hidden');
    this.enterFx = { t: 0, dur: 1.5, menuShown: false };
    this._enterFxLast = performance.now();
  },
  updateMenuEnter() {
    const fx = this.enterFx;
    const now = performance.now();
    const dt = this._enterFxLast ? Math.min(0.05, (now - this._enterFxLast) / 1000) : 0.016;
    this._enterFxLast = now;
    fx.t += dt;
    const p = Math.min(1, fx.t / fx.dur);
    // 跃迁过半后正式展示主菜单（带入场动画）
    if (!fx.menuShown && p >= 0.58) {
      fx.menuShown = true;
      this.goMenu();
      const menu = document.getElementById('screen-menu');
      menu.classList.remove('enter'); void menu.offsetWidth; menu.classList.add('enter');
    }
    if (p >= 1) this.enterFx = null;
  },
  drawMenuEnter(ctx) {
    const fx = this.enterFx;
    const t = fx.t, p = Math.min(1, fx.t / fx.dur);
    const cx = this.W / 2, cy = this.H / 2;
    // 星云背景
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(this.W, this.H) * 0.75);
    g.addColorStop(0, 'rgba(12,24,56,' + (0.95 - p * 0.15) + ')');
    g.addColorStop(1, 'rgba(2,3,10,0.97)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, this.W, this.H);
    // 放射光纹（跃迁拉伸）
    for (let i = 0; i < 110; i++) {
      const a = (i / 110) * TAU + t * 0.6;
      const len = (8 + (i * 37 % 60) * (0.5 + p * 1.6));
      const x1 = cx + Math.cos(a) * 8, y1 = cy + Math.sin(a) * 8;
      ctx.strokeStyle = (i % 3) ? 'rgba(0,229,255,' + (0.15 + p * 0.4) + ')' : 'rgba(179,136,255,' + (0.15 + p * 0.4) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); ctx.stroke();
    }
    // 向外扩散的星点
    for (let i = 0; i < 140; i++) {
      const a = (i * 137.5) % TAU;
      const r = 16 + (i * 73 % 150) * (0.6 + p * 2.2);
      const x = cx + Math.cos(a + t * 1.5) * r;
      const y = cy + Math.sin(a + t * 1.5) * r;
      ctx.fillStyle = 'rgba(220,242,255,' + (0.25 + 0.6 * Math.abs(Math.sin(i * 2.7 + t * 9))) + ')';
      ctx.fillRect(x, y, 2, 2);
    }
    // 中心脉冲光球
    ctx.globalAlpha = Math.max(0, 0.9 - p * 0.5);
    const hg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 40 + p * 220);
    hg.addColorStop(0, 'rgba(140,220,255,' + (0.6 - p * 0.35) + ')');
    hg.addColorStop(1, 'rgba(0,229,255,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(cx, cy, 40 + p * 220, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    // 收尾扩散光环
    if (p > 0.5) {
      const ringP = (p - 0.5) / 0.5;
      ctx.globalAlpha = (1 - ringP) * 0.8;
      ctx.strokeStyle = '#7fe8ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 30 + ringP * 260, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  },

  // ---------- 关卡过渡加载动画 ----------
  transitionToLevel(id) {
    this.state = 'loading';
    this.show('loading');
    const sub = document.getElementById('load-sub');
    if (sub) sub.textContent = '正在跃迁至第 ' + id + ' 区域…';
    document.getElementById('loadstatus').textContent = ' ';
    setTimeout(() => { this.startLevel(id); }, 1250);
  },

  drawWorld(ctx) {
    const cam = this.camera;
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    // 地图静态层（缓存贴图，避免每格每帧重建渐变）
    const ml = this.ensureMapLayer();
    if (ml) ctx.drawImage(ml, 0, 0);
    // 产生点裂隙动画（数量少，逐帧画）
    if (this.map.spawns && this.map.spawns.length) {
      for (const s of this.map.spawns) this.drawSpawn(ctx, s.col * TILE, s.row * TILE);
    }
    // 中央 KJH logo（小幅发光标识，不阻挡实体）
    this.drawKJH(ctx);
    // 星核
    if (this.core) this.drawCore(ctx);
    // 补给
    this.drawPickups(ctx);
    // 3s生成预警
    this.drawPendingSpawns(ctx);
    // 敌人
    for (const e of this.enemies) this.drawEnemy(ctx, e);
    // 友军援军
    for (const a of this.allies) this.drawAlly(ctx, a);
    // 玩家
    if (this.player && (this.player.alive || this.player.respawnAt)) this.drawPlayer(ctx);
    // 子弹
    this.drawBullets(ctx);
    // 粒子
    this.drawParticles(ctx);
    // 终末预警圈
    if (this.fullRedWarn) this.drawFullWarn(ctx);
    if (this.smallWarns) for (const w of this.smallWarns) this.drawWarnCircle(ctx, w.x, w.y, TILE * 1.6);
    // 黏着区 / 星陨雨 / 轨道扫射 / 引力场 / 蓄力环
    this.drawHazards(ctx);
    this.drawTitanFields(ctx);
    this.drawChargeRing(ctx);
    // 爆炸闪光：随时间淡出的全屏白/红爆闪（衰减在 update 中按 dt 处理，绘制阶段只读，避免 drawWorld 内引用未定义的 dt 抛错卡死主循环）
    if (this.flashFx > 0.01) {
      ctx.fillStyle = 'rgba(255,240,220,' + Math.min(0.85, this.flashFx * 0.1).toFixed(3) + ')';
      ctx.fillRect(0, 0, this.W, this.H);
    }
    ctx.restore();
  },

  // 中央 KJH logo：大幅缩小为非阻挡发光标识
  drawKJH(ctx) {
    const x = this.map.cols * TILE / 2;
    const y = this.map.rows * TILE / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + Math.round(TILE * 0.72) + 'px "Microsoft YaHei", sans-serif';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,229,255,.22)';
    ctx.strokeText('KJH', x, y);
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 15;
    ctx.fillStyle = '#9fd0ff';
    ctx.fillText('KJH', x, y);
    ctx.shadowBlur = 0;
    ctx.restore();
  },

  drawTile(ctx, x, y, c1, c2, metal, glow) {
    ctx.fillStyle = c1;
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    const g = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
    g.addColorStop(0, c2); g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
    if (metal) {
      ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.lineWidth = 1;
      ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x + 4, y + 4, 3, 3);
      ctx.fillRect(x + TILE - 7, y + TILE - 7, 3, 3);
    } else {
      // 陨石纹理
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.fillRect(x + 8, y + 10, 6, 4); ctx.fillRect(x + 18, y + 20, 5, 3);
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.fillRect(x + 6, y + 6, 5, 3);
    }
    if (glow) { ctx.strokeStyle = glow; ctx.globalAlpha = 0.5 + Math.sin(performance.now() * 0.003 + x) * 0.2; ctx.strokeRect(x + 1.5, y + 1.5, TILE - 3, TILE - 3); ctx.globalAlpha = 1; }
  },

  drawSpawn(ctx, x, y) {
    // 空间裂隙产生点
    ctx.fillStyle = 'rgba(20,10,40,.6)';
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    const t = performance.now() * 0.004;
    ctx.strokeStyle = '#b388ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x + TILE/2, y + TILE/2, TILE*0.32, TILE*0.14 + Math.sin(t)*3, t*0.5, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(179,136,255,.5)';
    ctx.beginPath();
    ctx.ellipse(x + TILE/2, y + TILE/2, TILE*0.18, TILE*0.3, -t*0.7, 0, TAU);
    ctx.stroke();
  },

  drawCore(ctx) {
    const c = this.core;
    const x = c.cx, y = c.cy;
    const t = performance.now();
    const hpP = c.hp / c.maxHp;
    const rot = t * 0.0009;
    const hex = (r) => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU - Math.PI / 2; const px = Math.cos(a) * r, py = Math.sin(a) * r; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.closePath(); };

    ctx.save();
    // 底部光晕
    const glow = ctx.createRadialGradient(x, y, 2, x, y, TILE * 1.9);
    glow.addColorStop(0, 'rgba(255,215,120,.5)'); glow.addColorStop(0.5, 'rgba(255,170,60,.18)'); glow.addColorStop(1, 'rgba(255,150,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, TILE * 1.9, 0, TAU); ctx.fill();

    // 旋转正六边形外框（几何拼接，双环反向旋转）
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.strokeStyle = 'rgba(255,220,140,.85)'; ctx.lineWidth = 2.5; ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 10;
    hex(TILE * 1.35); ctx.stroke();
    ctx.rotate(-rot * 0.7);
    ctx.strokeStyle = 'rgba(255,190,80,.4)'; ctx.lineWidth = 1.5; ctx.shadowBlur = 0;
    hex(TILE * 1.05); ctx.stroke();
    ctx.restore();

    // 旋转齿轮齿（几何拼接）
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-rot * 1.3);
    ctx.strokeStyle = 'rgba(255,180,90,.6)'; ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(TILE * 1.02, -3); ctx.lineTo(TILE * 1.42, -3);
      ctx.lineTo(TILE * 1.42, 3); ctx.lineTo(TILE * 1.02, 3);
      ctx.closePath(); ctx.stroke();
    }
    ctx.restore();

    // 中央晶核（脉冲光球）
    const pulse = 1 + Math.sin(t * 0.004) * 0.07;
    const g = ctx.createRadialGradient(x, y, 1, x, y, TILE * 0.9 * pulse);
    g.addColorStop(0, '#fffbe8'); g.addColorStop(0.4, '#ffd166'); g.addColorStop(1, '#c8762a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, TILE * 0.8 * pulse, 0, TAU); ctx.fill();
    // 六边形内芯（旋转）
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot * 2);
    ctx.fillStyle = 'rgba(255,240,200,.55)';
    hex(TILE * 0.42); ctx.fill();
    ctx.restore();

    // 环绕能量粒子（几何点阵，双圈反向）
    for (let k = 0; k < 2; k++) {
      const dir = k ? -1 : 1;
      for (let i = 0; i < 6; i++) {
        const a = rot * 2 * dir + i / 6 * TAU + k * 0.5;
        const px = x + Math.cos(a) * TILE * (1.6 - k * 0.25);
        const py = y + Math.sin(a) * TILE * (1.6 - k * 0.25);
        ctx.fillStyle = 'rgba(255,215,120,' + (0.5 + 0.5 * Math.sin(t * 0.006 + i + k * 3)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(px, py, 2.6 - k * 0.6, 0, TAU); ctx.fill();
      }
    }
    // 低血量红色警示环
    if (hpP < 0.3 && Math.sin(t * 0.02) > 0) {
      ctx.strokeStyle = 'rgba(255,60,60,.7)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, TILE * 1.5, 0, TAU); ctx.stroke();
    }

    // 血条
    const bw = TILE * 2.4;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - bw/2, y + TILE, bw, 7);
    ctx.fillStyle = hpP > 0.3 ? '#ffd166' : '#ff5a5a';
    ctx.fillRect(x - bw/2, y + TILE, bw * hpP, 7);
    ctx.restore();
  },

  drawPickups(ctx) {
    for (const pk of this.pickups) {
      const colors = { shield: '#4da6ff', life: '#5eff8a', power: '#ffcf6a' };
      const col = colors[pk.type];
      const blink = Math.sin(performance.now() * 0.01 + pk.y) * 0.3 + 1;
      ctx.save();
      ctx.translate(pk.x, pk.y);
      ctx.globalAlpha = 0.8 + Math.sin(performance.now()*0.01)*0.2;
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, pk.r * blink, 0, TAU); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
      ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(pk.type === 'shield' ? '🛡' : pk.type === 'life' ? '♥' : '⚡', 0, -16);
      ctx.restore();
    }
  },

  drawBullets(ctx) {
    for (const b of this.bullets) {
      // 轨迹
      if (b.pierce) {
        ctx.strokeStyle = 'rgba(195,166,255,.5)'; ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < b.trail.length; i++) { const p = b.trail[i]; if (i===0) ctx.moveTo(p.x,p.y); else ctx.lineTo(p.x,p.y); }
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.homing) ctx.rotate(b.angle + Math.PI/2);
      else ctx.rotate(b.angle);
      // 焚毁轰炸坦燃烧弹：慢速闪烁（明暗+大小脉动）
      const flick = b.bomb ? 0.5 + 0.5 * Math.abs(Math.sin(performance.now() * 0.05)) : 1;
      const pulse = b.bomb ? 0.75 + 0.35 * Math.abs(Math.sin(performance.now() * 0.05)) : 1;
      // 拖尾光
      const g = ctx.createLinearGradient(-b.r*3, 0, b.r, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, b.color);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(-b.r*1.5, 0, b.r*1.5, b.r*0.6, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = flick;
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(0, 0, b.r * pulse, 0, TAU); ctx.fill();
      ctx.restore();
    }
  },

  drawParticles(ctx) {
    for (const p of this.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      if (p.type === 'ring' || p.type === 'warn') {
        const prog = 1 - a;
        const r = (p.maxR || 20) * (p.type === 'warn' ? Math.min(1, prog * 1.5 + 0.5) : prog);
        ctx.strokeStyle = p.color; ctx.lineWidth = p.type === 'warn' ? 3 : 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
      } else if (p.type === 'fall') {
        ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size);
      } else if (p.type === 'mist') {
        // 暗紫裂隙雾霭微粒：柔和半透明光斑
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  },

  drawPhase2Fog(ctx) {
    // 暗紫色裂隙雾霭 + 边缘扭曲
    ctx.save();
    ctx.globalAlpha = 0.25 + Math.sin(performance.now()*0.002)*0.05;
    const g = ctx.createRadialGradient(this.W/2, this.H/2, this.H*0.2, this.W/2, this.H/2, this.H*0.7);
    g.addColorStop(0, 'rgba(60,10,80,0)'); g.addColorStop(1, 'rgba(80,10,110,.8)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, this.W, this.H);
    ctx.restore();
  },

  drawFullWarn(ctx) {
    const w = this.fullRedWarn;
    if (!w) return;
    const now = performance.now();
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,40,70,' + (0.75 + 0.25 * pulse) + ')';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,120,140,' + (0.4 + 0.3 * pulse) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(w.x, w.y, w.r * (0.92 + pulse * 0.08), 0, TAU); ctx.stroke();
    const g = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, w.r);
    g.addColorStop(0, 'rgba(255,40,70,' + (0.12 + 0.14 * pulse) + ')');
    g.addColorStop(1, 'rgba(255,40,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, TAU); ctx.fill();
    // 倒计时
    ctx.fillStyle = '#ff2038';
    ctx.font = '900 30px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = '#ff2038'; ctx.shadowBlur = 16;
    ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 4;
    ctx.strokeText(Math.ceil(w.t) + 's', w.x, w.y - TILE);
    ctx.fillText(Math.ceil(w.t) + 's', w.x, w.y - TILE);
    ctx.restore();
  },
  drawWarnCircle(ctx, x, y, r) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,77,109,.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,77,109,.15)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.restore();
  },

  // ---------- 新机制绘制 ----------
  drawHazards(ctx) {
    if (!this.hazards || !this.hazards.length) return;
    for (const h of this.hazards) {
      ctx.save();
      const a = Math.min(1, h.t / 0.8);
      ctx.globalAlpha = 0.34 * a;
      ctx.fillStyle = '#7a3ce8';
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.85 * a;
      ctx.strokeStyle = '#c08bff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.stroke();
      // 蛛网状丝线
      ctx.globalAlpha = 0.5 * a;
      ctx.lineWidth = 1;
      for (let i = 0; i < 8; i++) {
        const ang = i / 8 * TAU + h.t * 0.6;
        ctx.beginPath();
        ctx.moveTo(h.x, h.y);
        ctx.lineTo(h.x + Math.cos(ang) * h.r, h.y + Math.sin(ang) * h.r);
        ctx.stroke();
      }
      ctx.restore();
    }
  },

  drawTitanFields(ctx) {
    const t = performance.now() * 0.001;
    // 星陨雨落点预警：橙色菱形（与圆形/线形技能区分开）
    if (this.meteors && this.meteors.length) {
      for (const m of this.meteors) {
        const k = clamp(1 - m.t / 2.6, 0, 1);
        const R = TILE * 1.6 * (0.5 + 0.5 * k);
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = 'rgba(255,150,80,.95)'; ctx.lineWidth = 2.5;
        ctx.strokeRect(-R * 0.7, -R * 0.7, R * 1.4, R * 1.4);
        ctx.fillStyle = 'rgba(255,120,60,.12)';
        ctx.fillRect(-R * 0.7, -R * 0.7, R * 1.4, R * 1.4);
        ctx.restore();
        // 中央十字准心
        ctx.strokeStyle = 'rgba(255,200,150,.8)'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(m.x - 6, m.y); ctx.lineTo(m.x + 6, m.y);
        ctx.moveTo(m.x, m.y - 6); ctx.lineTo(m.x, m.y + 6);
        ctx.stroke();
        // 下坠的陨星本体 + 火尾
        const fall = clamp(m.t / 2.6, 0, 1);
        const fy = m.y - fall * TILE * 8;
        ctx.strokeStyle = 'rgba(255,140,70,.35)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(m.x, fy - 26); ctx.lineTo(m.x, fy - 4); ctx.stroke();
        ctx.fillStyle = 'rgba(255,200,130,.95)';
        ctx.beginPath(); ctx.arc(m.x, fy, 7, 0, TAU); ctx.fill();
      }
    }
    // 引力场：紫色六边形晶格 + 向内收束的箭头（不再是圆环）
    if (this.gravityField) {
      const g = this.gravityField;
      ctx.save();
      ctx.globalAlpha = 0.10 + 0.05 * Math.sin(t * 6);
      ctx.fillStyle = '#c74bff';
      this._poly(ctx, g.r, 6, t * 0.3);
      ctx.fill();
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = '#e0a6ff'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const sc = 1 - ((t * 0.55 + i / 3) % 1) * 0.8;
        this._poly(ctx, g.r * sc, 6, -t * 0.4);
        ctx.stroke();
      }
      // 向内收束的箭头
      ctx.strokeStyle = 'rgba(240,190,255,.85)'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU - t * 0.4;
        const r1 = g.r * 0.62, r2 = g.r * 0.42;
        const x1 = Math.cos(a) * r1 + g.x, y1 = Math.sin(a) * r1 + g.y;
        const x2 = Math.cos(a) * r2 + g.x, y2 = Math.sin(a) * r2 + g.y;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        const ang = Math.atan2(y2 - y1, x2 - x1);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - Math.cos(ang - 0.5) * 9, y2 - Math.sin(ang - 0.5) * 9);
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - Math.cos(ang + 0.5) * 9, y2 - Math.sin(ang + 0.5) * 9);
        ctx.stroke();
      }
      ctx.restore();
    }
    // 裂隙十字炮：四角星闪光
    if (this.crossFlash) {
      const cf = this.crossFlash;
      cf.t -= 0.016;
      const a = clamp(cf.t / 0.4, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 4;
      const L = TILE * (2 + (1 - a) * 6);
      for (let i = 0; i < 4; i++) {
        const ang = i / 4 * TAU + Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(cf.x + Math.cos(ang) * TILE * 0.6, cf.y + Math.sin(ang) * TILE * 0.6);
        ctx.lineTo(cf.x + Math.cos(ang) * L, cf.y + Math.sin(ang) * L);
        ctx.stroke();
      }
      ctx.fillStyle = '#fff0f3';
      ctx.beginPath(); ctx.arc(cf.x, cf.y, TILE * 0.5 * a, 0, TAU); ctx.fill();
      ctx.restore();
      if (cf.t <= 0) this.crossFlash = null;
    }
    // 轨道扫射光束：粗束 + 锯齿内芯 + 束端箭头（强调"扫"的方向感）
    if (this.sweeps && this.sweeps.length) {
      for (const s of this.sweeps) {
        const len = Math.hypot(this.map.cols * TILE, this.map.rows * TILE) * 1.2;
        ctx.save();
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 14);
        ctx.strokeStyle = 'rgba(255,60,90,.75)'; ctx.lineWidth = 16;
        ctx.beginPath(); ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + Math.cos(s.a) * len, s.y + Math.sin(s.a) * len); ctx.stroke();
        // 锯齿内芯
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = '#ffe2ea'; ctx.lineWidth = 3;
        ctx.beginPath();
        const steps = 26;
        for (let i = 0; i <= steps; i++) {
          const d = len * i / steps;
          const wob = (i % 2 ? 1 : -1) * Math.sin(t * 30 + i) * 3;
          const px = s.x + Math.cos(s.a) * d - Math.sin(s.a) * wob;
          const py = s.y + Math.sin(s.a) * d + Math.cos(s.a) * wob;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        // 束端箭头
        const ex = s.x + Math.cos(s.a) * len * 0.98, ey = s.y + Math.sin(s.a) * len * 0.98;
        ctx.fillStyle = '#ff8fa6';
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(s.a) * 18, ey + Math.sin(s.a) * 18);
        ctx.lineTo(ex + Math.cos(s.a + 2.6) * 14, ey + Math.sin(s.a + 2.6) * 14);
        ctx.lineTo(ex + Math.cos(s.a - 2.6) * 14, ey + Math.sin(s.a - 2.6) * 14);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  },

  // 鼠标蓄力环：按住左键蓄力时围绕玩家的进度环
  drawChargeRing(ctx) {
    const c = this.charge;
    if (!c || !c.on) return;
    const p = this.player;
    if (!p || !p.alive) return;
    const k = clamp(c.t / c.max, 0, 1);
    ctx.save();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(140,220,255,.25)';
    ctx.beginPath(); ctx.arc(p.cx, p.cy, TILE * 1.5, 0, TAU); ctx.stroke();
    ctx.strokeStyle = k >= 1 ? '#ffffff' : '#7ff0ff';
    ctx.beginPath();
    ctx.arc(p.cx, p.cy, TILE * 1.5, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    ctx.stroke();
    // 准星方向射线
    ctx.globalAlpha = 0.35 + 0.35 * k;
    ctx.strokeStyle = '#9be7ff'; ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.moveTo(p.cx, p.cy);
    ctx.lineTo(p.cx + Math.cos(p.aim) * TILE * 12, p.cy + Math.sin(p.aim) * TILE * 12);
    ctx.stroke();
    ctx.restore();
  },

  // 过渡阶段视觉：全图持续暗紫色裂隙雾霭 + 屏幕边缘周期性扭曲晃动（与星震脉冲红色碎石事件明显区分）
  drawTransitionFx(ctx) {
    const t = performance.now() * 0.001;
    // 全图暗紫裂隙雾霭
    ctx.save();
    ctx.globalAlpha = 0.42 + Math.sin(t * 1.1) * 0.1;
    const g = ctx.createRadialGradient(this.W / 2, this.H / 2, this.H * 0.1, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.75);
    g.addColorStop(0, 'rgba(40,0,70,0)');
    g.addColorStop(0.6, 'rgba(70,10,120,.35)');
    g.addColorStop(1, 'rgba(90,15,150,.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.restore();
    // 屏幕边缘周期性扭曲晃动：四条紫黑波动条带
    const off = Math.sin(t * 1.7) * 12 + Math.sin(t * 3.9) * 7;
    ctx.save();
    ctx.strokeStyle = 'rgba(160,70,255,.55)';
    ctx.lineWidth = 4;
    ctx.shadowColor = 'rgba(140,50,255,.8)'; ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(-10, 8 + off * 0.35); ctx.lineTo(this.W + 10, 8 + off * 0.55);
    ctx.moveTo(-10, this.H - 8 - off * 0.45); ctx.lineTo(this.W + 10, this.H - 8 - off * 0.2);
    ctx.moveTo(8 + off * 0.45, -10); ctx.lineTo(8 + off * 0.2, this.H + 10);
    ctx.moveTo(this.W - 8 - off * 0.3, -10); ctx.lineTo(this.W - 8 - off * 0.55, this.H + 10);
    ctx.stroke();
    ctx.restore();
    // 边缘紫黑暗角
    const v = ctx.createLinearGradient(0, 0, 0, this.H);
    v.addColorStop(0, 'rgba(60,0,110,.5)');
    v.addColorStop(0.12, 'rgba(60,0,110,0)');
    v.addColorStop(0.88, 'rgba(60,0,110,0)');
    v.addColorStop(1, 'rgba(60,0,110,.5)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, this.W, this.H);
  },

  // ---------- 实体绘制 ----------
  drawAlly(ctx, a) {
    ctx.save();
    ctx.translate(a.cx, a.cy);
    ctx.rotate(a.aim);
    if (a.flash > 0) ctx.globalAlpha = 0.5 + Math.sin(performance.now() * 0.05) * 0.3;
    const s = a.w;
    // 履带
    ctx.fillStyle = '#12241f';
    ctx.fillRect(-s * 0.5, -s * 0.5, s * 0.28, s);
    ctx.fillRect(s * 0.22, -s * 0.5, s * 0.28, s);
    // 车体（青绿色友军涂装）
    const g = ctx.createLinearGradient(0, -s * 0.45, 0, s * 0.45);
    g.addColorStop(0, '#7dffb0'); g.addColorStop(0.5, '#2fae6f'); g.addColorStop(1, '#1f8a5a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(-s * 0.42, -s * 0.42, s * 0.84, s * 0.84, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(-s * 0.42, -s * 0.42, s * 0.84, s * 0.84, 4); ctx.stroke();
    // 炮塔
    ctx.fillStyle = '#5effa0';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.26, 0, TAU); ctx.fill();
    // 炮管
    ctx.fillStyle = '#14402a';
    ctx.fillRect(s * 0.18, -s * 0.05, s * 0.42, s * 0.1);
    ctx.restore();
    // 友军血量条
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.fillRect(a.cx - s * 0.5, a.cy - s * 0.78, s, 6);
    ctx.fillStyle = a.hp / a.maxHp > 0.4 ? '#5eff8a' : '#ff5a7a';
    ctx.fillRect(a.cx - s * 0.5, a.cy - s * 0.78, s * clamp(a.hp / a.maxHp, 0, 1), 6);
    // 友军星标
    ctx.fillStyle = '#c9ffe0';
    ctx.beginPath(); ctx.arc(a.cx - s * 0.62, a.cy - s * 0.62, 3, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  },

  drawPlayer(ctx) {
    const p = this.player;
    if (!p.alive && p.respawnAt === 0) return;
    if (!p.alive) { ctx.globalAlpha = 0.3; }
    const dcol = p.tank === 'mk2' ? '#7ff0ff' : '#39d0ff';
    // 冲刺特效：残影拖尾
    if (p.dash.active && p.dash.trail.length) {
      for (let i = 0; i < p.dash.trail.length; i++) {
        const g = p.dash.trail[i];
        const a = (i + 1) / (p.dash.trail.length + 1);
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.a);
        ctx.globalAlpha = a * 0.32;
        ctx.fillStyle = dcol;
        ctx.fillRect(-TILE * 0.42, -TILE * 0.42, TILE * 0.84, TILE * 0.84);
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      // 冲刺速度光锥
      const bx = p.cx - p.dash.dx * TILE * 1.8, by = p.cy - p.dash.dy * TILE * 1.8;
      const g2 = ctx.createLinearGradient(bx, by, p.cx - p.dash.dx * TILE * 0.2, p.cy - p.dash.dy * TILE * 0.2);
      g2.addColorStop(0, 'rgba(127,240,255,0)');
      g2.addColorStop(1, 'rgba(127,240,255,.5)');
      ctx.strokeStyle = g2; ctx.lineWidth = TILE * 0.55; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(p.cx - p.dash.dx * TILE * 0.2, p.cy - p.dash.dy * TILE * 0.2); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.save();
    ctx.translate(p.cx, p.cy);
    const col = p.tank === 'mk2' ? '#7ff0ff' : '#39d0ff';
    const col2 = p.tank === 'mk2' ? '#4ad0e8' : '#2a99cc';
    // 车体（履带+车身）：朝向移动方向
    ctx.save();
    ctx.rotate(p.angle);
    // 履带
    ctx.fillStyle = '#1a2b3a';
    ctx.fillRect(-TILE*0.5, -TILE*0.5, TILE*0.26, TILE);
    ctx.fillRect(TILE*0.24, -TILE*0.5, TILE*0.26, TILE);
    ctx.fillStyle = '#2e4a5e';
    for (let i = 0; i < 4; i++) { ctx.fillRect(-TILE*0.44, -TILE*0.38 + i*TILE*0.24, TILE*0.14, TILE*0.1); ctx.fillRect(TILE*0.3, -TILE*0.38 + i*TILE*0.24, TILE*0.14, TILE*0.1); }
    // 车体
    const g = ctx.createLinearGradient(0, -TILE*0.45, 0, TILE*0.45);
    g.addColorStop(0, col); g.addColorStop(0.5, col2); g.addColorStop(1, col);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(-TILE*0.42, -TILE*0.42, TILE*0.84, TILE*0.84, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(-TILE*0.42, -TILE*0.42, TILE*0.84, TILE*0.84, 4); ctx.stroke();
    ctx.restore();
    // 炮塔（转盘+炮管）：朝向射击方向，独立于车体
    ctx.save();
    ctx.rotate(p.turret);
    ctx.fillStyle = col2;
    ctx.beginPath(); ctx.arc(0, 0, TILE*0.28, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(0, 0, TILE*0.13, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    // 炮管
    ctx.fillStyle = '#20303e';
    ctx.fillRect(TILE*0.2, -TILE*0.06, TILE*0.5, TILE*0.12);
    ctx.fillStyle = col;
    ctx.fillRect(TILE*0.2, -TILE*0.06, TILE*0.5, TILE*0.05);
    ctx.restore();
    ctx.restore();
    ctx.globalAlpha = 1;
    // 血量格子（每格代表 1 点生命）
    if (p.alive) {
      const cell = 9, gap = 3;
      const totalW = p.maxHp * cell + (p.maxHp - 1) * gap;
      const x = p.cx - totalW / 2, y = p.cy - TILE * 0.8;
      for (let i = 0; i < p.maxHp; i++) {
        ctx.fillStyle = i < p.hp ? (p.hp / p.maxHp > 0.4 ? '#5eff8a' : '#ff5a7a') : 'rgba(0,0,0,.45)';
        ctx.fillRect(x + i * (cell + gap), y, cell, 7);
      }
    }
    // 护盾/无敌光环
    if (p.buffs.shield > 0) { ctx.strokeStyle = '#4da6ff'; ctx.lineWidth = 2; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(p.cx, p.cy, TILE*0.7, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
    if (p.invuln > 0) { ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.arc(p.cx, p.cy, TILE*0.7, 0, TAU); ctx.fill(); }
    // 星盾：湛蓝脉动护盾球体
    if (p.starShield && p.starShield.active) {
      const r = TILE * (0.7 + Math.sin(performance.now() * 0.006) * 0.07);
      ctx.shadowColor = '#4da6ff'; ctx.shadowBlur = 20;
      ctx.fillStyle = 'rgba(77,166,255,.28)'; ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.arc(p.cx, p.cy, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#7fd4ff'; ctx.lineWidth = 3; ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.arc(p.cx, p.cy, r, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.5; ctx.strokeStyle = '#bdf0ff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.cx, p.cy, r * 0.72, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  },

  // 敌人模型：多几何体拼装，按兵种/Boss 区分造型
  drawEnemyModel(ctx, e) {
    const s = e.w;
    const col = e.color;
    // 简易变暗色（装甲板/投影）
    const dark = (c) => {
      const n = parseInt(c.slice(1), 16);
      const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
      return 'rgb(' + (r * 0.35 | 0) + ',' + (g * 0.35 | 0) + ',' + (b * 0.35 | 0) + ')';
    };
    // 三个小Boss 与大Boss 使用重新设计的专属造型
    if (e.type === 'overseer') { this.drawOverseerModel(ctx, e, dark); return; }
    if (e.type === 'phantom') { this.drawPhantomModel(ctx, e, dark); return; }
    if (e.type === 'raider') { this.drawRaiderModel(ctx, e, dark); return; }
    if (e.type === 'titan') { this.drawTitanModel(ctx, e, dark); return; }
    switch (e.type) {
      case 'grunt': {
        // 碎岩步兵坦：楔形突击车体 + 圆盘炮塔
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.46,-s*0.40); ctx.lineTo(s*0.32,-s*0.32); ctx.lineTo(s*0.32,s*0.32); ctx.lineTo(-s*0.46,s*0.40); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.4,0,s*0.4);
        g.addColorStop(0,col); g.addColorStop(0.5,'#15202c'); g.addColorStop(1,col);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-s*0.40,-s*0.34); ctx.lineTo(s*0.28,-s*0.26); ctx.lineTo(s*0.28,s*0.26); ctx.lineTo(-s*0.40,s*0.34); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#dfeeff'; ctx.beginPath(); ctx.arc(0,0,s*0.16,0,TAU); ctx.fill();
        ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(s*0.02,0,s*0.07,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = '#1c2a36'; ctx.fillRect(s*0.12,-s*0.03,s*0.34,s*0.06);
        ctx.fillStyle = col; ctx.fillRect(s*0.12,-s*0.03,s*0.34,s*0.025);
        break;
      }
      case 'heavy': {
        // 重铠壁垒坦：六边形重甲堡垒 + 双炮 + 铆钉
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.46,-s*0.34); ctx.lineTo(-s*0.30,-s*0.46); ctx.lineTo(s*0.30,-s*0.46); ctx.lineTo(s*0.46,-s*0.34); ctx.lineTo(s*0.46,s*0.34); ctx.lineTo(s*0.30,s*0.46); ctx.lineTo(-s*0.30,s*0.46); ctx.lineTo(-s*0.46,s*0.34); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.46,0,s*0.46);
        g.addColorStop(0,col); g.addColorStop(0.5,'#2a1a12'); g.addColorStop(1,col);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-s*0.40,-s*0.30); ctx.lineTo(-s*0.26,-s*0.40); ctx.lineTo(s*0.26,-s*0.40); ctx.lineTo(s*0.40,-s*0.30); ctx.lineTo(s*0.40,s*0.30); ctx.lineTo(s*0.26,s*0.40); ctx.lineTo(-s*0.26,s*0.40); ctx.lineTo(-s*0.40,s*0.30); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        for (const p of [[-0.28,-0.24],[0.28,-0.24],[-0.28,0.24],[0.28,0.24]]) { ctx.beginPath(); ctx.arc(p[0]*s,p[1]*s,s*0.03,0,TAU); ctx.fill(); }
        ctx.fillStyle = '#1c1610'; ctx.fillRect(s*0.2,-s*0.20,s*0.4,s*0.09); ctx.fillRect(s*0.2,s*0.11,s*0.4,s*0.09);
        ctx.fillStyle = col; ctx.fillRect(s*0.2,-s*0.20,s*0.4,s*0.04); ctx.fillRect(s*0.2,s*0.11,s*0.4,s*0.04);
        ctx.fillStyle = '#3a2a1c'; ctx.beginPath(); ctx.arc(0,0,s*0.16,0,TAU); ctx.fill();
        ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(0,0,s*0.07,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        break;
      }
      case 'sniper': {
        // 星轨狙击者：加长纤细底盘 + 超长炮管 + 瞄准镜 + 尾部引擎
        ctx.fillStyle = dark(col);
        ctx.fillRect(-s*0.5,-s*0.30,s*1.0,s*0.60);
        const g = ctx.createLinearGradient(0,-s*0.3,0,s*0.3);
        g.addColorStop(0,col); g.addColorStop(0.5,'#24122a'); g.addColorStop(1,col);
        ctx.fillStyle = g; ctx.fillRect(-s*0.44,-s*0.24,s*0.88,s*0.48);
        ctx.fillStyle = '#1c1226'; ctx.fillRect(s*0.1,-s*0.05,s*0.85,s*0.10);
        ctx.fillStyle = col; ctx.fillRect(s*0.1,-s*0.05,s*0.85,s*0.045);
        ctx.fillStyle = '#e8e2ff'; ctx.beginPath(); ctx.arc(s*0.20,0,s*0.11,0,TAU); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s*0.20,0,s*0.05,0,TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,90,208,.8)'; ctx.shadowColor = '#ff5ad0'; ctx.shadowBlur = 8;
        ctx.fillRect(-s*0.5,-s*0.08,s*0.08,s*0.16); ctx.shadowBlur = 0;
        break;
      }
      case 'charger': {
        // 陨星冲锋者：钻石撞击体 + 冲角 + 尾部尾焰（无炮）
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.46,0); ctx.lineTo(0,-s*0.4); ctx.lineTo(s*0.4,0); ctx.lineTo(0,s*0.4); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.4,0,s*0.4);
        g.addColorStop(0,col); g.addColorStop(0.5,'#2a0d0d'); g.addColorStop(1,col);
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-s*0.40,0); ctx.lineTo(0,-s*0.34); ctx.lineTo(s*0.34,0); ctx.lineTo(0,s*0.34); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffb3b3'; ctx.beginPath(); ctx.moveTo(s*0.20,-s*0.10); ctx.lineTo(s*0.5,0); ctx.lineTo(s*0.20,s*0.10); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,77,77,.9)'; ctx.shadowColor = '#ff4d4d'; ctx.shadowBlur = 10;
        ctx.fillRect(-s*0.46,-s*0.12,s*0.10,s*0.24); ctx.shadowBlur = 0;
        break;
      }
      case 'shifter': {
        // 裂隙穿梭者：八边形相位体 + 旋转相位环 + 前端相位叉
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.42,-s*0.30); ctx.lineTo(-s*0.22,-s*0.44); ctx.lineTo(s*0.22,-s*0.44); ctx.lineTo(s*0.42,-s*0.30); ctx.lineTo(s*0.42,s*0.30); ctx.lineTo(s*0.22,s*0.44); ctx.lineTo(-s*0.22,s*0.44); ctx.lineTo(-s*0.42,s*0.30); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.44,0,s*0.44);
        g.addColorStop(0,col); g.addColorStop(0.5,'#1c1230'); g.addColorStop(1,col);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-s*0.36,-s*0.26); ctx.lineTo(-s*0.19,-s*0.38); ctx.lineTo(s*0.19,-s*0.38); ctx.lineTo(s*0.36,-s*0.26); ctx.lineTo(s*0.36,s*0.26); ctx.lineTo(s*0.19,s*0.38); ctx.lineTo(-s*0.19,s*0.38); ctx.lineTo(-s*0.36,s*0.26); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = s*0.03;
        ctx.beginPath(); ctx.arc(0,0,s*0.22,performance.now()*0.004,performance.now()*0.004+TAU*0.6); ctx.stroke();
        ctx.fillStyle = '#f0e8ff'; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(0,0,s*0.09,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = '#e6ddff'; ctx.fillRect(s*0.22,-s*0.12,s*0.24,s*0.05); ctx.fillRect(s*0.22,s*0.07,s*0.24,s*0.05);
        break;
      }
      case 'bomber': {
        // 焚毁轰炸坦：圆形迫击炮底座 + 侧履带 + 弹鼓 + 上仰炮管
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.arc(0,0,s*0.44,0,TAU); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.44,0,s*0.44);
        g.addColorStop(0,col); g.addColorStop(0.5,'#2a1a08'); g.addColorStop(1,col);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0,0,s*0.38,0,TAU); ctx.fill();
        ctx.fillStyle = '#160a06'; ctx.fillRect(-s*0.5,-s*0.40,s*0.16,s*0.80); ctx.fillRect(s*0.34,-s*0.40,s*0.16,s*0.80);
        ctx.fillStyle = '#3a2a12'; ctx.beginPath(); ctx.arc(-s*0.12,0,s*0.16,0,TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-s*0.12,0,s*0.16,0,TAU); ctx.stroke();
        ctx.fillStyle = '#1c1408'; ctx.save(); ctx.rotate(-0.5); ctx.fillRect(s*0.05,-s*0.05,s*0.5,s*0.1); ctx.restore();
        ctx.fillStyle = col; ctx.save(); ctx.rotate(-0.5); ctx.fillRect(s*0.05,-s*0.05,s*0.5,s*0.045); ctx.restore();
        ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(0,0,s*0.06,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        break;
      }
      case 'overseer': {
        // 集群督军（小Boss）：大型指挥平台 + 中央塔 + 天线 + 双主炮
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.48,-s*0.38); ctx.lineTo(-s*0.32,-s*0.5); ctx.lineTo(s*0.32,-s*0.5); ctx.lineTo(s*0.48,-s*0.38); ctx.lineTo(s*0.48,s*0.38); ctx.lineTo(s*0.32,s*0.5); ctx.lineTo(-s*0.32,s*0.5); ctx.lineTo(-s*0.48,s*0.38); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.5,0,s*0.5);
        g.addColorStop(0,col); g.addColorStop(0.5,'#2a0f22'); g.addColorStop(1,col);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-s*0.42,-s*0.34); ctx.lineTo(-s*0.28,-s*0.44); ctx.lineTo(s*0.28,-s*0.44); ctx.lineTo(s*0.42,-s*0.34); ctx.lineTo(s*0.42,s*0.34); ctx.lineTo(s*0.28,s*0.44); ctx.lineTo(-s*0.28,s*0.44); ctx.lineTo(-s*0.42,s*0.34); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#4a1838'; ctx.fillRect(-s*0.12,-s*0.34,s*0.24,s*0.24);
        ctx.strokeStyle = '#ffc0e0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0,-s*0.34); ctx.lineTo(0,-s*0.52); ctx.stroke();
        ctx.fillStyle = '#ff8ecb'; ctx.beginPath(); ctx.arc(0,-s*0.56,s*0.04,0,TAU); ctx.fill();
        ctx.fillStyle = '#1c0f18'; ctx.fillRect(s*0.2,-s*0.30,s*0.42,s*0.11); ctx.fillRect(s*0.2,s*0.19,s*0.42,s*0.11);
        ctx.fillStyle = col; ctx.fillRect(s*0.2,-s*0.30,s*0.42,s*0.05); ctx.fillRect(s*0.2,s*0.19,s*0.42,s*0.05);
        ctx.fillStyle = '#ffe6f3'; ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(0,0,s*0.12,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        break;
      }
      case 'phantom': {
        // 次元先锋（小Boss）：锯齿次元菱形 + 双旋转相位环 + 双联炮
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.5,0); ctx.lineTo(-s*0.2,-s*0.26); ctx.lineTo(s*0.1,-s*0.44); ctx.lineTo(s*0.38,-s*0.2); ctx.lineTo(s*0.5,0); ctx.lineTo(s*0.38,s*0.2); ctx.lineTo(s*0.1,s*0.44); ctx.lineTo(-s*0.2,s*0.26); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.44,0,s*0.44);
        g.addColorStop(0,col); g.addColorStop(0.5,'#1a1030'); g.addColorStop(1,col);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-s*0.44,0); ctx.lineTo(-s*0.18,-s*0.22); ctx.lineTo(s*0.09,-s*0.38); ctx.lineTo(s*0.33,-s*0.18); ctx.lineTo(s*0.44,0); ctx.lineTo(s*0.33,s*0.18); ctx.lineTo(s*0.09,s*0.38); ctx.lineTo(-s*0.18,s*0.22); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(138,123,255,.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0,0,s*0.34,performance.now()*0.005,performance.now()*0.005+TAU*0.7); ctx.stroke();
        ctx.strokeStyle = 'rgba(200,190,255,.5)';
        ctx.beginPath(); ctx.arc(0,0,s*0.26,-performance.now()*0.005,-performance.now()*0.005+TAU*0.6); ctx.stroke();
        ctx.fillStyle = '#efeaff'; ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(0,0,s*0.10,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = '#241a40'; ctx.fillRect(s*0.16,-s*0.16,s*0.38,s*0.07); ctx.fillRect(s*0.16,s*0.09,s*0.38,s*0.07);
        ctx.fillStyle = col; ctx.fillRect(s*0.16,-s*0.16,s*0.38,s*0.03); ctx.fillRect(s*0.16,s*0.09,s*0.38,s*0.03);
        break;
      }
      case 'raider': {
        // 四重冲锤（小Boss）：重型冲撞楔体 + 前端四根冲锤杆 + 双主炮
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.5,-s*0.42); ctx.lineTo(s*0.30,-s*0.42); ctx.lineTo(s*0.5,0); ctx.lineTo(s*0.30,s*0.42); ctx.lineTo(-s*0.5,s*0.42); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0,-s*0.42,0,s*0.42);
        g.addColorStop(0,col); g.addColorStop(0.5,'#241208'); g.addColorStop(1,col);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-s*0.44,-s*0.36); ctx.lineTo(s*0.26,-s*0.36); ctx.lineTo(s*0.44,0); ctx.lineTo(s*0.26,s*0.36); ctx.lineTo(-s*0.44,s*0.36); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#e8e4e0';
        for (let i = 0; i < 4; i++) { const y = -s*0.24 + i*s*0.16; ctx.fillRect(s*0.26,y-s*0.035,s*0.22,s*0.07); }
        ctx.fillStyle = '#ffb347';
        for (let i = 0; i < 4; i++) { const y = -s*0.24 + i*s*0.16; ctx.beginPath(); ctx.arc(s*0.5,y,s*0.07,0,TAU); ctx.fill(); }
        ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-s*0.3,-s*0.28); ctx.lineTo(s*0.16,-s*0.28); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-s*0.3,s*0.28); ctx.lineTo(s*0.16,s*0.28); ctx.stroke();
        ctx.fillStyle = '#1c1408'; ctx.fillRect(s*0.06,-s*0.20,s*0.34,s*0.10); ctx.fillRect(s*0.06,s*0.10,s*0.34,s*0.10);
        ctx.fillStyle = col; ctx.fillRect(s*0.06,-s*0.20,s*0.34,s*0.04); ctx.fillRect(s*0.06,s*0.10,s*0.34,s*0.04);
        ctx.fillStyle = '#ffd9b3'; ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(0,0,s*0.09,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        break;
      }
      case 'titan': {
        // 裂隙泰坦-碎星重铠（最终Boss）：多层裂隙堡垒 + 支撑脚 + 塔楼 + 旋转装甲环 + 双巨炮 + 尖刺群 + 脉动核心 + 推进器
        const t = performance.now();
        // —— 支撑脚 ×4（细杆 + 梯形底托）——
        ctx.fillStyle = '#1c0c12';
        ctx.fillRect(-s*0.52,-s*0.30,s*0.10,s*0.36); ctx.fillRect(s*0.42,-s*0.30,s*0.10,s*0.36);
        ctx.fillRect(-s*0.52,s*0.02,s*0.10,s*0.30); ctx.fillRect(s*0.42,s*0.02,s*0.10,s*0.30);
        ctx.fillStyle = '#2a0f16';
        ctx.beginPath(); ctx.moveTo(-s*0.56,-s*0.34); ctx.lineTo(-s*0.44,-s*0.46); ctx.lineTo(-s*0.28,-s*0.46); ctx.lineTo(-s*0.16,-s*0.34); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(s*0.16,-s*0.34); ctx.lineTo(s*0.28,-s*0.46); ctx.lineTo(s*0.44,-s*0.46); ctx.lineTo(s*0.56,-s*0.34); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-s*0.56,s*0.00); ctx.lineTo(-s*0.44,-s*0.10); ctx.lineTo(-s*0.28,-s*0.10); ctx.lineTo(-s*0.16,s*0.00); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(s*0.16,s*0.00); ctx.lineTo(s*0.28,-s*0.10); ctx.lineTo(s*0.44,-s*0.10); ctx.lineTo(s*0.56,s*0.00); ctx.closePath(); ctx.fill();
        // —— 底层巨型装甲（八边形）——
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.58,-s*0.28); ctx.lineTo(-s*0.42,-s*0.50); ctx.lineTo(s*0.42,-s*0.50); ctx.lineTo(s*0.58,-s*0.28); ctx.lineTo(s*0.58,s*0.28); ctx.lineTo(s*0.42,s*0.50); ctx.lineTo(-s*0.42,s*0.50); ctx.lineTo(-s*0.58,s*0.28); ctx.closePath(); ctx.fill();
        // —— 第二层主装甲（梯形渐变）——
        const g = ctx.createLinearGradient(0,-s*0.5,0,s*0.5);
        g.addColorStop(0,col); g.addColorStop(0.4,'#1a0a10'); g.addColorStop(1,col);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-s*0.52,-s*0.24); ctx.lineTo(-s*0.38,-s*0.42); ctx.lineTo(s*0.38,-s*0.42); ctx.lineTo(s*0.52,-s*0.24); ctx.lineTo(s*0.52,s*0.24); ctx.lineTo(s*0.38,s*0.42); ctx.lineTo(-s*0.38,s*0.42); ctx.lineTo(-s*0.52,s*0.24); ctx.closePath(); ctx.fill();
        // —— 第三层六边形塔楼 ——
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.34,-s*0.18); ctx.lineTo(-s*0.18,-s*0.34); ctx.lineTo(s*0.18,-s*0.34); ctx.lineTo(s*0.34,-s*0.18); ctx.lineTo(s*0.34,s*0.18); ctx.lineTo(s*0.18,s*0.34); ctx.lineTo(-s*0.18,s*0.34); ctx.lineTo(-s*0.34,s*0.18); ctx.closePath(); ctx.fill();
        // —— 塔楼内层六角甲板 ——
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(-s*0.24,-s*0.12); ctx.lineTo(0,-s*0.24); ctx.lineTo(s*0.24,-s*0.12); ctx.lineTo(s*0.24,s*0.12); ctx.lineTo(0,s*0.24); ctx.lineTo(-s*0.24,s*0.12); ctx.closePath(); ctx.fill();
        // —— 旋转装甲环 ×2 ——
        ctx.strokeStyle = 'rgba(255,120,140,.7)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0,0,s*0.42,t*0.0012,t*0.0012+TAU*0.82); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,200,210,.4)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0,0,s*0.31,-t*0.0018,-t*0.0018+TAU*0.72); ctx.stroke();
        // —— 装甲铆钉 ——
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        for (const p of [[-0.40,-0.26],[0.40,-0.26],[-0.40,0.26],[0.40,0.26],[-0.30,-0.02],[0.30,0.02]]) { ctx.beginPath(); ctx.arc(p[0]*s,p[1]*s,s*0.032,0,TAU); ctx.fill(); }
        // —— 裂隙核心（双层脉动 + 六角框 + 十字裂隙）——
        const pl = 0.5 + 0.5 * Math.sin(t * 0.008);
        ctx.fillStyle = 'rgba(255,90,140,' + (0.45 + 0.35 * pl) + ')'; ctx.beginPath(); ctx.arc(0,0,s*0.16,0,TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,150,170,.6)'; ctx.lineWidth = 2;
        ctx.beginPath(); for (let i=0;i<6;i++){ const a=i/6*TAU, x=Math.cos(a)*s*0.24, y=Math.sin(a)*s*0.24; if(i===0)ctx.moveTo(x,y); else ctx.lineTo(x,y); } ctx.closePath(); ctx.stroke();
        ctx.fillStyle = '#ffe6ee'; ctx.shadowColor = '#ff2b4a'; ctx.shadowBlur = 22; ctx.beginPath(); ctx.arc(0,0,s*0.08,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,230,238,' + (0.5 + 0.4 * pl) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-s*0.05,0); ctx.lineTo(s*0.05,0); ctx.moveTo(0,-s*0.05); ctx.lineTo(0,s*0.05); ctx.stroke();
        // —— 双巨炮（上/下）+ 炮口能量 ——
        ctx.fillStyle = '#2a0c14';
        ctx.fillRect(s*0.24,-s*0.34,s*0.46,s*0.15); ctx.fillRect(s*0.24,s*0.19,s*0.46,s*0.15);
        ctx.fillStyle = col; ctx.fillRect(s*0.24,-s*0.34,s*0.46,s*0.06); ctx.fillRect(s*0.24,s*0.19,s*0.46,s*0.06);
        ctx.fillStyle = '#ffb3c2';
        ctx.beginPath(); ctx.arc(s*0.70,-s*0.265,s*0.06,0,TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(s*0.70,s*0.265,s*0.06,0,TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,80,120,' + (0.4 + 0.5 * pl) + ')';
        ctx.beginPath(); ctx.arc(s*0.72,-s*0.265,s*0.10 + pl*s*0.04,0,TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(s*0.72,s*0.265,s*0.10 + pl*s*0.04,0,TAU); ctx.fill();
        // —— 顶部尖刺 ×3 ——
        ctx.fillStyle = '#3a0f18';
        ctx.beginPath(); ctx.moveTo(-s*0.34,-s*0.34); ctx.lineTo(-s*0.20,-s*0.56); ctx.lineTo(-s*0.06,-s*0.34); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-s*0.04,-s*0.28); ctx.lineTo(s*0.06,-s*0.52); ctx.lineTo(s*0.16,-s*0.28); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(s*0.20,-s*0.34); ctx.lineTo(s*0.32,-s*0.55); ctx.lineTo(s*0.44,-s*0.34); ctx.closePath(); ctx.fill();
        // —— 侧面推进器（火焰喷口）——
        ctx.fillStyle = '#20060c'; ctx.fillRect(-s*0.60,-s*0.10,s*0.16,s*0.20);
        ctx.fillStyle = 'rgba(255,120,60,' + (0.6 + 0.4 * Math.sin(t * 0.03)) + ')'; ctx.fillRect(-s*0.60,-s*0.06,s*0.10,s*0.12);
        break;
      }
      case 'mortar': {
        // 星陨迫击坦：矮胖底盘 + 上扬迫击炮管 + 折叠支架
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.48,-s*0.20); ctx.lineTo(-s*0.32,-s*0.40); ctx.lineTo(s*0.34,-s*0.40); ctx.lineTo(s*0.46,-s*0.18); ctx.lineTo(s*0.46,s*0.34); ctx.lineTo(-s*0.48,s*0.34); ctx.closePath(); ctx.fill();
        const gm = ctx.createLinearGradient(0,-s*0.4,0,s*0.4);
        gm.addColorStop(0,col); gm.addColorStop(0.55,'#3a2c12'); gm.addColorStop(1,col);
        ctx.fillStyle = gm;
        ctx.beginPath(); ctx.moveTo(-s*0.42,-s*0.16); ctx.lineTo(-s*0.28,-s*0.34); ctx.lineTo(s*0.30,-s*0.34); ctx.lineTo(s*0.40,-s*0.14); ctx.lineTo(s*0.40,s*0.28); ctx.lineTo(-s*0.42,s*0.28); ctx.closePath(); ctx.fill();
        // 迫击炮管（斜指右上）
        ctx.save(); ctx.rotate(-0.55);
        ctx.fillStyle = '#20242c'; ctx.fillRect(-s*0.05,-s*0.62,s*0.16,s*0.52);
        ctx.fillStyle = col; ctx.fillRect(-s*0.05,-s*0.62,s*0.16,s*0.08);
        ctx.fillStyle = 'rgba(255,190,110,.9)'; ctx.beginPath(); ctx.arc(s*0.03,-s*0.60,s*0.06,0,TAU); ctx.fill();
        ctx.restore();
        // 履带
        ctx.fillStyle = '#141310';
        ctx.fillRect(-s*0.46,s*0.30,s*0.90,s*0.12);
        ctx.fillStyle = col;
        for (let i = 0; i < 5; i++) ctx.fillRect(-s*0.42 + i*s*0.18, s*0.33, s*0.10, s*0.06);
        break;
      }
      case 'lancer': {
        // 折跃穿刺者：细长狙击体 + 双叉炮架 + 青色能量节
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.5,-s*0.26); ctx.lineTo(s*0.20,-s*0.30); ctx.lineTo(s*0.30,0); ctx.lineTo(s*0.20,s*0.30); ctx.lineTo(-s*0.5,s*0.26); ctx.closePath(); ctx.fill();
        const gl = ctx.createLinearGradient(0,-s*0.3,0,s*0.3);
        gl.addColorStop(0,col); gl.addColorStop(0.5,'#0d2a26'); gl.addColorStop(1,col);
        ctx.fillStyle = gl;
        ctx.beginPath(); ctx.moveTo(-s*0.44,-s*0.20); ctx.lineTo(s*0.16,-s*0.24); ctx.lineTo(s*0.24,0); ctx.lineTo(s*0.16,s*0.24); ctx.lineTo(-s*0.44,s*0.20); ctx.closePath(); ctx.fill();
        // 双叉炮架
        ctx.fillStyle = '#101c1a';
        ctx.fillRect(s*0.16,-s*0.22,s*0.40,s*0.09);
        ctx.fillRect(s*0.16,s*0.13,s*0.40,s*0.09);
        ctx.fillStyle = col;
        ctx.fillRect(s*0.16,-s*0.22,s*0.40,s*0.03);
        ctx.fillRect(s*0.16,s*0.13,s*0.40,s*0.03);
        // 充能：架设时炮口发亮
        const chg = e.state === 'charging' ? (1 - Math.max(0, e.stateTimer) / 2) : 0;
        ctx.fillStyle = 'rgba(120,255,230,' + (0.25 + 0.75 * chg) + ')';
        ctx.shadowColor = col; ctx.shadowBlur = 10 + 18 * chg;
        ctx.beginPath(); ctx.arc(s*0.56,-s*0.175,s*0.05 + chg * s*0.05,0,TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(s*0.56,s*0.175,s*0.05 + chg * s*0.05,0,TAU); ctx.fill();
        ctx.shadowBlur = 0;
        break;
      }
      case 'weaver': {
        // 裂网织网者：六足节肢 + 中央丝囊 + 环形织网
        ctx.strokeStyle = dark(col); ctx.lineWidth = 3; ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU + performance.now() * 0.001;
          ctx.beginPath(); ctx.moveTo(0,0);
          ctx.lineTo(Math.cos(a) * s * 0.52, Math.sin(a) * s * 0.52);
          ctx.stroke();
        }
        ctx.lineCap = 'butt';
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.arc(0,0,s*0.34,0,TAU); ctx.fill();
        const gw = ctx.createRadialGradient(0,0,0,0,0,s*0.30);
        gw.addColorStop(0,'#e8d9ff'); gw.addColorStop(0.5,col); gw.addColorStop(1,'#2a1240');
        ctx.fillStyle = gw;
        ctx.beginPath(); ctx.arc(0,0,s*0.28,0,TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(200,160,255,.75)'; ctx.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.arc(0,0,s*(0.12 + i*0.08),0,TAU); ctx.stroke();
        }
        ctx.fillStyle = '#f2e6ff'; ctx.beginPath(); ctx.arc(0,0,s*0.07,0,TAU); ctx.fill();
        break;
      }
      case 'beacon': {
        // 裂隙信标：三角基座 + 悬浮裂隙核心 + 旋转光环
        const t2 = performance.now();
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s*0.44,s*0.42); ctx.lineTo(0,s*0.10); ctx.lineTo(s*0.44,s*0.42); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#1a1236';
        ctx.beginPath(); ctx.moveTo(-s*0.34,s*0.38); ctx.lineTo(0,s*0.14); ctx.lineTo(s*0.34,s*0.38); ctx.closePath(); ctx.fill();
        // 悬浮核心
        const fy = -s*0.16 + Math.sin(t2 * 0.003) * s*0.05;
        ctx.fillStyle = 'rgba(140,110,255,' + (0.35 + 0.25 * Math.sin(t2 * 0.004)) + ')';
        ctx.beginPath(); ctx.arc(0,fy,s*0.24,0,TAU); ctx.fill();
        ctx.fillStyle = '#e9e2ff'; ctx.shadowColor = col; ctx.shadowBlur = 18;
        ctx.beginPath(); ctx.arc(0,fy,s*0.09,0,TAU); ctx.fill(); ctx.shadowBlur = 0;
        // 旋转光环
        ctx.strokeStyle = 'rgba(180,150,255,.8)'; ctx.lineWidth = 2;
        ctx.save(); ctx.translate(0,fy); ctx.rotate(t2*0.0016);
        ctx.beginPath(); ctx.ellipse(0,0,s*0.32,s*0.12,0,0,TAU); ctx.stroke();
        ctx.rotate(Math.PI/2);
        ctx.beginPath(); ctx.ellipse(0,0,s*0.32,s*0.12,0,0,TAU); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'splitter': {
        // 分裂孢子：圆鼓囊体 + 内部孢子颗粒（微微脉动）
        const t3 = performance.now() * 0.002;
        const pl = 1 + Math.sin(t3) * 0.04;
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.5 * pl, s * 0.46 * pl, 0, 0, TAU); ctx.fill();
        const gs = ctx.createRadialGradient(-s * 0.12, -s * 0.14, 0, 0, 0, s * 0.5);
        gs.addColorStop(0, '#e6ffd0'); gs.addColorStop(.55, col); gs.addColorStop(1, '#2f4a1c');
        ctx.fillStyle = gs;
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.44 * pl, s * 0.4 * pl, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(60,110,30,.85)';
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU + t3 * 0.4;
          ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.24, Math.sin(a) * s * 0.2, s * 0.06, 0, TAU); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(230,255,208,.55)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.44, s * 0.4, 0, 0, TAU); ctx.stroke();
        break;
      }
      case 'halo': {
        // 虚空光环使：悬浮金核 + 双层旋转光环
        const th = performance.now() * 0.0018;
        const fy2 = Math.sin(th * 1.6) * s * 0.06;
        ctx.fillStyle = 'rgba(255,209,102,.16)';
        ctx.beginPath(); ctx.arc(0, fy2, s * 0.46, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,214,130,.75)'; ctx.lineWidth = 2.5;
        ctx.save(); ctx.translate(0, fy2); ctx.rotate(th);
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.46, s * 0.17, 0, 0, TAU); ctx.stroke();
        ctx.rotate(Math.PI / 2);
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.46, s * 0.17, 0, 0, TAU); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.arc(0, fy2, s * 0.24, 0, TAU); ctx.fill();
        const gh = ctx.createRadialGradient(0, fy2 - s * 0.06, 0, 0, fy2, s * 0.24);
        gh.addColorStop(0, '#fff6dc'); gh.addColorStop(.6, col); gh.addColorStop(1, '#5a4310');
        ctx.fillStyle = gh;
        ctx.beginPath(); ctx.arc(0, fy2, s * 0.2, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff8e6'; ctx.shadowColor = col; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.arc(0, fy2, s * 0.07, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
        break;
      }
      case 'ripper': {
        // 回旋刃者：细长青色机体 + 两侧刃弧
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s * 0.44, -s * 0.18); ctx.lineTo(s * 0.34, -s * 0.26); ctx.lineTo(s * 0.46, 0); ctx.lineTo(s * 0.34, s * 0.26); ctx.lineTo(-s * 0.44, s * 0.18); ctx.closePath(); ctx.fill();
        const gr = ctx.createLinearGradient(0, -s * 0.3, 0, s * 0.3);
        gr.addColorStop(0, col); gr.addColorStop(.5, '#0f2a35'); gr.addColorStop(1, col);
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.moveTo(-s * 0.38, -s * 0.12); ctx.lineTo(s * 0.3, -s * 0.2); ctx.lineTo(s * 0.38, 0); ctx.lineTo(s * 0.3, s * 0.2); ctx.lineTo(-s * 0.38, s * 0.12); ctx.closePath(); ctx.fill();
        // 刃弧
        ctx.strokeStyle = 'rgba(150,240,255,.85)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(-s * 0.05, 0, s * 0.5, -1.1, 1.1); ctx.stroke();
        ctx.beginPath(); ctx.arc(-s * 0.05, 0, s * 0.5, Math.PI - 1.1, Math.PI + 1.1); ctx.stroke();
        ctx.fillStyle = '#d7fbff'; ctx.shadowColor = col; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(0, 0, s * 0.08, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
        break;
      }
      case 'sieger': {
        // 星核屠夫：厚重红色撞角 + 前置钻头
        ctx.fillStyle = dark(col);
        ctx.beginPath(); ctx.moveTo(-s * 0.48, -s * 0.34); ctx.lineTo(s * 0.2, -s * 0.3); ctx.lineTo(s * 0.42, 0); ctx.lineTo(s * 0.2, s * 0.3); ctx.lineTo(-s * 0.48, s * 0.34); ctx.closePath(); ctx.fill();
        const gz = ctx.createLinearGradient(0, -s * 0.34, 0, s * 0.34);
        gz.addColorStop(0, col); gz.addColorStop(.5, '#3a1212'); gz.addColorStop(1, col);
        ctx.fillStyle = gz;
        ctx.beginPath(); ctx.moveTo(-s * 0.42, -s * 0.26); ctx.lineTo(s * 0.16, -s * 0.24); ctx.lineTo(s * 0.34, 0); ctx.lineTo(s * 0.16, s * 0.24); ctx.lineTo(-s * 0.42, s * 0.26); ctx.closePath(); ctx.fill();
        // 前置钻头
        ctx.fillStyle = '#e8e2df';
        ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 0.12); ctx.lineTo(s * 0.56, 0); ctx.lineTo(s * 0.34, s * 0.12); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,120,120,.8)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 0.06); ctx.lineTo(s * 0.5, 0); ctx.moveTo(s * 0.34, s * 0.06); ctx.lineTo(s * 0.5, 0); ctx.stroke();
        // 尾部推进
        ctx.fillStyle = 'rgba(255,110,90,' + (0.5 + 0.4 * Math.sin(performance.now() * 0.02)) + ')';
        ctx.fillRect(-s * 0.52, -s * 0.1, s * 0.1, s * 0.2);
        // 星核锁定眼
        ctx.fillStyle = '#ffd6d6'; ctx.shadowColor = '#ff3b3b'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.arc(s * 0.06, 0, s * 0.09, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
        break;
      }
      default: {
        // 兜底：标准方块（不应触发）
        ctx.fillStyle = dark(col); ctx.fillRect(-s*0.42,-s*0.42,s*0.84,s*0.84);
        ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-s*0.38,-s*0.38,s*0.76,s*0.76,4); ctx.fill();
        break;
      }
    }
  },

  // 泰坦八向激光绘制：预警=闪烁红色虚线沿8向延伸；激活=8道旋转渐变光束（白核→红→淡出）
  drawTitanLaser(ctx, e) {
    const L = e.laser;
    const x = e.cx, y = e.cy;
    const now = performance.now() / 1000;
    if (!L.active) {
      const blink = (Math.sin(now * 18) > 0);
      ctx.save();
      ctx.strokeStyle = blink ? 'rgba(255,60,90,.95)' : 'rgba(255,60,90,.3)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      for (let i = 0; i < 8; i++) {
        const a = L.base + i / 8 * TAU;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * e.w * 0.7, y + Math.sin(a) * e.w * 0.7);
        ctx.lineTo(x + Math.cos(a) * this.W * 1.6, y + Math.sin(a) * this.W * 1.6);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = L.base + i / 8 * TAU + L.baseRot;
      const ex = x + Math.cos(a) * this.W * 1.6, ey = y + Math.sin(a) * this.W * 1.6;
      const grad = ctx.createLinearGradient(x, y, ex, ey);
      grad.addColorStop(0, 'rgba(255,255,255,.95)');
      grad.addColorStop(0.12, 'rgba(255,80,120,.9)');
      grad.addColorStop(0.55, 'rgba(200,30,70,.45)');
      grad.addColorStop(1, 'rgba(150,20,50,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = TILE * 0.5;
      ctx.shadowColor = '#ff3d5e';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * e.w * 0.7, y + Math.sin(a) * e.w * 0.7);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * e.w * 0.7, y + Math.sin(a) * e.w * 0.7);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();
  },

  // 泰坦红预警冲撞：冲撞进行中持续绘制即将冲撞区域的红色预警（半透明红色通道 + 脉冲边框 + 方向箭头）
  drawTitanChargeWarn(ctx, e) {
    const c = e.charge;
    const now = performance.now() / 1000;
    const halfW = e.w * 0.55;
    const len = Math.min(TILE * 9, this.W);
    const a = 0.28 + 0.18 * Math.sin(now * 22);
    ctx.save();
    // 预警通道固定在冲撞起点（sx,sy），Boss冲出去后通道原地保留，不再跟着Boss移动
    ctx.translate(c.sx !== undefined ? c.sx : e.cx, c.sy !== undefined ? c.sy : e.cy);
    ctx.rotate(c.ang);
    // 半透明红色通道（即将冲撞的区域）
    ctx.fillStyle = 'rgba(255,40,70,' + a.toFixed(3) + ')';
    ctx.beginPath();
    ctx.rect(-halfW, -halfW, len, halfW * 2);
    ctx.fill();
    // 脉冲红色边框
    ctx.strokeStyle = 'rgba(255,60,90,' + (0.7 + 0.3 * Math.sin(now * 22)).toFixed(3) + ')';
    ctx.lineWidth = 3;
    ctx.strokeRect(-halfW, -halfW, len, halfW * 2);
    // 冲撞方向箭头
    ctx.fillStyle = 'rgba(255,120,140,.9)';
    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(len - TILE * 0.6, -TILE * 0.5);
    ctx.lineTo(len - TILE * 0.6, TILE * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  // ============ 小Boss / 大Boss 专属造型 ============
  // 设计语言：暗铁重甲 + 发光裂隙缝 + 各兵种独有轮廓（塔 / 镖 / 冲锤车 / 环核堡垒）

  // 集群督军：指挥尖塔 —— 六边基座 + 逐层收窄塔身 + 顶端信号环 + 环绕召唤球
  drawOverseerModel(ctx, e, dark) {
    const s = e.w, t = performance.now(), col = e.color;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.004);
    // 基座
    ctx.fillStyle = '#2a1626';
    this._poly(ctx, s * 0.52, 6, 0);
    ctx.fill();
    ctx.fillStyle = '#1a0e18';
    this._poly(ctx, s * 0.44, 6, Math.PI / 6);
    ctx.fill();
    // 逐层塔身（三层）
    const tiers = [[0.36, 0.16], [0.27, 0.10], [0.19, 0.08]];
    for (let i = 0; i < tiers.length; i++) {
      const r = s * tiers[i][0], hgt = s * tiers[i][1];
      const y = -hgt * i * 0.9;
      const g = ctx.createLinearGradient(0, y - hgt, 0, y);
      g.addColorStop(0, col); g.addColorStop(0.55, '#241018'); g.addColorStop(1, '#3a1a2a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-r, y); ctx.lineTo(-r * 0.7, y - hgt);
      ctx.lineTo(r * 0.7, y - hgt); ctx.lineTo(r, y);
      ctx.closePath(); ctx.fill();
      // 竖向导光条
      ctx.fillStyle = 'rgba(255,160,210,' + (0.35 + 0.3 * pulse) + ')';
      ctx.fillRect(-s * 0.02, y - hgt * 0.8, s * 0.04, hgt * 0.6);
    }
    // 顶端信号环（旋转椭圆）+ 天线
    ctx.save();
    ctx.translate(0, -s * 0.42);
    ctx.rotate(t * 0.0012);
    ctx.strokeStyle = 'rgba(255,170,215,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.1, 0, 0, TAU); ctx.stroke();
    ctx.rotate(Math.PI / 2);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.1, 0, 0, TAU); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,200,230,.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -s * 0.44); ctx.lineTo(0, -s * 0.6); ctx.stroke();
    ctx.fillStyle = '#fff0f8'; ctx.shadowColor = col; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(0, -s * 0.62, s * 0.04 + pulse * s * 0.012, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    // 环绕召唤球 ×3
    for (let i = 0; i < 3; i++) {
      const a = t * 0.0022 + i * TAU / 3;
      const ox = Math.cos(a) * s * 0.46, oy = Math.sin(a) * s * 0.18 - s * 0.1;
      ctx.fillStyle = 'rgba(255,142,203,' + (0.5 + 0.3 * Math.sin(t * 0.006 + i)) + ')';
      ctx.beginPath(); ctx.arc(ox, oy, s * 0.05, 0, TAU); ctx.fill();
    }
    // 核心眼
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -s * 0.12, s * 0.045, 0, TAU); ctx.fill();
  },

  // 次元先锋：折跃飞镖 —— 不对称尖锐主体 + 相位刃 + 残影条带
  drawPhantomModel(ctx, e, dark) {
    const s = e.w, t = performance.now(), col = e.color;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.005);
    // 残影（后方两条渐隐条带）
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-s * 0.5, -s * 0.1); ctx.lineTo(-s * 0.78, 0); ctx.lineTo(-s * 0.5, s * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    // 主体：右侧尖头、左侧开口的镖形
    const g = ctx.createLinearGradient(-s * 0.5, 0, s * 0.6, 0);
    g.addColorStop(0, '#1a1436'); g.addColorStop(0.5, col); g.addColorStop(1, '#efe9ff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-s * 0.44, -s * 0.34);
    ctx.lineTo(s * 0.10, -s * 0.16);
    ctx.lineTo(s * 0.58, 0);
    ctx.lineTo(s * 0.10, s * 0.16);
    ctx.lineTo(-s * 0.44, s * 0.34);
    ctx.lineTo(-s * 0.24, 0);
    ctx.closePath(); ctx.fill();
    // 相位刃（上下两片，反向）
    ctx.strokeStyle = 'rgba(190,180,255,.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.3); ctx.lineTo(s * 0.36, -s * 0.44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.1, s * 0.3); ctx.lineTo(s * 0.36, s * 0.44); ctx.stroke();
    // 折跃裂纹
    ctx.strokeStyle = 'rgba(230,225,255,' + (0.5 + 0.4 * pulse) + ')'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, -s * 0.08); ctx.lineTo(-s * 0.06, 0); ctx.lineTo(s * 0.14, -s * 0.05); ctx.lineTo(s * 0.3, 0.02);
    ctx.stroke();
    // 核心单眼
    ctx.fillStyle = '#fff'; ctx.shadowColor = col; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(s * 0.06, 0, s * 0.055, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
  },

  // 四重冲锤：撞锤重车 —— 前铲 + 四根活塞锤 + 双排气
  drawRaiderModel(ctx, e, dark) {
    const s = e.w, t = performance.now(), col = e.color;
    const punch = Math.max(0, Math.sin(t * 0.01)) * s * 0.03;
    // 车体楔形
    const g = ctx.createLinearGradient(-s * 0.5, 0, s * 0.5, 0);
    g.addColorStop(0, '#2a1408'); g.addColorStop(0.6, col); g.addColorStop(1, '#ffd2a8');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-s * 0.5, -s * 0.42);
    ctx.lineTo(s * 0.18, -s * 0.36);
    ctx.lineTo(s * 0.30, -s * 0.18);
    ctx.lineTo(s * 0.30, s * 0.18);
    ctx.lineTo(s * 0.18, s * 0.36);
    ctx.lineTo(-s * 0.5, s * 0.42);
    ctx.closePath(); ctx.fill();
    // 前铲（亮钢）
    ctx.fillStyle = '#e9e2da';
    ctx.beginPath();
    ctx.moveTo(s * 0.18, -s * 0.32); ctx.lineTo(s * 0.44 + punch, -s * 0.24);
    ctx.lineTo(s * 0.44 + punch, s * 0.24); ctx.lineTo(s * 0.18, s * 0.32);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,180,110,.9)'; ctx.lineWidth = 1.5; ctx.stroke();
    // 四根活塞锤
    for (let i = 0; i < 4; i++) {
      const y = -s * 0.27 + i * s * 0.18;
      const ext = punch + Math.sin(t * 0.02 + i * 0.8) * s * 0.012;
      ctx.fillStyle = '#3a2418';
      ctx.fillRect(s * 0.06, y - s * 0.035, s * 0.2, s * 0.07);
      ctx.fillStyle = '#ffb347';
      ctx.beginPath(); ctx.arc(s * 0.28 + ext, y, s * 0.055, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff3d0';
      ctx.beginPath(); ctx.arc(s * 0.28 + ext, y, s * 0.024, 0, TAU); ctx.fill();
    }
    // 尾部排气（两股热流）
    for (let i = 0; i < 2; i++) {
      const yy = i ? s * 0.2 : -s * 0.2;
      ctx.fillStyle = 'rgba(255,120,50,' + (0.45 + 0.35 * Math.sin(t * 0.03 + i)) + ')';
      ctx.beginPath();
      ctx.moveTo(-s * 0.5, yy - s * 0.06); ctx.lineTo(-s * 0.66, yy);
      ctx.lineTo(-s * 0.5, yy + s * 0.06); ctx.closePath(); ctx.fill();
    }
    // 装甲铆钉线
    ctx.strokeStyle = 'rgba(255,220,190,.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-s * 0.3, -s * 0.3); ctx.lineTo(-s * 0.3, s * 0.3); ctx.stroke();
  },

  // 裂隙泰坦：环核堡垒 —— 六块浮游碎甲 + 八边重甲 + 发光裂缝 + 双巨炮 + 白热核心
  drawTitanModel(ctx, e, dark) {
    const s = e.w, t = performance.now(), col = e.color;
    const pl = 0.5 + 0.5 * Math.sin(t * 0.0035);
    // —— 外圈浮游碎甲（6 块三角，反向缓慢绕行）——
    for (let i = 0; i < 6; i++) {
      const a = -t * 0.00042 + i * TAU / 6;
      const r = s * 0.62;
      const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.86;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = 'rgba(38,14,22,.92)';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.11); ctx.lineTo(s * 0.085, s * 0.06); ctx.lineTo(-s * 0.085, s * 0.06);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,110,140,' + (0.35 + 0.35 * pl) + ')'; ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
    // —— 主体：八边形重甲 + 内六边 ——
    const g = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
    g.addColorStop(0, '#41131c'); g.addColorStop(0.45, col); g.addColorStop(1, '#2a0c12');
    ctx.fillStyle = g;
    this._poly(ctx, s * 0.52, 8, Math.PI / 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,130,160,.55)'; ctx.lineWidth = 2;
    this._poly(ctx, s * 0.52, 8, Math.PI / 8);
    ctx.stroke();
    // 内层六边甲
    ctx.fillStyle = '#1c0910';
    this._poly(ctx, s * 0.36, 6, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,150,175,.35)'; ctx.lineWidth = 1.2;
    this._poly(ctx, s * 0.36, 6, 0);
    ctx.stroke();
    // —— 发光裂缝（三条折线）——
    ctx.save();
    ctx.strokeStyle = 'rgba(255,120,150,' + (0.55 + 0.4 * pl) + ')';
    ctx.shadowColor = '#ff2b4a'; ctx.shadowBlur = 14; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-s * 0.34, -s * 0.16); ctx.lineTo(-s * 0.12, -s * 0.02); ctx.lineTo(-s * 0.2, s * 0.16);
    ctx.moveTo(s * 0.12, -s * 0.3); ctx.lineTo(s * 0.24, -s * 0.08);
    ctx.moveTo(s * 0.18, s * 0.14); ctx.lineTo(s * 0.3, s * 0.26);
    ctx.stroke();
    ctx.restore();
    // —— 白热核心（三层环 + 瞳孔）——
    ctx.fillStyle = 'rgba(255,90,120,' + (0.25 + 0.2 * pl) + ')';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,180,200,.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.15, 0, TAU); ctx.stroke();
    ctx.save(); ctx.rotate(t * 0.0016);
    ctx.strokeStyle = 'rgba(255,210,225,.75)'; ctx.lineWidth = 1.2;
    this._poly(ctx, s * 0.11, 3, 0); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#fff5f8'; ctx.shadowColor = '#ff3355'; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.055 + pl * s * 0.01, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    // —— 双巨炮（前向上下两门，炮口充能）——
    for (let i = 0; i < 2; i++) {
      const yy = i ? s * 0.27 : -s * 0.27;
      ctx.fillStyle = '#2a0c14';
      ctx.fillRect(s * 0.2, yy - s * 0.075, s * 0.36, s * 0.15);
      ctx.fillStyle = col;
      ctx.fillRect(s * 0.2, yy - s * 0.075, s * 0.36, s * 0.05);
      ctx.fillStyle = 'rgba(255,200,215,' + (0.6 + 0.4 * pl) + ')';
      ctx.beginPath(); ctx.arc(s * 0.58, yy, s * 0.055, 0, TAU); ctx.fill();
    }
    // —— 尾部推进（双喷口）——
    for (let i = 0; i < 2; i++) {
      const yy = i ? s * 0.18 : -s * 0.18;
      ctx.fillStyle = 'rgba(255,110,70,' + (0.4 + 0.35 * Math.sin(t * 0.02 + i * 1.5)) + ')';
      ctx.beginPath();
      ctx.moveTo(-s * 0.5, yy - s * 0.07); ctx.lineTo(-s * 0.68, yy);
      ctx.lineTo(-s * 0.5, yy + s * 0.07); ctx.closePath(); ctx.fill();
    }
  },

  // 正多边形路径（模型绘制公用）
  _poly(ctx, r, n, rot = 0) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + i / n * TAU;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  },

  drawEnemy(ctx, e) {
    if (e.def && e.def.elite && e.alive) {
      const t2 = performance.now() * 0.002;
      // 旋转的红色高危光环 + 地面警示圈
      ctx.save();
      ctx.translate(e.cx, e.cy);
      ctx.rotate(t2);
      ctx.strokeStyle = 'rgba(255,70,90,.85)'; ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(0, 0, e.w * 0.78, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,140,120,.35)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, 0, e.w * 0.95, 0, TAU); ctx.stroke();
      ctx.rotate(-t2 * 2);
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * TAU;
        ctx.fillStyle = 'rgba(255,90,110,' + (0.5 + 0.4 * Math.sin(t2 * 3 + i)) + ')';
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * e.w * 0.78, Math.sin(a) * e.w * 0.78);
        ctx.lineTo(Math.cos(a + 0.18) * e.w * 0.62, Math.sin(a + 0.18) * e.w * 0.62);
        ctx.lineTo(Math.cos(a - 0.18) * e.w * 0.62, Math.sin(a - 0.18) * e.w * 0.62);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // 小Boss死亡：绘制5s死亡爆炸动画，替代常规模型
    if (e.bossDeath) { this.drawBossDeath(ctx, e); return; }
    ctx.save();
    const blink = e.blinkAnim;
    if (blink) {
      // 闪现补帧：沿途多个残影 + 主模型按插值位置绘制（起终点为实体中心）
      const prog = Math.min(blink.t / blink.dur, 1);
      for (let k = 0; k < 5; k++) {
        const p = (k + 1) / 6;
        ctx.save();
        ctx.translate(lerp(blink.fromX, blink.toX, p), lerp(blink.fromY, blink.toY, p));
        ctx.rotate(e.aim);
        ctx.globalAlpha = 0.3 * (1 - p) + 0.05;
        this.drawEnemyModel(ctx, e);
        ctx.restore();
      }
      ctx.translate(lerp(blink.fromX, blink.toX, prog), lerp(blink.fromY, blink.toY, prog));
    } else {
      ctx.translate(e.cx, e.cy);
    }
    ctx.rotate(e.aim);
    ctx.globalAlpha = e.alpha;
    const col = e.color;
    const s = e.w;
    // 模型：按兵种/Boss 拼装多几何体（不再使用统一方块）
    this.drawEnemyModel(ctx, e);
    // 受击闪白
    if (e.flash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // 泰坦八向激光：预警红线 / 激活光束
    if (e.type === 'titan' && e.laser) this.drawTitanLaser(ctx, e);
    // 泰坦红预警冲撞：冲撞进行中持续绘制即将冲撞区域的红色预警
    if (e.type === 'titan' && e.charge) this.drawTitanChargeWarn(ctx, e);
    // 狙击者预瞄线
    if (e.type === 'sniper' && e.state === 'aim' && e.aimX !== undefined) {
      ctx.strokeStyle = 'rgba(255,90,208,.6)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(e.cx, e.cy); ctx.lineTo(e.aimX, e.aimY); ctx.stroke();
      ctx.setLineDash([]);
      // 计时
      ctx.fillStyle = '#ff5ad0'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign='center';
      ctx.fillText(e.stateTimer.toFixed(1), (e.cx+e.aimX)/2, (e.cy+e.aimY)/2 - 8);
    }
    // 嘲讽文本
    if (e.taunt) {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
      const ty = e.cy - e.h/2 - 14;
      ctx.strokeText(e.taunt, e.cx, ty); ctx.fillText(e.taunt, e.cx, ty);
    }
    // 小Boss：已移除出场锁血护盾，无护盾圈与锁血倒计时绘制
    // 眩晕符号：3颗旋转五角星围绕Boss头部旋转 + 剩余秒数（被脉冲释放阻断冲撞后10s）
    if (e.stunT > 0) {
      const t = performance.now() * 0.004;
      const cy = e.cy - e.h / 2 - 30;
      for (let i = 0; i < 3; i++) {
        const a = t + i / 3 * TAU;
        const sx = e.cx + Math.cos(a) * e.w * 0.55;
        const sy = cy + Math.sin(performance.now() * 0.01 + i) * 8;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(t * 2 + i);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 === 0 ? 8 : 3.5;
          const ang = k / 10 * TAU - Math.PI / 2;
          const px = Math.cos(ang) * r, py = Math.sin(ang) * r;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,230,109,.95)';
        ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1.5;
        ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      const stxt = '眩晕 ' + Math.ceil(e.stunT) + 's';
      ctx.save();
      ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 3;
      ctx.strokeText(stxt, e.cx, cy + 22); ctx.fillText(stxt, e.cx, cy + 22);
      ctx.restore();
    }
    // 小Boss蓄力特效
    if (e.state === 'charging') {
      const cols = e.type === 'overseer' ? '#ff8ecb' : '#8a7bff';
      ctx.strokeStyle = cols; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.cx, e.cy, e.w*0.7 + Math.sin(performance.now()*0.02)*6, 0, TAU); ctx.stroke();
    }
    // 奔袭泰坦-四重冲锤：四重连环冲蓄力预警（橙红冲锋光效）
    if (e.type === 'raider' && e.state === 'warn') {
      const a = 0.45 + 0.4 * Math.abs(Math.sin(performance.now() * 0.03));
      ctx.strokeStyle = 'rgba(255,122,60,' + a + ')'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(e.cx, e.cy, e.w * 0.75, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,180,90,' + (a * 0.5) + ')'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(e.cx, e.cy, e.w * 1.0, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,122,60,' + (a * 0.2) + ')';
      ctx.beginPath(); ctx.arc(e.cx, e.cy, e.w * 0.75, 0, TAU); ctx.fill();
    }
    // 血条（非满血时；高危精英常驻显示并带"高危"标签）
    const elite = e.def && e.def.elite;
    if (e.hp < e.maxHp || elite) {
      const bw = Math.max(e.w, elite ? 56 : 0); const x = e.cx - bw / 2, y = e.cy - e.h / 2 - (elite ? 16 : 10);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x, y, bw, elite ? 7 : 5);
      ctx.fillStyle = elite ? '#ff3b5c' : '#ff5a7a';
      ctx.fillRect(x, y, bw * clamp(e.hp / e.maxHp, 0, 1), elite ? 7 : 5);
      if (elite) {
        ctx.strokeStyle = 'rgba(255,120,140,.8)'; ctx.lineWidth = 1;
        ctx.strokeRect(x - 0.5, y - 0.5, bw + 1, 8);
        ctx.font = 'bold 10px "Noto Sans SC",sans-serif';
        ctx.fillStyle = 'rgba(255,190,200,.95)';
        ctx.textAlign = 'center';
        ctx.fillText('高危 · 星核屠夫 ' + Math.max(0, Math.ceil(e.hp)) + '/' + e.maxHp, e.cx, y - 4);
        ctx.textAlign = 'left';
      }
    }
    // Boss专用大血条（HUD）
  },

  // ---------- 输入绑定 ----------
  pointer: { x: 0, y: 0, active: false },
  touchMode: false,
  bindInput() {
    // 确保 iframe / 页面获得键盘焦点
    const focusWin = () => { try { window.focus(); } catch (e) {} };
    window.addEventListener('pointerdown', focusWin);
    document.addEventListener('pointerdown', focusWin);
    try { document.body.setAttribute('tabindex', '0'); document.body.focus(); } catch (e) {}

    // keyCode 兜底：规避中文输入法下 ev.key 变成 'Process' 导致 WASD 失效的问题
    const KC = { 87:'w',65:'a',83:'s',68:'d',37:'arrowleft',38:'arrowup',39:'arrowright',40:'arrowdown',74:'j',75:'k',49:'1',50:'2',51:'3',52:'4',53:'5',54:'6',80:'p',27:'escape' };
    const keyName = (ev) => {
      const k = (ev.key || '').toLowerCase();
      if (k && k.length === 1) return k;
      return KC[ev.keyCode || ev.which] || k;
    };
    const kd = (ev) => {
      focusWin();
      const k = keyName(ev);
      this.keys[k] = true;
      if (k === 'j') this.useSkill('dash');
      else if (k === 'k') this.useSkill('pulse');
      else if (k === '1') this.useSkill('pierce');
      else if (k === '2') this.useSkill('blast');
      else if (k === '3') this.useSkill('homing');
      else if (k === '4') this.useSkill('rapid');
      else if (k === '5') this.useSkill('nano');
      else if (k === '6') this.useSkill('shield');
      else if (k === 'p') this.togglePause();
      else if (k === 'escape') { if (this.state === 'playing') this.togglePause(); }
      if (k === 'w' || k === 'a' || k === 's' || k === 'd' || k.indexOf('arrow') === 0) ev.preventDefault();
    };
    const ku = (ev) => { this.keys[keyName(ev)] = false; };
    window.addEventListener('keydown', kd, { passive: false });
    window.addEventListener('keyup', ku);

    // 鼠标
    window.addEventListener('mousemove', (ev) => {
      this.pointer.x = ev.clientX; this.pointer.y = ev.clientY;
      this.pointer.active = true;
      this.input.mouseMovedAt = performance.now();
    });
    this.canvas.addEventListener('mousedown', () => {
      this.pointer.active = true;
      // 鼠标蓄力炮：按住左键开始蓄力（松开发射贯穿炮）
      if (!this.touchMode && this.state === 'playing' && !this.paused) {
        this.charge.on = true; this.charge.t = 0;
      }
    });
    window.addEventListener('mouseup', () => {
      if (this.charge && this.charge.on) {
        const t = this.charge.t;
        this.charge.on = false; this.charge.t = 0;
        if (t >= 0.5 && this.state === 'playing' && !this.paused) this.fireChargeShot(t);
      }
      this.pointer.active = false;
    });
    window.addEventListener('blur', () => { this.pointer.active = false; this.keys = {}; if (this.charge) this.charge.on = false; });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing' && !this.paused) this.togglePause();
    });

    // 设备自动检测：手机/平板用触控摇杆，电脑端用 WASD + 鼠标，二者彻底分隔
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const smallScreen = window.innerWidth < 900;
    this.touchMode = coarse || (smallScreen && 'ontouchstart' in window);
    if (this.touchMode) {
      document.getElementById('touch-ui').classList.add('on');
      document.getElementById('keyhint').style.display = 'none';
      document.getElementById('skillbar').style.display = 'none';   // 触控端隐藏桌面技能栏，避免与触控技能栏重复显示
    }
    this.setupTouchUI();
  },

  // 桌面端鼠标移动即持续攻击
  get desktopFiring() {
    if (this.touchMode) return false;
    return this.pointer.active;
  },

  setupTouchUI() {
    const ui = document.getElementById('touch-ui');
    const joyMove = document.getElementById('joy-move');
    const joyShoot = document.getElementById('joy-shoot');
    const knobMove = document.getElementById('knob-move');
    const knobShoot = document.getElementById('knob-shoot');
    if (!ui || !joyMove || !joyShoot) return;
    if (this._touchBound) return;
    this._touchBound = true;

    // 动态摇杆：左半屏任意位置按住即生成移动摇杆，右半屏任意位置按住生成瞄准摇杆。
    // 好处是不用低头找固定圆盘，拇指落在哪，摇杆就在哪 —— 这是手机手感的关键。
    const mk = (cls) => { const d = document.createElement('div'); d.className = 'touch-zone ' + cls; ui.appendChild(d); return d; };
    const zL = mk('zone-left'), zR = mk('zone-right');

    const R = 62;                 // 摇杆最大行程（逻辑像素）
    const DEAD_MOVE = 0.10, DEAD_AIM = 0.12;
    const JOY = 140;              // 与 CSS 中 .joy 尺寸一致

    const placeJoy = (joy, x, y) => {
      joy.style.left = (x - JOY / 2) + 'px';
      joy.style.top = (y - JOY / 2) + 'px';
      joy.style.right = 'auto'; joy.style.bottom = 'auto';
      joy.classList.add('is-active');
    };
    const homeJoy = (joy, knob) => {
      joy.classList.remove('is-active');
      joy.style.left = ''; joy.style.top = ''; joy.style.right = ''; joy.style.bottom = '';
      knob.style.transform = 'translate(-50%,-50%)';
    };
    const driveKnob = (knob, dx, dy) => {
      const d = Math.hypot(dx, dy);
      const r = Math.min(d, R);
      const a = Math.atan2(dy, dx);
      knob.style.transform = 'translate(calc(-50% + ' + Math.cos(a) * r + 'px), calc(-50% + ' + Math.sin(a) * r + 'px))';
      return d;
    };

    let moveId = null, aimId = null;
    let mo = { x: 0, y: 0 };
    let ao = { x: 0, y: 0, t: 0, dist: 0 };

    // —— 左：移动 ——
    zL.addEventListener('touchstart', (ev) => {
      ev.preventDefault();
      if (moveId !== null) return;
      const t = ev.changedTouches[0];
      moveId = t.identifier; mo = { x: t.clientX, y: t.clientY };
      placeJoy(joyMove, t.clientX, t.clientY);
      this.touch.move = { active: true, id: moveId, dx: 0, dy: 0 };
    }, { passive: false });
    zL.addEventListener('touchmove', (ev) => {
      ev.preventDefault();
      for (const t of ev.changedTouches) {
        if (t.identifier !== moveId) continue;
        const dx = t.clientX - mo.x, dy = t.clientY - mo.y;
        const d = driveKnob(knobMove, dx, dy);
        const mag = Math.min(d, R) / R;
        const a = Math.atan2(dy, dx);
        const on = mag > DEAD_MOVE;
        this.touch.move = { active: on, id: moveId, dx: on ? Math.cos(a) * mag : 0, dy: on ? Math.sin(a) * mag : 0 };
      }
    }, { passive: false });
    const endMove = (ev) => {
      for (const t of ev.changedTouches) {
        if (t.identifier !== moveId) continue;
        moveId = null;
        this.touch.move = { active: false, id: null, dx: 0, dy: 0 };
        homeJoy(joyMove, knobMove);
      }
    };
    zL.addEventListener('touchend', (ev) => { ev.preventDefault(); endMove(ev); }, { passive: false });
    zL.addEventListener('touchcancel', (ev) => { ev.preventDefault(); endMove(ev); }, { passive: false });

    // —— 右：瞄准 / 持续开火（轻点 = 朝点击位置打一发） ——
    zR.addEventListener('touchstart', (ev) => {
      ev.preventDefault();
      if (aimId !== null) return;
      const t = ev.changedTouches[0];
      aimId = t.identifier; ao = { x: t.clientX, y: t.clientY, t: performance.now(), dist: 0 };
      placeJoy(joyShoot, t.clientX, t.clientY);
      this.touch.shoot = { active: false, id: aimId, dx: 0, dy: 0 };
    }, { passive: false });
    zR.addEventListener('touchmove', (ev) => {
      ev.preventDefault();
      for (const t of ev.changedTouches) {
        if (t.identifier !== aimId) continue;
        const dx = t.clientX - ao.x, dy = t.clientY - ao.y;
        const d = driveKnob(knobShoot, dx, dy);
        ao.dist = Math.max(ao.dist, d);
        const mag = Math.min(d, R) / R;
        const a = Math.atan2(dy, dx);
        const on = mag > DEAD_AIM;
        this.touch.shoot = { active: on, id: aimId, dx: on ? Math.cos(a) * mag : 0, dy: on ? Math.sin(a) * mag : 0 };
      }
    }, { passive: false });
    const endAim = (ev) => {
      for (const t of ev.changedTouches) {
        if (t.identifier !== aimId) continue;
        aimId = null;
        const wasTap = (performance.now() - ao.t) < 220 && ao.dist < 16;
        this.touch.shoot = { active: false, id: null, dx: 0, dy: 0 };
        homeJoy(joyShoot, knobShoot);
        // 轻点：朝该点方向补一发，解决"点了没反应"的手感问题
        if (wasTap && this.state === 'playing' && this.player && this.player.alive) {
          const wx = this.camera.x + t.clientX, wy = this.camera.y + t.clientY;
          const ang = Math.atan2(wy - this.player.cy, wx - this.player.cx);
          this.player.aim = ang; this.player.turret = ang;
          this.playerShoot(ang);
        }
      }
    };
    zR.addEventListener('touchend', (ev) => { ev.preventDefault(); endAim(ev); }, { passive: false });
    zR.addEventListener('touchcancel', (ev) => { ev.preventDefault(); endAim(ev); }, { passive: false });

    // —— 触控蓄力炮按钮：按住蓄力、松开发射（补齐手机端缺失的蓄力开火） ——
    const chargeBtn = document.getElementById('t-charge');
    if (chargeBtn) {
      const cstart = (ev) => {
        ev.preventDefault();
        if (this.state !== 'playing' || this.paused || !this.player || !this.player.alive) return;
        this.charge.on = true; this.charge.t = 0;
        chargeBtn.classList.add('on');
      };
      const cend = (ev) => {
        ev.preventDefault();
        if (!this.charge || !this.charge.on) return;
        const held = this.charge.t;
        this.charge.on = false; this.charge.t = 0;
        chargeBtn.classList.remove('on'); chargeBtn.classList.remove('full');
        chargeBtn.style.setProperty('--p', 0);
        if (held >= 0.5 && this.state === 'playing' && !this.paused) this.fireChargeShot(held);
      };
      chargeBtn.addEventListener('touchstart', cstart, { passive: false });
      chargeBtn.addEventListener('touchend', cend, { passive: false });
      chargeBtn.addEventListener('touchcancel', cend, { passive: false });
      // 桌面/触屏笔兜底
      chargeBtn.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') cstart(e); });
      chargeBtn.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') cend(e); });
    }

    // —— 横屏引导 ——
    const rhSkip = document.getElementById('rh-skip');
    if (rhSkip) rhSkip.addEventListener('click', () => {
      this._rotateSkip = true;
      // 记住用户选择：以后不再弹横屏提示（想恢复可清 localStorage 的存档）
      try { Save.data.rotateSkip = true; Save.save(); } catch (e) {}
      this.updateOrientationGate();
    });
    this.updateOrientationGate();
    window.addEventListener('orientationchange', () => { setTimeout(() => { this.resize(); this.updateOrientationGate(); }, 260); });
    window.addEventListener('resize', () => this.updateOrientationGate());
  },

  // 手机竖屏提示横过来：菜单和战斗中都会提示（首次进入时提示一次）
  // 用户点「继续竖屏」后写入存档 rotateSkip，之后永久尊重选择，不再打扰
  updateOrientationGate() {
    if (!this.touchMode) { document.body.classList.remove('rotate-needed'); return; }
    const portrait = window.innerHeight > window.innerWidth;
    const skipped = this._rotateSkip || !!(Save.data && Save.data.rotateSkip);
    const st = this.state;
    const gateStates = st === 'menu' || st === 'playing' || st === 'story' || st === 'win' || st === 'lose' || st === 'endless';
    const need = portrait && !skipped && gateStates;
    document.body.classList.toggle('rotate-needed', need);
    if (!portrait) this._rotateSkip = false;   // 已经横过来，清掉本次会话的临时跳过
  },

  // ---------- UI 绑定 ----------
  bindUI() {
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.addEventListener('click', () => {
        AudioMgr.init(); AudioMgr.enabled = true; AudioMgr.play('main');
        const target = btn.getAttribute('data-nav');
        if (target === 'levelselect') this.openLevelSelect();
        else if (target === 'skills') this.openSkills();
        else if (target === 'enemies') this.openEnemies();
        else if (target === 'help') this.showHelp();
        else if (target === 'credit') this.show('credit');
        else if (target === 'menu') this.goMenu();
      });
    });
    // 主菜单圆形按钮：操作教程 / 作者声明
    document.getElementById('menu-help').addEventListener('click', () => { this.firstTimeHelp = false; this.showHelp(); });
    document.getElementById('menu-credit').addEventListener('click', () => this.show('credit'));
    // 主菜单「横屏提示」：一键切换 首次提示 / 不再提示（尊重用户选择，写入存档）
    const menuDisplay = document.getElementById('menu-display');
    if (menuDisplay) menuDisplay.addEventListener('click', () => {
      Save.data.rotateSkip = !Save.data.rotateSkip;
      Save.save();
      this._rotateSkip = Save.data.rotateSkip;
      this.updateDisplaySetting();
      this.updateOrientationGate();
    });
    // 主菜单快速体验按钮：跳过剧情直达第5关（BOSS）/ 第6关（无尽），音乐随关卡自动对应
    document.querySelectorAll('[data-quick]').forEach(btn => {
      btn.addEventListener('click', () => {
        AudioMgr.init(); AudioMgr.enabled = true;
        this.quickPlay = true;   // 满配：解锁全部技能 + 二代机型，且新敌人重新播报
        const id = parseInt(btn.getAttribute('data-quick'), 10);
        this.startLevel(id);
        this.beginCombat();
      });
    });
    // 作者声明首次进入确认：先看世界观概述，点击"好的"再看操作教程
    document.getElementById('author-ok').addEventListener('click', () => {
      try { localStorage.setItem('kjh_author_seen_v1', '1'); } catch (e) {}
      this.state = 'lore';
      this.show('lore');
    });
    // 世界观概述确认：进入操作教程
    document.getElementById('lore-ok').addEventListener('click', () => {
      this.firstTimeHelp = true;
      this.showHelp();
    });
    // 首次进入教程完成：播放入场跃迁动画，随后正式进入主菜单
    document.getElementById('help-start').addEventListener('click', () => {
      this.firstTimeHelp = false;
      this.startMenuEnter();
    });
    // 剧情开始
    document.getElementById('story-start').addEventListener('click', () => {
      AudioMgr.init(); AudioMgr.enabled = true;
      this.beginCombat();
    });
    // 新敌人播报确认（基础兵种首次出现暂停，确认后继续）
    document.getElementById('newenemy-confirm').addEventListener('click', () => {
      document.getElementById('screen-newenemy').classList.add('hidden');
      this.paused = false;
      this._touchLive = null; this.updateTouchLive();
    });
    // 暂停：HUD按钮 / 遮罩内继续 / 返回主菜单
    document.getElementById('hud-pause').addEventListener('click', () => this.togglePause());
    document.getElementById('pause-resume').addEventListener('click', () => this.togglePause());
    document.getElementById('pause-menu').addEventListener('click', () => {
      this.paused = false; this.hidePauseOverlay(); this.goMenu();
    });
    // 过关
    document.getElementById('win-next').addEventListener('click', () => {
      if (this.level.id + 1 <= 6) this.transitionToLevel(this.level.id + 1);
      else this.goMenu();
    });
    document.getElementById('win-menu').addEventListener('click', () => this.goMenu());
    document.getElementById('lose-retry').addEventListener('click', () => this.startLevel(this.level.id));
    document.getElementById('lose-menu').addEventListener('click', () => this.goMenu());
    document.getElementById('endless-retry').addEventListener('click', () => this.startLevel(6));
    document.getElementById('endless-menu').addEventListener('click', () => this.goMenu());
  },

  // ---------- 关卡选择 ----------
  openLevelSelect() {
    const list = document.getElementById('level-list');
    list.innerHTML = '';
    this.updateMenuStats();
    for (let id = 1; id <= 6; id++) {
      const lv = LEVELS[id];
      const unlocked = id <= Save.data.unlocked;
      const cleared = Save.data.completed >= id;
      const div = document.createElement('div');
      div.className = 'level-item' + (unlocked ? '' : ' locked') + (cleared ? ' done' : '');
      const name = id === 6 ? '混沌深空 · 无尽' : lv.name;
      const status = cleared ? 'CLEARED' : unlocked ? 'AVAILABLE' : 'LOCKED';
      div.innerHTML = '<div class="no">' + String(id).padStart(2, '0') + '</div>' +
        '<div class="info"><div class="nm">' + name + '<span class="level-status">' + status + '</span></div>' +
        '<div class="goal">' + (unlocked ? lv.goal : '档案未解锁 · 先完成前一段防线') + '</div></div>' +
        (unlocked ? '<div class="flag">' + (cleared ? '✓' : '▸') + '</div>' : '');
      if (unlocked) div.addEventListener('click', () => this.startLevel(id));
      list.appendChild(div);
    }
    this.show('levelselect');
  },

  // ---------- 技能/坦克图鉴 ----------
  openSkills() {
    const sc = document.getElementById('skill-cards');
    sc.innerHTML = '';
    // 冲刺肘击：单独列出的特殊技能（键位 J）
    const dash = SKILLS['dash'];
    const dUnlocked = Save.data.completed >= dash.unlockAt;
    const dCard = document.createElement('div');
    dCard.className = 'card special' + (dUnlocked ? '' : ' locked');
    dCard.innerHTML = '<h3>' + dash.icon + ' ' + (dUnlocked ? dash.name : '？？？') + '</h3>' +
      '<span class="tag">按键 ' + dash.key + '</span>' +
      '<span class="tag">' + (dUnlocked ? '已解锁' : '通关第' + dash.unlockAt + '关解锁') + '</span>' +
      '<p class="lore">' + (dUnlocked ? dash.desc : '尚未解锁') + '</p>';
    sc.appendChild(dCard);
    // 脉冲释放：与冲刺肘击同一栏目（特殊技能，键位 K）
    const pulse = SKILLS['pulse'];
    const pUnlocked = Save.data.completed >= pulse.unlockAt;
    const pCard = document.createElement('div');
    pCard.className = 'card special' + (pUnlocked ? '' : ' locked');
    pCard.innerHTML = '<h3>' + pulse.icon + ' ' + (pUnlocked ? pulse.name : '？？？') + '</h3>' +
      '<span class="tag">按键 ' + pulse.key + '</span>' +
      '<span class="tag">' + (pUnlocked ? '已解锁' : '通关第' + pulse.unlockAt + '关解锁') + '</span>' +
      '<p class="lore">' + (pUnlocked ? pulse.desc : '尚未解锁') + '</p>';
    sc.appendChild(pCard);
    // 纳米重构 / 星盾：同样单独列出的特殊技能（键位 5/6）
    for (const nid of ['nano', 'shield']) {
      const ns = SKILLS[nid];
      const nUnlocked = Save.data.completed >= ns.unlockAt;
      const nCard = document.createElement('div');
      nCard.className = 'card special' + (nUnlocked ? '' : ' locked');
      nCard.innerHTML = '<h3>' + ns.icon + ' ' + (nUnlocked ? ns.name : '？？？') + '</h3>' +
        '<span class="tag">按键 ' + ns.key + '</span>' +
        '<span class="tag">' + (nUnlocked ? '已解锁' : '通关第' + ns.unlockAt + '关解锁') + '</span>' +
        '<p class="lore">' + (nUnlocked ? ns.desc : '尚未解锁') + '</p>';
      sc.appendChild(nCard);
    }
    // 四个数字技能（1/2/3/4）
    for (const id of SKILL_ORDER) {
      const s = SKILLS[id];
      const unlocked = this.skillUnlocked(id);
      const div = document.createElement('div');
      div.className = 'card' + (unlocked ? '' : ' locked');
      div.innerHTML = '<h3>' + s.icon + ' ' + (unlocked ? s.name : '？？？') + '</h3>' +
        '<span class="tag">按键 ' + s.key + '</span>' +
        (s.unlockAt > 0 ? '<span class="tag">' + (unlocked ? '已解锁' : '通关第' + s.unlockAt + '关解锁') + '</span>' : '') +
        '<p class="lore">' + (unlocked ? s.desc : '尚未解锁') + '</p>';
      sc.appendChild(div);
    }
    const tc = document.getElementById('tank-cards');
    tc.innerHTML = '';
    for (const id of ['mk1', 'mk2']) {
      const t = TANKS[id];
      const unlocked = Save.data.completed >= t.unlockAt;
      const div = document.createElement('div');
      div.className = 'card' + (unlocked ? '' : ' locked');
      div.innerHTML = '<h3>🛡 ' + (unlocked ? t.name : '？？？') + '</h3>' +
        (unlocked ? '<span class="tag">生命 ' + t.hp + '</span>' : '') +
        (t.unlockAt > 0 ? '<span class="tag">' + (unlocked ? '已解锁' : '通关第' + t.unlockAt + '关解锁') + '</span>' : '') +
        '<p class="lore">' + (unlocked ? t.desc : '尚未解锁') + '</p>';
      tc.appendChild(div);
    }
    this.show('skills');
  },

  // ---------- 敌人图鉴 ----------
  openEnemies() {
    const ec = document.getElementById('enemy-cards');
    ec.innerHTML = '';
    for (const id of ENEMY_ORDER) {
      const d = ENEMY_TYPES[id];
      const met = !!Save.data.encountered[id];
      const div = document.createElement('div');
      div.className = 'card' + (met ? '' : ' locked');
      div.innerHTML = '<h3>' + (met ? d.name : '尚未遇到') + '</h3>' +
        (met ? '<span class="tag">生命 ' + d.hp + '</span>' + (d.boss ? '<span class="tag">高危</span>' : '') : '') +
        '<p class="lore">' + (met ? d.desc : '？？？ 遭遇该敌人后才会解锁记录') + '</p>';
      ec.appendChild(div);
    }
    this.show('enemies');
  },

  // ---------- HUD ----------
  setupSkillbar() {
    const bar = document.getElementById('skillbar');
    const tbar = document.getElementById('t-skillbar');
    bar.innerHTML = ''; tbar.innerHTML = '';
    const cell = (id, forTouch) => {
      const s = SKILLS[id];
      const unlocked = this.skillUnlocked(id);
      const el = document.createElement('div');
      el.className = (forTouch ? 'sk' : 'skill-cell') + (unlocked ? '' : ' locked');
      el.id = (forTouch ? 'tsk-' : 'sk-') + id;
      el.innerHTML = '<span class="' + (forTouch ? '' : 'k') + '">' + (forTouch ? '' : (s.hotkey ? s.hotkey : s.key)) + '</span><span class="ico">' + s.icon + '</span><span class="nm">' + s.name + '</span><span class="cdt"></span><div class="cd"></div>';
      if (forTouch) {
        el.addEventListener('touchstart', (ev) => { ev.preventDefault(); this.useSkill(id); }, { passive: false });
      }
      return el;
    };
    for (const id of SKILL_BAR_ORDER) { bar.appendChild(cell(id, false)); tbar.appendChild(cell(id, true)); }
  },

  setupKeyhint() {
    const el = document.getElementById('keyhint');
    el.innerHTML = '移动 <b>WASD</b> · 瞄准 / 开火 <b>MOUSE</b><br>' +
      '冲刺 <b>J</b> · 脉冲 <b>K</b> · 穿透 <b>1</b> · 爆炸 <b>2</b> · 追踪 <b>3</b> · 速射 <b>4</b><br>' +
      '纳米 <b>5</b> · 星盾 <b>6</b> · 暂停 <b>P</b>';
  },

  updateHUD() {
    if (this.state !== 'playing') return;
    const p = this.player;
    const meter = (cur, max, cls) => {
      const r = clamp(cur / Math.max(1, max), 0, 1) * 100;
      return '<div class="meter"><i style="width:' + r + '%;' + (cls || '') + '"></i></div>';
    };

    // 星核 / 装甲：两枚主要状态胶囊
    const coreEl = document.getElementById('hud-core');
    if (this.core) {
      coreEl.style.display = '';
      coreEl.innerHTML = '<span>星核 / CORE</span><b>' + max(0, Math.ceil(this.core.hp)) + ' / ' + this.core.maxHp + '</b>' + meter(this.core.hp, this.core.maxHp);
    } else coreEl.style.display = 'none';
    const tankName = p.tank === 'mk2' ? '星卫-MK2' : '星卫-MK1';
    document.getElementById('hud-player').innerHTML = '<span>' + tankName + ' / ARMOR</span><b>' + max(0, Math.ceil(p.hp)) + ' / ' + p.maxHp + '</b>' + meter(p.hp, p.maxHp);

    // 波次 / 计时
    const waveEl = document.getElementById('hud-wave');
    if (waveEl) {
      if (this.level.endless) waveEl.textContent = 'WAVE ' + String(this.endless.wave || 1).padStart(2, '0') + ' / ENDLESS';
      else waveEl.textContent = 'WAVE ' + String(Math.max(1, this.wave + 1)).padStart(2, '0') + ' / ' + String(this.level.waves.length).padStart(2, '0');
    }
    const timerEl = document.getElementById('hud-timer');
    if (this.timerMax > 0) { timerEl.classList.remove('hidden'); timerEl.innerHTML = '坚守 / HOLD <b>' + Math.ceil(this.timer) + 's</b>'; }
    else timerEl.classList.add('hidden');

    // Boss 大血条
    const bossEl = document.getElementById('hud-bosshp');
    if (this.boss && this.boss.alive) {
      bossEl.classList.remove('hidden');
      bossEl.innerHTML = '<span>裂隙泰坦 / TITAN</span><b>' + max(0, Math.ceil(this.boss.hp)) + ' / ' + this.boss.maxHp + '</b>' + meter(this.boss.hp, this.boss.maxHp).replace('class="meter"', 'class="meter"');
    } else bossEl.classList.add('hidden');

    // Buffs
    const buffEl = document.getElementById('hud-buffs');
    let buffHtml = '';
    if (p.buffs.shield > 0) buffHtml += '<div class="hud-chip">护盾 ' + p.buffs.shield.toFixed(0) + 's</div>';
    if (p.buffs.power > 0) buffHtml += '<div class="hud-chip">火力 +' + p.buffs.powerStack + '</div>';
    if (p.starShield && p.starShield.active) buffHtml += '<div class="hud-chip">星盾 ' + p.starShield.t.toFixed(0) + 's</div>';
    buffEl.innerHTML = buffHtml;

    // 技能冷却（脉冲释放显示充能次数）
    for (const id of SKILL_BAR_ORDER) {
      const s = SKILLS[id];
      const unlocked = this.skillUnlocked(id);
      let cd = clamp(this.cd[id] / s.cd, 0, 1);
      let ready = unlocked && this.cd[id] <= 0;
      const el = document.getElementById('sk-' + id);
      const tel = document.getElementById('tsk-' + id);
      if (id === 'pulse') {
        const ch = this.pulse ? this.pulse.charge : 0;
        ready = unlocked && ch > 0;
        cd = 1 - ch / 3;
        const nm = el ? el.querySelector('.nm') : null;
        if (nm) nm.textContent = s.name + ' ' + ch + '/3';
        const tnm = tel ? tel.querySelector('.nm') : null;
        if (tnm) tnm.textContent = s.name + ' ' + ch + '/3';
      }
      if (id === 'nano') {
        const ch = this.nano ? this.nano.charge : 0;
        ready = unlocked && ch > 0;
        cd = 1 - ch / 2;
        const nm = el ? el.querySelector('.nm') : null;
        if (nm) nm.textContent = s.name + ' ' + ch + '/2';
        const tnm = tel ? tel.querySelector('.nm') : null;
        if (tnm) tnm.textContent = s.name + ' ' + ch + '/2';
      }
      if (id === 'dash') {
        const ch = this.dash ? this.dash.charge : 0;
        ready = unlocked && ch > 0;
        cd = 1 - ch / 4;
        const nm = el ? el.querySelector('.nm') : null;
        if (nm) nm.textContent = s.name + ' ' + ch + '/4';
        const tnm = tel ? tel.querySelector('.nm') : null;
        if (tnm) tnm.textContent = s.name + ' ' + ch + '/4';
      }
      // 冷却倒计时文本（充能型技能不显示倒计时，名称已含充能数）
      let secs = '';
      if (id !== 'pulse' && id !== 'nano' && id !== 'dash') secs = this.cd[id] > 0 ? Math.ceil(this.cd[id]) + 's' : '';
      if (el) {
        el.classList.toggle('ready', ready);
        const cdEl = el.querySelector('.cd'); if (cdEl) cdEl.style.height = (cd * 100) + '%';
        const cdtEl = el.querySelector('.cdt'); if (cdtEl) cdtEl.textContent = secs;
      }
      if (tel) {
        tel.classList.toggle('ready', ready);
        const cdEl = tel.querySelector('.cd'); if (cdEl) cdEl.style.height = (cd * 100) + '%';
        const cdtEl = tel.querySelector('.cdt'); if (cdtEl) cdtEl.textContent = secs;
      }
    }
    // 进度条
    this.updateProgress();
  },

  updateProgress() {
    const fill = document.getElementById('progress-fill');
    const pct = document.getElementById('progress-pct');
    const nodes = document.getElementById('flag-nodes');
    const lv = this.level;
    if (lv.endless) {
      fill.style.width = '100%';
      nodes.innerHTML = '';
      if (pct) pct.textContent = '无尽';
      return;
    }
    const total = lv.waves.length;
    // 当前波次进度
    let done = this.wave;
    if (this.wave >= 0 && this.wave < total) {
      const w = lv.waves[this.wave];
      const aliveWave = this.enemies.filter(x => x.alive && !x.summoned).length;   // 召唤敌人不计入进度
      const killed = this.totalInWave - this.spawnQueue.length - aliveWave;
      done += clamp(killed / Math.max(1, w.list.length), 0, 1);
    }
    if (this.wave >= total) done = total;
    const ratio = clamp(done / total, 0, 1);
    fill.style.width = (ratio * 100) + '%';
    if (pct) pct.textContent = Math.round(ratio * 100) + '%';
    // 旗帜节点
    nodes.innerHTML = '';
    for (let i = 0; i < total; i++) {
      if (!lv.waves[i].flag) continue;
      const node = document.createElement('div');
      node.className = 'flag-node' + (this.wave > i ? ' reached' : '');
      node.style.left = ((i + 0.5) / total * 100) + '%';
      nodes.appendChild(node);
    }
  },
};

// roundRect polyfill
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(r, w/2, h/2);
    this.moveTo(x+r, y); this.arcTo(x+w, y, x+w, y+h, r); this.arcTo(x+w, y+h, x, y+h, r);
    this.arcTo(x, y+h, x, y, r); this.arcTo(x, y, x+w, y, r); this.closePath();
    return this;
  };
}

// —— 启动 ——
window.addEventListener('DOMContentLoaded', () => G.init());

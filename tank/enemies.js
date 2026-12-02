/* ===================== 敌人兵种与 Boss AI ===================== */

// 敌人基类
class Enemy {
  constructor(type, game) {
    const def = ENEMY_TYPES[type];
    this.type = type;
    this.def = def;
    this.game = game;
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.speed = def.speed;
    this.size = def.size;
    this.color = def.color;
    this.w = TILE * def.size;
    this.h = TILE * def.size;
    this.dir = (Math.random() * 4 | 0);          // 0上1右2下3左
    this.aim = this.dir * (Math.PI / 2);          // 面向角
    this.moveTimer = Math.random() * 2;
    this.shootTimer = 1 + Math.random() * 2;
    this.stuck = 0;
    this.stuckTime = 0;   // 短时卡死计时（触发随机转向）
    this.hardStuck = 0;   // 持续卡死计时（触发传送脱困）
    this.randomDir = 0;   // 卡死随机转向期间忽略目标锁定
    this.alive = true;
    this.deadTimer = 0;
    this.alpha = 1;
    this.flash = 0;          // 受击闪白
    this.taunt = null;       // 嘲讽文本
    this.tauntTimer = 0;
    this.slow = 0;           // 减速剩余秒
    this.stunT = 0;          // 眩晕剩余秒（被脉冲释放阻断冲撞后进入眩晕，无法行动）
    this.desiredDir = this.dir;
    this.state = 'idle';     // 特殊boss用
    this.stateTimer = 0;
    // 通用技能冷却
    this.cd = {};            
    this.spawn = true;
    this.born = performance.now();
    this.spawnPt = null;  // 出生锚点（产生点坐标），用于出生点拥挤撤离
    this.flee = 0;        // 正在撤离出生点（撤离优先于攻击）
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }

  setPos(px, py) {
    this.x = px - this.w / 2;
    this.y = py - this.h / 2;
  }

  // 被玩家子弹打中
  hit(dmg) {
    if (!this.alive) return;
    // 虚空光环使的减伤光环：3 格内友军每次受击 -1 伤害（至少 1），光环使本人不受益
    if (!this.haloGiver && this.haloUntil && this.haloUntil > performance.now()) {
      dmg = Math.max(1, dmg - 1);
    }
    // 高危精英（星核屠夫）：重装护甲，每次受击固定减免 1 点（至少吃 1 点）
    if (this.def && this.def.elite) dmg = Math.max(1, dmg - 1);
    this.hp -= dmg;
    this.flash = 0.12;
    // 锁血下限（仅泰坦过渡阶段 hpFloor=400，此期间无法被打到更低）
    if (this.hpFloor !== undefined && this.hp < this.hpFloor) this.hp = this.hpFloor;
    if (this.hp <= 0) this.die();
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    // 清理可能残留的机制状态，避免死亡后仍在驱动冲撞/激光/施法
    this.charge = null; this.fury = null; this.laser = null; this.blinkAnim = null;
    this.state = 'dead'; this.stateTimer = 0; this.hpFloor = undefined;
    // 小Boss 5s、最终Boss（泰坦）7s 死亡爆炸动画；基础兵种保持原有死亡表现
    if (this.def.boss) {
      this.deadTimer = this.type === 'titan' ? 7 : 5;
      this.game.startBossDeathAnim(this, this.deadTimer);
    } else {
      this.deadTimer = this.def.boss ? 2.5 : 1;
    }
    this.game.onEnemyKilled(this);
  }

  // 朝向某个点（四向取最近）
  facePoint(px, py) {
    if (this.randomDir > 0) return;  // 卡死随机转向期间不重新锁定，让敌人脱困
    const dx = px - this.cx, dy = py - this.cy;
    if (Math.abs(dx) > Math.abs(dy)) this.desiredDir = dx > 0 ? 1 : 3;
    else this.desiredDir = dy > 0 ? 2 : 0;
  }

  // 角度转向（丝滑）
  updateAim(dt) {
    const target = this.desiredDir * (Math.PI / 2);
    let d = target - this.aim;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.aim += d * Math.min(1, dt * 12);
  }

  // 移动（四向，碰撞检测）
  step(dt) {
    this.moveTimer -= dt;
    if (this.moveTimer > 0) return;
    if (this.randomDir > 0) this.randomDir -= dt;
    this.dir = this.desiredDir;
    const sp = this.speed * TILE * (this.slow > 0 ? 0.5 : 1);
    const vx = (this.dir === 1 ? 1 : this.dir === 3 ? -1 : 0) * sp * dt;
    const vy = (this.dir === 2 ? 1 : this.dir === 0 ? -1 : 0) * sp * dt;
    const moved = this.game.moveEntity(this, vx, vy, !!this.canPhase);
    if (!moved) {
      this.stuck++;
      this.stuckTime += dt;
      this.hardStuck += dt;
      // 裂隙泰坦：被墙体卡住（移动距离很小）时立即瞬移脱困，绝不长时间卡死（八向激光期间不闪现，避免打断激光）
      if (this.type === 'titan' && this.hardStuck > 0.6 && !(this.laser && this.laser.active) && this.game.titanBlink(this)) {
        this.hardStuck = 0; this.stuckTime = 0; this.randomDir = 0; this.desiredDir = 0;
        this.cd.warp = Math.min(this.cd.warp ?? 0, 3);   // 紧急脱困后短暂内冷却，可再次脱困
        return;
      }
      // 短时卡死：随机转向脱困
      if (this.stuckTime > 0.5) { this.desiredDir = Math.random() * 4 | 0; this.randomDir = 0.7; this.stuckTime = 0; }
      // 持续卡死：传送至产生点/空地，避免关卡无法推进
      if (this.hardStuck > 4) { this.game.relocateEnemy(this); this.hardStuck = 0; this.stuckTime = 0; }
    } else {
      this.stuck = 0;
      this.stuckTime = 0;
      this.hardStuck = 0;
    }
  }

  // 是否嵌入墙体内（用于穿墙后判定）
  insideWall() {
    const g = this.game;
    const c0 = Math.floor(this.x / TILE), r0 = Math.floor(this.y / TILE);
    const c1 = Math.floor((this.x + this.w) / TILE), r1 = Math.floor((this.y + this.h) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (g.map.solid(c, r)) return true;
    return false;
  }

  updateEnemy(dt) {
    if (!this.alive) { this.deadTimer -= dt; return false; }
    if (this.flash > 0) this.flash -= dt;
    // 平滑击退：按速度连续推退（而不是瞬移一格），撞墙即停
    if (this.knockT > 0) {
      this.knockT -= dt;
      const sp = TILE * this.knockSpeed * dt;
      const moved = this.game.moveEntity(this, this.knockVX * sp, this.knockVY * sp, false, true);
      if (!moved) this.knockT = 0;
      // 击退期间的拖影尘土
      if (Math.random() < 0.5) {
        this.game.particles.push({
          x: this.cx - this.knockVX * this.w * 0.3 + rand(-4, 4),
          y: this.cy - this.knockVY * this.h * 0.3 + rand(-4, 4),
          vx: -this.knockVX * rand(1, 3), vy: -this.knockVY * rand(1, 3),
          life: 0.32, max: 0.32, color: '#cfe9ff', size: rand(1.4, 2.8), type: 'spark'
        });
      }
    }
    if (this.tauntTimer > 0) { this.tauntTimer -= dt; if (this.tauntTimer <= 0) this.taunt = null; }
    if (this.slow > 0) this.slow -= dt;
    if (this.stunT > 0) this.stunT -= dt;
    return true;
  }
}

/* ---------------- AI：基础兵种 ---------------- */
function gruntUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  const core = g.core;
  // 目标选择：玩家与星核取更近者，始终锁定（移动欲望拉满）
  let target = null;
  if (p && p.alive) target = p;
  if (core && core.alive) {
    const dc = Math.hypot(core.cx - e.cx, core.cy - e.cy);
    const dp = target ? Math.hypot(target.cx - e.cx, target.cy - e.cy) : Infinity;
    if (dc < dp) target = core;
  }
  if (target) { if (e.randomDir <= 0) e.facePoint(target.cx, target.cy); }
  else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  const fleeing = g.enemyFleeCheck(e);   // 出生点拥挤：撤离优先于攻击
  e.updateAim(dt);
  e.step(dt);
  // 开火：精确瞄准目标，攻击频率大幅提升（撤离期间不开火）
  const d = g.diff || 1;
  e.shootTimer -= dt;
  if (e.shootTimer <= 0 && target && !fleeing) {
    const a = Math.atan2(target.cy - e.cy, target.cx - e.cx) + (Math.random() - 0.5) * 0.12;
    g.enemyShoot(e, a, 1, { speed: 6.2 });   // 子弹速度下调
    e.shootTimer = (0.62 + Math.random() * 0.52) / d;   // 射击频率下调
  }
}

function heavyUpdate(e, dt, g) { gruntUpdate(e, dt, g); }

function sniperUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  // 状态机：预瞄5s -> 射击 -> 游荡5s
  if (e.state === 'idle') {
    if (p && p.alive) { e.state = 'aim'; e.stateTimer = 3.4; e.aimX = p.cx; e.aimY = p.cy; }
    else e.state = 'wander'; e.stateTimer = 3.6;
  }
  // 方向切换计时器：仅在计时归零时重新随机选向，避免每帧抽搐乱转
  if (e.wanderT === undefined) e.wanderT = 0.5;
  e.wanderT -= dt;
  if (e.wanderT <= 0) {
    e.desiredDir = Math.random() * 8 | 0;
    e.wanderT = 0.55 + Math.random() * 0.6;
  }
  if (e.state === 'aim') {
    // 锁定玩家持续更新
    if (p && p.alive) { e.aimX = p.cx; e.aimY = p.cy; }
    e.stateTimer -= dt;
    const fleeing = g.enemyFleeCheck(e);   // 出生点拥挤：撤离优先于狙击
    e.updateAim(dt);
    e.step(dt);
    if (!fleeing && e.stateTimer <= 0) {
      // 发射穿透弹（子弹速度上调）
      const ang = p && p.alive ? Math.atan2(p.cy - e.cy, p.cx - e.cx) : e.aim;
      g.enemyShoot(e, ang, 3, { pierce: true, fromSniper: true, speed: 11 });
      e.state = 'wander'; e.stateTimer = 3.6;
    }
  } else if (e.state === 'wander') {
    e.stateTimer -= dt;
    g.enemyFleeCheck(e);
    e.updateAim(dt);
    e.step(dt);
    if (e.stateTimer <= 0) e.state = 'idle';
  }
}

function chargerUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  if (p && p.alive) {
    e.facePoint(p.cx, p.cy);
    // 出生点拥挤：撤离优先于冲撞
    if (g.enemyFleeCheck(e)) { e.updateAim(dt); e.step(dt); return; }
    const dx = p.cx - e.cx, dy = p.cy - e.cy;
    const L = Math.hypot(dx, dy) || 1;
    // 距离玩家很近时立即自爆：把玩家撞飞一大段（比玩家肘击的击退更远），并用橙红冲击特效区分
    if (L < TILE * 1.2) {
      g.damagePlayer(3, e);
      if (p.alive) {
        g.shovePlayer(p, dx / L, dy / L, TILE * 4.6, 0.34, '陨星冲锋者');
        g.shoveFx(p.cx, p.cy, dx / L, dy / L, 'enemy');
      }
      e.die();
      e.updateAim(dt);
      return;
    }
    // 直线冲撞，速度2倍
    const sp = e.speed * TILE * 2 * dt;
    const vx = dx / L * sp, vy = dy / L * sp;
    g.moveEntity(e, vx, vy, true, true);
    // 撞击玩家
    if (g.collide(e, p)) {
      g.damagePlayer(3, e);
      e.die();
    }
  }
  e.updateAim(dt);
}

function shifterUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  // 穿墙能力：初始有，7s冷却循环
  if (e.cd.shift === undefined) e.cd.shift = -2;   // 初始进入冷却，先游荡再获得
  e.cd.shift -= dt;
  if (e.cd.shift <= -7) { e.cd.shift = 7; }        // 获得穿墙能力（7s计时）
  e.canPhase = e.cd.shift > 0;
  let target = null;
  if (p && p.alive) target = p;
  const core = g.core;
  if (core && core.alive) {
    const dc = Math.hypot(core.cx - e.cx, core.cy - e.cy);
    const dp = target ? Math.hypot(target.cx - e.cx, target.cy - e.cy) : Infinity;
    if (dc < dp) target = core;
  }
  if (target) { if (e.randomDir <= 0) e.facePoint(target.cx, target.cy); }
  else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  const fleeing = g.enemyFleeCheck(e);   // 出生点拥挤：撤离优先于攻击
  e.updateAim(dt);
  e.step(dt);
  // 穿过墙后立即消失能力
  if (e.canPhase && e.insideWall()) e.cd.shift = -7;
  e.shootTimer -= dt;
  if (e.shootTimer <= 0 && target && !fleeing) {
    const a = (Math.random() < 0.03)
      ? Math.random() * TAU
      : Math.atan2(target.cy - e.cy, target.cx - e.cx) + (Math.random() - 0.5) * 0.1;
    g.enemyShoot(e, a, 1, { speed: 6.2 });   // 子弹速度下调
    e.shootTimer = (0.55 + Math.random() * 0.45) / (g.diff || 1);   // 射击频率下调
  }
}

/* ---------------- 基础兵种：焚毁轰炸坦 ---------------- */
function bomberUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  const core = g.core;
  let target = null;
  if (p && p.alive) target = p;
  if (core && core.alive) {
    const dc = Math.hypot(core.cx - e.cx, core.cy - e.cy);
    const dp = target ? Math.hypot(target.cx - e.cx, target.cy - e.cy) : Infinity;
    if (dc < dp) target = core;
  }
  if (target) { if (e.randomDir <= 0) e.facePoint(target.cx, target.cy); }
  else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  const fleeing = g.enemyFleeCheck(e);   // 出生点拥挤：撤离优先于攻击
  e.updateAim(dt);
  e.step(dt);
  // 发射慢速闪烁燃烧弹：命中实体/障碍后爆炸
  const d = g.diff || 1;
  e.shootTimer -= dt;
  if (e.shootTimer <= 0 && target && !fleeing) {
    const a = Math.atan2(target.cy - e.cy, target.cx - e.cx) + (Math.random() - 0.5) * 0.1;
    g.enemyShoot(e, a, 2, { bomb: true, speed: 4.2, color: '#ffb347', r: 4.5 });
    e.shootTimer = (0.9 + Math.random() * 0.5) / d;
  }
}

/* ---------------- 基础兵种：星陨迫击坦 ---------------- */
function mortarUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  const core = (g.core && g.core.alive) ? g.core : null;
  let target = (p && p.alive) ? p : core;
  if (target) {
    const d = Math.hypot(target.cx - e.cx, target.cy - e.cy);
    // 远程压制位：太近就后退，保持 5~9 格射距
    if (d < TILE * 5 && e.randomDir <= 0) {
      const ax = (e.cx - target.cx) / (d || 1), ay = (e.cy - target.cy) / (d || 1);
      e.desiredDir = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? 1 : 3) : (ay > 0 ? 2 : 0);
    } else if (d > TILE * 9 && e.randomDir <= 0) {
      e.facePoint(target.cx, target.cy);
    } else if (e.randomDir <= 0) {
      // 在射距内缓慢横向移动，避免站桩
      if (e.strafeT === undefined) e.strafeT = 0.6;
      e.strafeT -= dt;
      if (e.strafeT <= 0) { e.desiredDir = (e.desiredDir + (Math.random() < 0.5 ? 1 : 3)) % 4; e.strafeT = 1.2 + Math.random(); }
    }
  } else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  e.updateAim(dt);
  e.step(dt);
  const d2 = g.diff || 1;
  e.shootTimer -= dt;
  if (e.shootTimer <= 0 && target && !g.enemyFleeCheck(e)) {
    g.enemyMortar(e, target, 2);
    e.shootTimer = (3.6 + Math.random() * 1.6) / d2;
  }
}

/* ---------------- 基础兵种：折跃穿刺者 ---------------- */
function lancerUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  e.cd.fire = e.cd.fire ?? 2.4;
  e.cd.fire -= dt;
  if (e.state === 'charging') {
    // 架设蓄力：不移动，持续锁定玩家方向，2秒后发射高速穿甲弹
    e.stateTimer -= dt;
    if (p && p.alive) e.aim = Math.atan2(p.cy - e.cy, p.cx - e.cx);
    if (e.stateTimer <= 0) {
      if (p && p.alive) g.enemyShoot(e, e.aim, 2, { pierce: true, speed: 13, color: '#3fe3c8', r: 5 });
      e.state = 'idle';
      e.cd.fire = (3.4 + Math.random() * 1.2) / (g.diff || 1);
    }
    return;
  }
  if (p && p.alive) { if (e.randomDir <= 0) e.facePoint(p.cx, p.cy); }
  else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  e.updateAim(dt);
  e.step(dt);
  if (e.cd.fire <= 0 && p && p.alive && !g.enemyFleeCheck(e)) {
    e.state = 'charging'; e.stateTimer = 2;
  }
}

/* ---------------- 基础兵种：裂网织网者 ---------------- */
function weaverUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  const core = (g.core && g.core.alive) ? g.core : null;
  let target = (p && p.alive) ? p : core;
  if (target) { if (e.randomDir <= 0) e.facePoint(target.cx, target.cy); }
  else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  e.updateAim(dt);
  e.step(dt);
  e.shootTimer -= dt;
  if (e.shootTimer <= 0 && target && !g.enemyFleeCheck(e)) {
    g.enemyNet(e, target);
    e.shootTimer = (4.2 + Math.random() * 1.6) / (g.diff || 1);
  }
}

/* ---------------- 基础兵种：裂隙信标（不动的召唤装置） ---------------- */
function beaconUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  // 信标不移动、不射击，只持续从裂隙里拉兵；被摧毁前会一直增兵
  e.cd.summon = e.cd.summon ?? 6;
  e.cd.summon -= dt;
  if (e.cd.summon <= 0) {
    e.cd.summon = 8;
    if (g.enemies.filter(x => x.alive).length < 14) {
      g.spawnAround(e, 'grunt', 2);
      g.riftAt(e.cx, e.cy);
      g.banner('裂隙信标正在增兵！', 'small');
    }
  }
  e.aim += dt * 1.6;   // 缓慢旋转（纯视觉）
}


/* ---------------- 基础兵种：分裂孢子 ---------------- */
function splitterUpdate(e, dt, g) {
  // 移动比普通兵更慢，靠"死了分裂"施压，不开火
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  const core = (g.core && g.core.alive) ? g.core : null;
  let target = (p && p.alive) ? p : core;
  if (core && p && p.alive) {
    const dc = Math.hypot(core.cx - e.cx, core.cy - e.cy);
    const dp = Math.hypot(p.cx - e.cx, p.cy - e.cy);
    if (dc < dp) target = core;
  }
  if (target) { if (e.randomDir <= 0) e.facePoint(target.cx, target.cy); }
  else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  e.updateAim(dt);
  e.step(dt);
  // 贴脸啃咬：2 点伤害、0.85s 一次（旧版只有 1 点/1.2s，威胁太低）
  if (p && p.alive && (e.biteCd || 0) <= 0) {
    const contact = (e.w + p.w) * 0.5 + 10;   // 加一点容差：双方移动都会被实体阻挡，贴住时会停在恰好接触处
    if (Math.hypot(p.cx - e.cx, p.cy - e.cy) < contact) {
      e.biteCd = 0.85;
      g.damagePlayer(2, e);
      g.hitFx(p.cx, p.cy, '#9be56f');
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * TAU;
        g.particles.push({ x: p.cx, y: p.cy, vx: Math.cos(a) * rand(1, 2.4), vy: Math.sin(a) * rand(1, 2.4), life: 0.3, max: 0.3, color: '#b6ff8a', size: rand(1.5, 3), type: 'spark' });
      }
    }
  }
  if (e.biteCd > 0) e.biteCd -= dt;
  // 移动时掉落孢子微尘，视觉上更"活"
  if (Math.random() < dt * 10) {
    g.particles.push({ x: e.cx + rand(-e.w * 0.3, e.w * 0.3), y: e.cy + rand(-e.h * 0.3, e.h * 0.3), vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), life: 0.6, max: 0.6, color: 'rgba(180,255,140,.6)', size: rand(2, 4), type: 'spark' });
  }
}

/* ---------------- 基础兵种：虚空光环使 ---------------- */
function haloUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  // 光环：给 3 格内其他敌军加 1 点伤害减免（自身不享受），由 Enemy.hit 读取 haloUntil
  const until = performance.now() + 220;
  e.haloGiver = true;
  for (const o of g.enemies) {
    if (o === e || !o.alive) continue;
    if (Math.hypot(o.cx - e.cx, o.cy - e.cy) < TILE * 3) o.haloUntil = until;
  }
  // 游走：保持在友军群后方，不主动贴脸
  if (p && p.alive) {
    const d = Math.hypot(p.cx - e.cx, p.cy - e.cy);
    if (d < TILE * 4) {
      const ax = (e.cx - p.cx) / (d || 1), ay = (e.cy - p.cy) / (d || 1);
      e.desiredDir = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? 1 : 3) : (ay > 0 ? 2 : 0);
    } else if (e.randomDir <= 0) e.facePoint(p.cx, p.cy);
  }
  e.updateAim(dt);
  e.step(dt);
}

/* ---------------- 基础兵种：回旋刃者 ---------------- */
function ripperUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  const core = (g.core && g.core.alive) ? g.core : null;
  let target = (p && p.alive) ? p : core;
  if (target) { if (e.randomDir <= 0) e.facePoint(target.cx, target.cy); }
  else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
  e.updateAim(dt);
  e.step(dt);
  e.shootTimer -= dt;
  if (e.shootTimer <= 0 && target && !g.enemyFleeCheck(e)) {
    const a = Math.atan2(target.cy - e.cy, target.cx - e.cx);
    g.enemyShoot(e, a, 1, { boomerang: true, speed: 6.4, color: '#66d9ff', r: 5 });
    e.shootTimer = (2.0 + Math.random() * 0.8) / (g.diff || 1);
  }
}

/* ---------------- 基础兵种：星核屠夫 ---------------- */
function siegerUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const core = (g.core && g.core.alive) ? g.core : null;
  const p = g.player;
  // 有星核就只扑星核；没有星核的关卡（4/5/6）才转为强攻玩家
  const target = core || ((p && p.alive) ? p : null);
  // 入场低吼：让玩家"听见"它来了（旧版它一声不响，像在发呆）
  if (!e._roared) { e._roared = true; AudioMgr.sfx('sieger'); g.banner('⚠ 星核屠夫启动：它只会冲向目标！', 'small danger'); }
  if (!target) { e.updateAim(dt); e.step(dt); return; }

  const d = Math.hypot(target.cx - e.cx, target.cy - e.cy);
  // 靠近目标 3 格内进入冲刺：速度翻倍并留下钻头火线；5 格内钻头可破墙直取目标
  e.charging = d < TILE * 3;
  e.canPhase = d < TILE * 5;
  if (e.charging) e.speed = 1.05; else e.speed = 0.55;
  if (e.canPhase) {
    // 钻穿挡路的陨石/钢铁（视觉上也解释了它为什么"直线突进"）
    const cc = Math.floor(e.cx / TILE), rr = Math.floor(e.cy / TILE);
    if (g.map.at(cc, rr) === 1 || g.map.at(cc, rr) === 2) g.map.destroyTile(cc, rr, true);
  }
  if (e.randomDir <= 0) e.facePoint(target.cx, target.cy);
  e.updateAim(dt);
  e.step(dt);

  // 钻头火花 + 履带尘土：移动时持续可见，不再是"沉默的一坨"
  if (Math.random() < dt * 26) {
    g.particles.push({
      x: e.cx + Math.cos(e.aim) * e.w * 0.42 + rand(-3, 3),
      y: e.cy + Math.sin(e.aim) * e.h * 0.42 + rand(-3, 3),
      vx: Math.cos(e.aim) * rand(1, 3) + rand(-1, 1), vy: Math.sin(e.aim) * rand(1, 3) + rand(-1, 1),
      life: rand(0.18, 0.36), max: 0.36, color: Math.random() < 0.5 ? '#ffd166' : '#ff8a6a',
      size: rand(1.4, 2.8), type: 'spark'
    });
  }
  if (Math.random() < dt * 8) g.particles.push({
    x: e.cx - Math.cos(e.aim) * e.w * 0.4, y: e.cy - Math.sin(e.aim) * e.h * 0.4,
    vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6), life: rand(0.4, 0.8), max: 0.8,
    color: 'rgba(200,180,160,.5)', size: rand(3, 5), type: 'debris', grav: 0.02
  });
  // 逼近警告 + 钻头声（限频，避免刷屏）
  e._warnT = (e._warnT || 0) - dt;
  if (e._warnT <= 0) {
    e._warnT = 3.2;
    if (d < TILE * 8) {
      AudioMgr.sfx('drill');
      if (core) g.banner('星核屠夫正在逼近星核！', 'small danger');
      e.taunt = ['星核归我们了', '让开', '别挡道'][Math.random() * 3 | 0];
      e.tauntTimer = 1.4;
    }
  }

  if (core && Math.hypot(core.cx - e.cx, core.cy - e.cy) < TILE * 1.1) {
    g.damageCore(6);                       // 撞上星核：6 点核心伤害（高危精英级压力）
    g.explodeFx(e.cx, e.cy, TILE * 1.4, '#ff6b6b');
    g.shake = Math.max(g.shake, 10);
    g.banner('星核屠夫自爆撞击星核！', 'small danger');
    e.die();
    return;
  }
  // 没有星核的关卡（4/5/6）：贴上玩家即自爆撞击。
  // 注意用"中心距离"判定而不是 collide(AABB)：双方移动都会被实体阻挡，
  // AABB 永远差一点点，导致旧版贴脸也不攻击。
  if (!core && p && p.alive) {
    const contact = (e.w + p.w) * 0.5 + 10;   // 加一点容差：双方移动都会被实体阻挡，贴住时会停在恰好接触处
    if (Math.hypot(p.cx - e.cx, p.cy - e.cy) < contact) {
      g.damagePlayer(4, e);
      g.shovePlayer(p, p.cx - e.cx, p.cy - e.cy, TILE * 4.2, 0.32, '星核屠夫');
      g.explodeFx(e.cx, e.cy, TILE * 1.4, '#ff6b6b');
      g.shake = Math.max(g.shake, 12);
      g.banner('星核屠夫撞上玩家并自毁！', 'small danger');
      e.die();
      return;
    }
  }
}

/* ---------------- 小Boss：集群督军 ---------------- */
function overseerUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  // 冷却初始化 + 始终递减（眩晕也走时间，避免恢复后瞬间连放同一招）
  e.cd.summon = e.cd.summon ?? 0;
  e.cd.pulse = e.cd.pulse ?? 4;
  e.cd.summon -= dt; e.cd.pulse -= dt;
  if (e.stunT > 0) { e.state = 'idle'; return; }   // 眩晕期间无法行动
  // 重力震荡脉冲：玩家3格内
  if (p && p.alive && Math.hypot(p.cx - e.cx, p.cy - e.cy) < TILE * 3 && e.cd.pulse <= 0) {
    g.bossSkill(e, 'pulse', '集群督军');
    // AOE 减速+伤害
    g.aoePulse(e, TILE * 3.2, 2, 1.5);
    e.cd.pulse = 8;
  }
  // 劫掠征召
  const count = g.enemies.filter(x => x.alive).length;
  if (e.cd.summon <= 0 && count < 6) {
    g.bossSkill(e, 'summon', '集群督军');
    e.state = 'charging'; e.stateTimer = 5; // 原地停滞
    e.cd.summon = 22;
    let summoned = false;
    e._summonAt = performance.now() + 5000;
    e._summoned = false;
    // 低血量立即释放
    if (e.hp < 5) e._summonAt = performance.now() + 100;
  }
  if (e.state === 'charging') {
    e.stateTimer -= dt;
    if (e._summonAt && performance.now() >= e._summonAt && !e._summoned) {
      e._summoned = true;
      g.spawnAround(e, 'grunt', 2);
      g.spawnAround(e, 'heavy', 1);
      if (e.hp < 5) g.spawnAround(e, 'charger', 1);
      e.state = 'idle';
    }
  } else {
    // 移动
    const distP = p ? Math.hypot(p.cx - e.cx, p.cy - e.cy) : Infinity;
    if (p && p.alive && distP < TILE * 6) e.facePoint(p.cx, p.cy);
    else if (g.core && g.core.alive) e.facePoint(g.core.cx, g.core.cy);
    else if (Math.random() < 0.02) e.desiredDir = Math.random() * 4 | 0;
    e.updateAim(dt);
    e.step(dt);
    // 瞄准玩家/星核三连发（带少量散布），攻击频率提升
    e.shootTimer -= dt;
    if (e.shootTimer <= 0) {
      const t = (p && p.alive) ? p : (g.core && g.core.alive ? g.core : null);
      const base = t ? Math.atan2(t.cy - e.cy, t.cx - e.cx) : Math.random() * Math.PI * 2;
      for (let i = 0; i < 3; i++) {
        const a = base + (i - 1) * 0.22 + (Math.random() - 0.5) * 0.12;
        g.enemyShoot(e, a, 1);
      }
      e.shootTimer = (0.7 + Math.random() * 0.4) / (g.diff || 1);
    }
  }
}

/* ---------------- 小Boss：裂境泰坦-次元先锋 ---------------- */
function phantomUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  e.cd.blink = e.cd.blink ?? 7;   // 出场自带有免费释放
  e.cd.barrage = e.cd.barrage ?? 4;
  e.cd.blink -= dt; e.cd.barrage -= dt;
  if (e.stunT > 0) { e.state = 'idle'; return; }   // 眩晕期间无法行动（冷却照常走）
  // 永久半透明 + 受击显形
  e.alpha = 0.5 + (e.flash > 0 ? 0.5 : 0);
  // 穿甲弹幕齐射（中距离）
  if (p && p.alive) {
    const d = Math.hypot(p.cx - e.cx, p.cy - e.cy);
    if (d > TILE * 3 && d < TILE * 9 && e.cd.barrage <= 0) {
      g.bossSkill(e, 'barrage', '次元先锋');
      e.state = 'barrage'; e.stateTimer = e.hp < e.maxHp * 0.4 ? 4.5 : 3;
      e.barrageT = 0;
      e.cd.barrage = 7;
    }
  }
  if (e.state === 'barrage') {
    e.stateTimer -= dt;
    e.barrageT -= dt;
    const count = e.hp < e.maxHp * 0.4 ? 16 : 8;
    if (e.barrageT <= 0) {
      // 间隔必须有个下限：stateTimer 接近 0 时旧算法会算出负数间隔，导致一帧内倾泻十几发
      e.barrageT = Math.max(0.07, e.stateTimer / (count / 2));
      if (p && p.alive) {
        for (let i = 0; i < 2; i++) {
          const a = Math.atan2(p.cy - e.cy, p.cx - e.cx) + (Math.random() - 0.5) * 0.8;
          g.enemyShoot(e, a, 1, { pierce: true });
        }
      }
    }
    if (e.stateTimer <= 0) e.state = 'idle';
  } else if (e.state === 'charging') {
    // 瞬移蓄力
    e.stateTimer -= dt;
    if (e.stateTimer <= 0) g.phantomBlink(e);
  } else {
    // 贴墙游走 + 瞬移
    if (e.cd.blink <= 0 && p && p.alive) {
      g.bossSkill(e, 'blink', '次元先锋');
      e.state = 'charging'; e.stateTimer = 1.2;
      e.blinkTarget = { x: p.cx, y: p.cy };
      e.cd.blink = 12;
    } else {
      if (p && p.alive && Math.random() < 0.03) e.facePoint(p.cx, p.cy);
      else if (Math.random() < 0.03) e.desiredDir = (e.desiredDir + (Math.random()<0.5?1:3)) % 4;
      e.updateAim(dt);
      e.step(dt);
    }
  }
}

/* ---------------- 小Boss：奔袭泰坦-四重冲锤 ---------------- */
function raiderUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  e.cd.chain = e.cd.chain ?? 2;     // 出场自带1次释放机会（短暂到场后即触发）
  e.cd.volley = e.cd.volley ?? 0;
  // 冷却必须在眩晕/冲撞分支之前统一递减：
  // 旧版眩晕时提前 return，导致 cd 不递减，恢复后立刻再次进入四重冲锤，看起来"只会一个技能"
  e.cd.chain -= dt; e.cd.volley -= dt;

  if (e.stunT > 0) {
    // 眩晕打断四重冲锤：终止连段并补足冷却，避免恢复后无限重复同一个技能
    if (e.state === 'warn' || e.state === 'dash') {
      e.state = 'idle'; e.stateTimer = 0; e.chainTimer = 0; e.chainSeg = 0;
      e._chainHit = true; e._chainAllyHit = true;
      e.cd.chain = Math.max(e.cd.chain, 8);
    }
    e.state = 'idle';
    return;
  }

  // —— 四重连环冲 状态机 ——
  if (e.state === 'warn') {
    // 0.8s 蓄力：锁定玩家坐标 + 橙红冲锋预警
    e.stateTimer -= dt;
    if (p && p.alive) e.aim = Math.atan2(p.cy - e.cy, p.cx - e.cx);
    if (e.stateTimer <= 0) {
      e.state = 'dash';
      e.chainSeg = 1;
      e.chainTimer = 0.42;
      e._chainHit = false;
      e._chainAllyHit = false;
      e.chainTarget = { x: p ? p.cx : e.cx, y: p ? p.cy : e.cy };
      const a = Math.atan2(e.chainTarget.y - e.cy, e.chainTarget.x - e.cx);
      e.chainVX = Math.cos(a); e.chainVY = Math.sin(a);
    }
    return;
  }
  if (e.state === 'dash') {
    e.chainTimer -= dt;
    const sp = TILE * 12 * dt;                 // 高速直线突进
    e.x += e.chainVX * sp; e.y += e.chainVY * sp;
    e.x = clamp(e.x, TILE, g.map.cols * TILE - e.w - TILE * 0.5);
    e.y = clamp(e.y, TILE, g.map.rows * TILE - e.h - TILE * 0.5);
    // 冲撞过程可穿越并破坏经过的任何障碍物
    const c0 = Math.floor(e.x / TILE), r0 = Math.floor(e.y / TILE);
    const c1 = Math.floor((e.x + e.w) / TILE), r1 = Math.floor((e.y + e.h) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) g.map.destroyTile(c, r, true);
    // 撞击玩家：爆炸伤害3点（每段仅一次），并把玩家远远撞飞（幅度大于肘击）
    if (p && p.alive && !e._chainHit && g.collide(e, p)) {
      e._chainHit = true;
      g.damagePlayer(3, e);
      g.shovePlayer(p, e.chainVX, e.chainVY, TILE * 5.5, 0.36, '四重冲锤');
      g.shoveFx(p.cx, p.cy, e.chainVX, e.chainVY, 'enemy');
      g.explodeFx(p.cx, p.cy, TILE * 1.2, '#ff7a3c');
      g.shake = Math.max(g.shake, 8);
    }
    // 撞击友军：造成伤害并撞飞（每段仅一次）
    for (const a of g.allies) {
      if (!a.alive || e._chainAllyHit) continue;
      if (g.collide(e, a)) {
        e._chainAllyHit = true;
        a.hit(3);
        g.knockbackEntity(a, e.chainVX, e.chainVY, TILE * 4);
      }
    }
    if (e.chainTimer <= 0) {
      e.chainSeg++;
      if (e.chainSeg > 4) {
        // 四段全部打完：原地补射一圈爆炸弹（复用焚毁轰炸坦子弹逻辑）后进入冷却
        e.state = 'idle';
        e.cd.chain = 18;
        g.bossSkill(e, 'chainfinish', '四重冲锤');
        for (let i = 0; i < 12; i++) {
          const a = i / 12 * TAU;
          g.enemyShoot(e, a, 2, { bomb: true, speed: 4.2, color: '#ffb347', r: 4.5 });
        }
        return;
      }
      e.chainTimer = 0.42;
      e._chainHit = false;
      e._chainAllyHit = false;
      // 每一次冲撞结束自动微调玩家新坐标
      e.chainTarget = { x: p ? p.cx : e.cx, y: p ? p.cy : e.cy };
      const a = Math.atan2(e.chainTarget.y - e.cy, e.chainTarget.x - e.cx);
      e.chainVX = Math.cos(a); e.chainVY = Math.sin(a);
    }
    return;
  }

  // —— 常规行为：四向追击 + 8向主炮齐射 ——
  if (p && p.alive) e.facePoint(p.cx, p.cy);
  const fleeing = g.enemyFleeCheck(e);
  e.updateAim(dt);
  e.step(dt);
  e.shootTimer -= dt;
  if (e.shootTimer <= 0 && p && p.alive && !fleeing) {
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + (Math.random() - 0.5) * 0.12;
      g.enemyShoot(e, a, 1, { color: '#ff7a3c' });
    }
    e.shootTimer = (2.2 + Math.random() * 1.2) / (g.diff || 1);
  }
  // 四重连环冲触发（冷却就绪即锁定玩家蓄力）
  if (e.cd.chain <= 0 && p && p.alive) {
    g.bossSkill(e, 'chain', '四重冲锤');
    e.state = 'warn'; e.stateTimer = 0.8;
    // 特殊播报：锁定玩家即将发起冲锋 + 小字提示可用K脉冲抵挡
    g.banner('四重冲锤即将发起冲锋！');
    g.banner('按K发动脉冲释放技能可抵挡冲击', 'small');
  }
}

/* ---------------- 最终Boss：裂隙泰坦 ---------------- */
function titanUpdate(e, dt, g) {
  if (!e.updateEnemy(dt)) return;
  const p = g.player;
  // 过渡阶段：血量低于400 → 锁血30s + 暗紫裂隙雾霭 + 立刻释放一次终末裂隙爆破 → 之后进入二阶段
  if (!e._shown2) {
    if (!e._transition) {
      if (e.hp < 400) {
        e._transition = true;
        e._transitionT = 30;              // 锁血30s
        e.hpFloor = 400;                  // 锁血：此期间无法被打到400以下
        g.bossEnterTransition(e);
      }
    } else {
      e._transitionT -= dt;
      if (e._transitionT <= 0) {
        e._transition = false;
        e.hpFloor = undefined;            // 解除锁血
        e._shown2 = true;
        e.phase2 = true;
        g.bossEnterPhase2(e);             // 二阶段：末日反扑，重生3个小Boss
      }
    }
  }
  // 技能冷却初始化（墙体召唤频率低，绝不可频繁释放）
  e.cd.summon = e.cd.summon ?? 5;
  e.cd.wall = e.cd.wall ?? 8;
  e.cd.charge = e.cd.charge ?? 9;
  e.cd.volley = e.cd.volley ?? 7;
  e.cd.scatter = e.cd.scatter ?? 8;
  e.cd.gblow = e.cd.gblow ?? 9;
  e.cd.fury = e.cd.fury ?? 16;   // 裂隙狂冲：二阶段连续5次锁定冲撞，CD较长
  e.cd.gravity = e.cd.gravity ?? 14;
  e.cd.meteor = e.cd.meteor ?? 12;
  e.cd.sweep = e.cd.sweep ?? 15;
  e.cd.crossfire = e.cd.crossfire ?? 12;
  e.cd.warp = e.cd.warp ?? 9;        // 紧急卡墙脱困用（Enemy.step 兜底）；常规闪现由下方独立定时器 warpT 驱动
  e.cd.fblow = e.cd.fblow ?? null;
  for (const k in e.cd) if (e.cd[k] !== null) e.cd[k] -= dt;
  // 敌军维护：场上敌军保持在[7,15]，不足则从四面八方补到7
  if (e.maintainT === undefined) e.maintainT = 0;
  e.maintainT -= dt;
  if (e.maintainT <= 0) { e.maintainT = 0.8; g.titanMaintainEnemies(e); }
  // 独立闪现定时器（不占用技能槽，避免"即将放技能却被闪现吞掉"）
  if (e.warpT === undefined) e.warpT = 7;
  e.warpT -= dt;

  // 终末裂隙爆破释放期间：Boss完全停止移动与施展其他技能
  if (g._finalBlowActive) return;

  // 八向激光：预警线 → 长时间8向激光（期间Boss移动，玩家碰到重复扣血，每次扣血后有短暂无敌）
  if (e.laser) {
    const L = e.laser;
    if (!L.active) {
      L.warn -= dt;
      if (L.warn <= 0) { L.active = true; AudioMgr.sfx('laser'); }
    } else {
      L.dur -= dt;
      // 激光期间Boss仍可移动
      if (p && p.alive) {
        const md = e.phase2 ? 0.5 : 0.35;
        if (Math.random() < md * dt * 2) {
          const distP = Math.hypot(p.cx - e.cx, p.cy - e.cy);
          if (distP > TILE * 4) e.facePoint(p.cx, p.cy);
          else if (Math.random() < 0.5) e.desiredDir = Math.random() * 4 | 0;
        }
      }
      e.updateAim(dt);
      e.step(dt);
      if (L.dur <= 0) { e.laser = null; e.cd.scatter = 8; }
    }
    return;
  }

  // 召唤墙体：直线延伸生成（墙体动画驱动）
  if (e.state === 'walling') { g.titanWallTick(e, dt); return; }

  if (e.state === 'charging') {
    e.stateTimer -= dt;
    if (e.stateTimer <= 0) {
      if (e.chargeSkill === 'charge') g.titanCharge(e);
      else e.state = 'idle';
    }
    return;
  }

  // 红预警冲撞进行中：由 updateBossExtra 单独驱动，绝不闪现打断冲撞
  if (e.charge) return;

  if (!p || !p.alive) { e.updateAim(dt); e.step(dt); return; }

  // 独立闪现：不占用技能槽，触发时若处于冲撞/墙体/过渡/激光期间则跳过（避免打断当前技能）
  if (e.warpT <= 0 && e.state !== 'walling' && e.state !== 'charging') {
    g.titanBlink(e);
    e.warpT = 9 + Math.random() * 4;
  }

  // 技能释放：确定性定时器，保证持续稳定释放（不再依赖概率抽卡）
  if (e.skillT === undefined) e.skillT = 1.5;
  e.skillT -= dt;
  if (e.skillT <= 0) {
    const pool = [];
    if (e.cd.summon <= 0) pool.push('summon');
    if (e.cd.wall <= 0 && g.map.coverage() < 0.20) pool.push('wall');
    if (e.cd.charge <= 0) pool.push('charge');
    if (e.cd.volley <= 0) pool.push('volley');
    if (e.cd.scatter <= 0) pool.push('scatter');
    if (e.cd.crossfire <= 0) pool.push('crossfire');
    if (e.cd.gravity <= 0) pool.push('gravity');
    if (e.phase2 && e.cd.meteor <= 0) pool.push('meteor');
    if (e.phase2 && e.cd.sweep <= 0) pool.push('sweep');
    if (e.phase2 && e.cd.gblow <= 0 && !g._lastWasBlow) pool.push('gblow');
    if (e.phase2 && e.cd.fury <= 0) pool.push('fury');
    if (pool.length) {
      const s = pool[Math.random() * pool.length | 0];
      doTitanSkill(e, s, g);
      e.skillT = (e.phase2 ? 1.8 : 2.6) + Math.random() * 1.4;
    } else {
      e.skillT = 0.4;   // 全部在冷却中，稍后再判定
    }
  }

  // 移动
  const moveDesire = e.phase2 ? 0.5 : 0.35;
  if (Math.random() < moveDesire * dt * 2) {
    const distP = Math.hypot(p.cx - e.cx, p.cy - e.cy);
    if (distP > TILE * 4) e.facePoint(p.cx, p.cy);
    else if (Math.random() < 0.5) e.desiredDir = Math.random() * 4 | 0;
  }
  e.updateAim(dt);
  e.step(dt);
}

function doTitanSkill(e, s, g) {
  g._lastWasBlow = false;
  switch (s) {
    case 'summon':
      // 一阶段：邪恶聚集（星轨狙击者居多，小兵≥5）；二阶段：末日反扑
      g.titanSummon(e);
      e.cd.summon = e.phase2 ? 4 : 7;
      break;
    case 'wall':
      g.titanWallStart(e);
      e.cd.wall = 8;   // 频率中等偏高：8s后可再次释放（覆盖率≤20%仍会限制总墙量）
      break;
    case 'charge':
      g.bossSkill(e, 'charge', '裂隙泰坦');
      e.state = 'charging'; e.stateTimer = 1.0; e.chargeSkill = 'charge';
      e.cd.charge = 9;
      break;
    case 'volley':
      g.bossSkill(e, 'volley', '裂隙泰坦');
      g.titanVolley(e);
      e.cd.volley = 7;
      break;
    case 'scatter':
      g.bossSkill(e, 'scatter', '裂隙泰坦');
      g.titanLaser(e);
      e.cd.scatter = 8;
      break;
    case 'warp':
      g.bossSkill(e, 'warp', '裂隙泰坦');
      g.titanBlink(e);
      e.cd.warp = 9;
      break;
    case 'gblow':
      g.bossSkill(e, 'gblow', '裂隙泰坦');
      g.titanGiantBlow(e);
      e.cd.gblow = 8;
      g._lastWasBlow = true;
      break;
    case 'fury':
      g.bossSkill(e, 'fury', '裂隙泰坦');
      g.titanFuryCharge(e);
      e.cd.fury = 16;
      break;
    case 'crossfire':
      g.bossSkill(e, 'crossfire', '裂隙泰坦');
      g.titanCrossfire(e);
      e.cd.crossfire = 11;
      break;
    case 'gravity':
      g.bossSkill(e, 'gravity', '裂隙泰坦');
      g.titanGravity(e);
      e.cd.gravity = 13;
      break;
    case 'meteor':
      g.bossSkill(e, 'meteor', '裂隙泰坦');
      g.titanMeteorRain(e);
      e.cd.meteor = 11;
      break;
    case 'sweep':
      g.bossSkill(e, 'sweep', '裂隙泰坦');
      g.titanSweepLaser(e);
      e.cd.sweep = 14;
      break;
  }
}

// 敌人更新分发
const ENEMY_UPDATER = {
  grunt: gruntUpdate, heavy: heavyUpdate, sniper: sniperUpdate, charger: chargerUpdate,
  shifter: shifterUpdate, bomber: bomberUpdate,
  mortar: mortarUpdate, lancer: lancerUpdate, weaver: weaverUpdate, beacon: beaconUpdate,
  splitter: splitterUpdate, halo: haloUpdate, ripper: ripperUpdate, sieger: siegerUpdate,
  overseer: overseerUpdate, phantom: phantomUpdate, raider: raiderUpdate, titan: titanUpdate
};

function updateEnemyAI(e, dt) {
  const fn = ENEMY_UPDATER[e.type];
  if (fn) fn(e, dt, e.game);
}

/* ===================== 友军援军坦克（星域驰援） ===================== */
class AllyTank {
  constructor(game, x, y) {
    this.game = game;
    this.w = TILE; this.h = TILE;
    this.x = x - this.w / 2; this.y = y - this.h / 2;
    this.hp = 10; this.maxHp = 10;   // 生命10，攻击3
    this.dir = Math.random() * 4 | 0;
    this.aim = this.dir * (Math.PI / 2);
    this.shootTimer = 0.4 + Math.random() * 0.6;
    this.moveTimer = 0;
    this.alive = true;
    this.deadTimer = 0;
    this.flash = 0;
    this.salvo = 0;        // 当前连发计数（打几枪后进入游击机动）
    this.strafe = 0;       // 游击机动剩余时间（机动期间不开火）
    this.strafeDir = 1;    // 游击横移方向（±1）
    this.rooming = false;  // 是否处于避让动画中（逐帧插值平滑移动）
    this.roomT = 0;        // 避让尝试累计时间（用于判断是否被彻底堵死）
    this.roomForce = false;
    this.roomGoal = null;
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  hit(dmg) {
    if (!this.alive) return;
    this.hp -= dmg; this.flash = 0.12;
    if (this.hp <= 0) {
      this.alive = false; this.deadTimer = 0.8;
      // 友军阵亡爆炸：炸毁周围一圈陨石与钢铁障碍物
      this.game.deathExplosion(this.cx, this.cy, 1, '#7ff0ff');
    }
  }
  // 友军AI：优先射击索敌范围内敌人；范围内无敌人时锁定全图最近敌人追击；大体型敌人按中心距放宽射程；打几枪后游击横移躲避（机动期间不开火）；开火瞬间无法移动
  update(dt) {
    if (!this.alive) { this.deadTimer -= dt; return false; }
    if (this.flash > 0) this.flash -= dt;
    const g = this.game;
    // 索敌：范围内找最近敌人交战；范围内无敌人则锁定全图最近敌人追击
    const seekRange = TILE * 7;   // 适度缩小的索敌范围
    let nearest = null, nd = Infinity;   // 全图最近
    let inRange = null, inRangeD = Infinity;  // 索敌范围内最近
    for (const e of g.enemies) if (e.alive) {
      const d = Math.hypot(e.cx - this.cx, e.cy - this.cy);
      if (d < nd) { nd = d; nearest = e; }
      if (d < seekRange && d < inRangeD) { inRangeD = d; inRange = e; }
    }
    // 优先射击射程内敌人（避免明明眼前有敌人却去追远处的Boss而发呆不开火）；否则逼近最近敌人
    const focus = inRange || nearest;
    if (!focus) {
      // 场上无敌人：随机游走待命
      this.moveTimer -= dt;
      if (this.moveTimer <= 0) { this.dir = Math.random() * 4 | 0; this.moveTimer = 1.4; }
      const sp = TILE * 1.3 * dt;
      const vx = (this.dir === 1 ? 1 : this.dir === 3 ? -1 : 0) * sp;
      const vy = (this.dir === 2 ? 1 : this.dir === 0 ? -1 : 0) * sp;
      g.moveEntity(this, vx, vy);
      return true;
    }
    const a = Math.atan2(focus.cy - this.cy, focus.cx - this.cx);
    this.aim = a;
    const dist = inRange ? inRangeD : nd;
    // 射程（按敌人中心距计算，对大体型敌人放宽，避免已贴身却不开火）
    const shootR = TILE * 3.6 + focus.w * 0.5;
    if (dist <= shootR) {
      // 游击机动：打几枪后横向移动躲避伤害，机动期间不开火
      if (this.strafe > 0) {
        this.strafe -= dt;
        const perp = a + this.strafeDir * (Math.PI / 2);
        const sp = TILE * 2 * dt;
        g.moveEntity(this, Math.cos(perp) * sp, Math.sin(perp) * sp);
        if (this.strafe <= 0) this.salvo = 0;
        return true;
      }
      // 射程内站桩射击：开火瞬间无法移动
      this.shootTimer -= dt;
      if (this.shootTimer <= 0) {
        g.allyShoot(this, a);
        this.salvo++;
        this.shootTimer = 0.9 + Math.random() * 0.4;
        if (this.salvo >= 3) {   // 每打几枪游击一次
          this.strafe = 0.6;
          this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        }
      }
      return true;
    }
    // 未进入射程：逼近敌人
    const sp = TILE * (inRange ? 1.7 : 1.8) * dt;
    g.moveEntity(this, Math.cos(a) * sp, Math.sin(a) * sp);
    return true;
  }
}
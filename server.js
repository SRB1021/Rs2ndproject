const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

app.use(express.static(path.join(__dirname, 'public')));

const GRID_SIZES = { small: 64, medium: 96, large: 128 };
const TICK_MS = 80;  // ~12 ticks/s — smoother than 100ms
const MAX_PL  = 4;
const COLORS  = ['#00e5ff', '#ff1744', '#ffea00', '#00e676'];
const BOT_NAMES = ['RINZLER', 'CLU', 'SARK', 'MCP'];

const OPP  = { UP:'DOWN', DOWN:'UP', LEFT:'RIGHT', RIGHT:'LEFT' };
const MOVE = { UP:[0,-1], DOWN:[0,1], LEFT:[-1,0], RIGHT:[1,0] };
const MOVE_VALS = Object.values(MOVE);

const rooms = new Map();

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({length:6}, () => chars[Math.random()*chars.length|0]).join(''); }
  while (rooms.has(code));
  return code;
}

function makeStarts(G) {
  const m = Math.max(8, Math.round(G * 0.125));
  const h = Math.round(G / 2);
  return [
    { x: m,       y: h,       dir: 'RIGHT' },
    { x: G-m-1,   y: h,       dir: 'LEFT'  },
    { x: h,       y: m,       dir: 'DOWN'  },
    { x: h,       y: G-m-1,   dir: 'UP'    },
  ];
}

// ── Bot AI — aggressive Voronoi heuristic ──────────────────────────────────
// For each candidate move, partition the remaining grid between this bot
// and all alive opponents via multi-source BFS (Voronoi).
// Score = (bot's cells) − (sum of all opponents' cells).
// This single formula handles survival, territory, cut-off, AND chasing:
// denying an opponent a cell scores exactly as well as claiming it yourself,
// so the bot actively hunts rather than just filling its own side.
function voronoiScores(bot, dir, grid, all, G) {
  const [dx, dy] = MOVE[dir];
  const nx = bot.x + dx, ny = bot.y + dy;
  if (nx < 0 || nx >= G || ny < 0 || ny >= G || grid[ny][nx] !== null)
    return null;

  const owner = new Int32Array(G * G).fill(-1);
  const q = [];

  owner[ny * G + nx] = 0;
  q.push(ny * G + nx);

  let oid = 1;
  const opponentIds = [];
  for (const p of all) {
    if (p.id === bot.id || !p.alive) continue;
    const idx = p.y * G + p.x;
    if (owner[idx] === -1 && grid[p.y][p.x] === null) {
      owner[idx] = oid;
      opponentIds.push(oid++);
      q.push(idx);
    }
  }

  let head = 0;
  while (head < q.length) {
    const idx = q[head++];
    const cy = (idx / G) | 0, cx = idx % G;
    for (const [ddx, ddy] of MOVE_VALS) {
      const qx = cx + ddx, qy = cy + ddy;
      if (qx < 0 || qx >= G || qy < 0 || qy >= G) continue;
      const qi = qy * G + qx;
      if (owner[qi] !== -1 || grid[qy][qx] !== null) continue;
      owner[qi] = owner[idx];
      q.push(qi);
    }
  }

  const counts = new Int32Array(oid);
  for (let i = 0; i < G * G; i++) if (owner[i] >= 0) counts[owner[i]]++;

  let opponentTotal = 0;
  for (const o of opponentIds) opponentTotal += counts[o];

  return { mine: counts[0], opponentTotal };
}

function botDecide(bot, grid, all, G) {
  const opponents = all.filter(p => p.alive && p.id !== bot.id);

  // 15% chance: pick any valid direction — breaks predictable patterns
  if (Math.random() < 0.15) {
    const valid = Object.keys(MOVE).filter(d => {
      if (d === OPP[bot.dir]) return false;
      const [dx, dy] = MOVE[d];
      const nx = bot.x + dx, ny = bot.y + dy;
      return nx >= 0 && nx < G && ny >= 0 && ny < G && grid[ny][nx] === null;
    });
    if (valid.length > 0) { bot.nextDir = valid[Math.floor(Math.random() * valid.length)]; return; }
  }

  let best = bot.dir, bestScore = -Infinity;

  for (const dir of Object.keys(MOVE)) {
    if (dir === OPP[bot.dir]) continue;
    const result = voronoiScores(bot, dir, grid, all, G);
    if (!result) continue;

    const [dx, dy] = MOVE[dir];
    const nx = bot.x + dx, ny = bot.y + dy;

    let score = result.mine - result.opponentTotal;

    if (opponents.length > 0) {
      let minDist = Infinity;
      for (const opp of opponents) {
        const d = Math.abs(nx - opp.x) + Math.abs(ny - opp.y);
        if (d < minDist) minDist = d;
      }
      score += (G * 2 - minDist) * 8;
    }

    if (score > bestScore) { bestScore = score; best = dir; }
  }

  bot.nextDir = best;
}

// ── Room ───────────────────────────────────────────────────────────────────
class Room {
  constructor(code) {
    this.code=code; this.players=new Map(); this.hostId=null;
    this.state='lobby'; this.grid=null; this.interval=null;
    this.botCount=0; this.gridSize=64;
  }

  _mkPlayer(id, name, isBot) {
    const used = new Set([...this.players.values()].map(p => p.color));
    const color = COLORS.find(c => !used.has(c)) || COLORS[0];
    const STYLES = ['blade', 'tank', 'speeder'];
    const bikeStyle = isBot ? STYLES[Math.floor(Math.random() * 3)] : 'blade';
    return { id, name, color, bikeStyle, customBike: null, ready: isBot,
             x:0, y:0, dir:'RIGHT', nextDir:'RIGHT',
             alive:true, trail:[], trailActive:true, isBot };
  }

  addPlayer(sid, name) {
    if (this.players.size>=MAX_PL) return false;
    this.players.set(sid, this._mkPlayer(sid, name||`Player ${this.players.size+1}`, false));
    return true;
  }

  addBot() {
    if (this.players.size>=MAX_PL) return false;
    const id=`bot-${++this.botCount}`;
    const used=new Set([...this.players.values()].map(p=>p.name));
    const name=BOT_NAMES.find(n=>!used.has(n))||`CPU-${this.botCount}`;
    this.players.set(id, this._mkPlayer(id, name, true));
    return true;
  }

  removeLastBot() {
    const bots=[...this.players.entries()].filter(([,p])=>p.isBot);
    if (bots.length) this.players.delete(bots[bots.length-1][0]);
  }

  removePlayer(sid) { this.players.delete(sid); }

  toggleTrail(sid) {
    const p=this.players.get(sid);
    if (p && !p.isBot) { p.trailActive=!p.trailActive; return p.trailActive; }
    return null;
  }

  startGame() {
    const G = this.gridSize;
    this.state='playing';
    this.grid=Array.from({length:G}, ()=>new Array(G).fill(null));
    const all=[...this.players.values()];
    const slots = makeStarts(G).sort(() => Math.random() - 0.5);
    all.forEach((p,i)=>{
      const s=slots[i];
      p.x=s.x; p.y=s.y; p.dir=s.dir; p.nextDir=s.dir;
      p.alive=true; p.trail=[{x:s.x,y:s.y}]; p.trailActive=true;
      this.grid[s.y][s.x]=p.id;
    });
    const players=all.map(q=>({id:q.id,name:q.name,color:q.color,bikeStyle:q.bikeStyle,customBike:q.customBike,x:q.x,y:q.y,dir:q.dir,isBot:q.isBot}));
    for (const [sid,p] of this.players) {
      if (!p.isBot) io.to(sid).emit('game-start',{myId:sid,gridSize:G,tickMs:TICK_MS,players});
    }
    this.interval=setInterval(()=>this.tick(), TICK_MS);
  }

  tick() {
    const G = this.gridSize;
    const all=[...this.players.values()];
    for (const p of all) if (p.isBot && p.alive) botDecide(p, this.grid, all, G);

    for (const p of all) {
      if (!p.alive) continue;
      p.dir=p.nextDir;
      const [dx,dy]=MOVE[p.dir];
      const nx=p.x+dx, ny=p.y+dy;
      if (nx<0||nx>=G||ny<0||ny>=G||this.grid[ny][nx]!==null) { p.alive=false; continue; }
      p.x=nx; p.y=ny;
      p.trail.push({x:nx,y:ny});
      if (p.trailActive) this.grid[ny][nx]=p.id;  // only mark if trail is on
    }

    const alive=all.filter(p=>p.alive);
    const someoneDied=all.some(p=>!p.alive);

    io.to(this.code).emit('tick', {
      players: all.map(p=>({
        id:p.id, x:p.x, y:p.y, dir:p.dir, alive:p.alive,
        trailActive:p.trailActive,
        newTrail: p.trailActive && p.trail.length>=2 ? p.trail[p.trail.length-2] : null,
      })),
    });

    if (someoneDied && alive.length<=1) {
      clearInterval(this.interval); this.interval=null; this.state='finished';
      io.to(this.code).emit('game-over', {
        winner: alive[0] ? {id:alive[0].id,name:alive[0].name,color:alive[0].color} : null,
      });
    }
  }

  setDir(sid, dir) {
    const p=this.players.get(sid);
    if (p && !p.isBot && p.alive && dir!==OPP[p.dir]) p.nextDir=dir;
  }

  lobby() {
    const humans = [...this.players.values()].filter(p => !p.isBot);
    const allReady = humans.length > 0 && humans.every(p => p.ready);
    return { code:this.code, state:this.state, gridSize:this.gridSize, allReady,
             players:[...this.players.values()].map(p=>({id:p.id,name:p.name,color:p.color,bikeStyle:p.bikeStyle,customBike:p.customBike,ready:p.ready,isBot:p.isBot})) };
  }

  restart() {
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
    this.state = 'lobby';
    this.grid  = null;
    for (const p of this.players.values()) { p.ready = p.isBot; }
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    clearInterval(this.interval); this.interval = null;
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.interval = setInterval(() => this.tick(), TICK_MS);
  }

  destroy() { if (this.interval) clearInterval(this.interval); }
}

// ── Sockets ────────────────────────────────────────────────────────────────
io.on('connection', socket => {
  let room=null;

  socket.on('create-room', ({name}) => {
    const code=genCode();
    room=new Room(code); room.hostId=socket.id;
    room.addPlayer(socket.id, name);
    rooms.set(code, room); socket.join(code);
    socket.emit('room-created', room.lobby());
  });

  socket.on('join-room', ({code,name}) => {
    const r=rooms.get(code.toUpperCase().trim());
    if (!r) return socket.emit('room-error','Room not found');
    if (r.state!=='lobby') return socket.emit('room-error','Game already in progress');
    if (r.players.size>=MAX_PL) return socket.emit('room-error','Room is full');
    r.addPlayer(socket.id,name); socket.join(r.code); room=r;
    socket.emit('room-joined',r.lobby());
    io.to(r.code).emit('lobby-update',r.lobby());
  });

  socket.on('add-bot', () => {
    if (!room||room.hostId!==socket.id||room.state!=='lobby') return;
    room.addBot(); io.to(room.code).emit('lobby-update',room.lobby());
  });

  socket.on('remove-bot', () => {
    if (!room||room.hostId!==socket.id||room.state!=='lobby') return;
    room.removeLastBot(); io.to(room.code).emit('lobby-update',room.lobby());
  });

  socket.on('set-grid-size', ({size}) => {
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    if (!Object.values(GRID_SIZES).includes(size)) return;
    room.gridSize = size;
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('player-ready', ({ ready }) => {
    if (!room || room.state !== 'lobby') return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot) return;
    p.ready = !!ready;
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('set-custom-bike', ({ parts }) => {
    if (!room || room.state !== 'lobby') return;
    if (!Array.isArray(parts) || parts.length > 30) return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot) return;
    p.customBike = parts;
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('start-game', () => {
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    const humans = [...room.players.values()].filter(p => !p.isBot);
    if (!humans.every(p => p.ready)) return;
    room.startGame();
  });

  socket.on('restart-game', () => {
    if (!room||room.hostId!==socket.id||room.state!=='finished') return;
    room.restart();
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('pause-game', () => {
    if (!room||room.state!=='playing') return;
    const p=room.players.get(socket.id);
    if (!p||p.isBot) return;
    room.pause();
    io.to(room.code).emit('game-paused');
  });

  socket.on('resume-game', () => {
    if (!room || room.state !== 'paused') return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot) return;
    let count = 3;
    io.to(room.code).emit('countdown', { count });
    const cd = setInterval(() => {
      count--;
      if (count > 0) {
        io.to(room.code).emit('countdown', { count });
      } else {
        clearInterval(cd);
        room.resume();
        io.to(room.code).emit('game-resumed');
      }
    }, 1000);
  });

  socket.on('set-bike-style', ({ style }) => {
    if (!room || room.state !== 'lobby') return;
    if (!['blade', 'tank', 'speeder'].includes(style)) return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot) return;
    p.bikeStyle = style;
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('turn', ({dir}) => { if (room) room.setDir(socket.id,dir); });

  socket.on('pick-color', ({color}) => {
    if (!room || room.state !== 'lobby' || !COLORS.includes(color)) return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot || p.color === color) return;
    const taken = [...room.players.values()].some(q => q.id !== socket.id && q.color === color);
    if (taken) return;
    p.color = color;
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('toggle-trail', () => {
    if (!room) return;
    const active=room.toggleTrail(socket.id);
    if (active!==null) socket.emit('trail-status',{active});
  });

  socket.on('disconnect', () => {
    if (!room) return;
    room.removePlayer(socket.id);
    if (room.players.size===0) { room.destroy(); rooms.delete(room.code); }
    else {
      if (room.hostId===socket.id) {
        const h=[...room.players.values()].find(p=>!p.isBot);
        room.hostId = h ? h.id : [...room.players.keys()][0];
      }
      io.to(room.code).emit('lobby-update',room.lobby());
    }
  });
});

const PORT=process.env.PORT||3000;
httpServer.listen(PORT, ()=>console.log(`Listening on port ${PORT}`));

const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

app.use(express.static(path.join(__dirname, 'public')));

const GRID_SIZES = { small: 64, medium: 96, large: 128 };
const TICK_MS = 80;
const MAX_PL  = 16;
const COLORS  = ['#00e5ff', '#ff1744', '#ffea00', '#00e676'];
const TEAM_COLORS = { 1: '#00e5ff', 2: '#ff1744', 3: '#00e676', 4: '#ffea00' };
const BOT_NAMES = ['RINZLER','CLU','SARK','MCP','JARVIS','GRID','TRON','QUORRA','ZED','ABEL','RAM','YORI','CROM','DUMONT','LORA','ALAN'];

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

function makeStarts(G, count) {
  const m = Math.max(6, Math.round(G * 0.1));
  const h = Math.round(G / 2);
  const q1 = Math.round(G * 0.25);
  const q3 = Math.round(G * 0.75);
  const all = [
    {x:m,     y:h,     dir:'RIGHT'}, {x:G-m-1, y:h,     dir:'LEFT' },
    {x:h,     y:m,     dir:'DOWN' }, {x:h,     y:G-m-1, dir:'UP'   },
    {x:m,     y:q1,    dir:'RIGHT'}, {x:G-m-1, y:q1,    dir:'LEFT' },
    {x:m,     y:q3,    dir:'RIGHT'}, {x:G-m-1, y:q3,    dir:'LEFT' },
    {x:q1,    y:m,     dir:'DOWN' }, {x:q3,    y:m,     dir:'DOWN' },
    {x:q1,    y:G-m-1, dir:'UP'  }, {x:q3,    y:G-m-1, dir:'UP'   },
    {x:m,     y:m,     dir:'RIGHT'}, {x:G-m-1, y:m,     dir:'LEFT' },
    {x:m,     y:G-m-1, dir:'RIGHT'},{x:G-m-1, y:G-m-1, dir:'LEFT' },
  ];
  return all.slice(0, Math.min(count, all.length)).sort(() => Math.random() - 0.5);
}

// ── Bot AI ─────────────────────────────────────────────────────────────────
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

function floodReach(sx, sy, grid, G) {
  const vis = new Uint8Array(G * G);
  const q = [sy * G + sx]; vis[sy * G + sx] = 1;
  let head = 0, count = 0;
  while (head < q.length) {
    const idx = q[head++]; count++;
    const cy = (idx / G) | 0, cx = idx % G;
    for (const [ddx, ddy] of MOVE_VALS) {
      const qx = cx + ddx, qy = cy + ddy;
      if (qx < 0 || qx >= G || qy < 0 || qy >= G) continue;
      const qi = qy * G + qx;
      if (vis[qi] || grid[qy][qx] !== null) continue;
      vis[qi] = 1; q.push(qi);
    }
  }
  return count;
}

function botDecide(bot, grid, all, G) {
  // In team mode, don't target teammates
  const opponents = all.filter(p => p.alive && p.id !== bot.id &&
    (!bot.team || !p.team || p.team !== bot.team));

  let best = null, bestScore = -Infinity;

  for (const dir of Object.keys(MOVE)) {
    if (dir === OPP[bot.dir]) continue;
    const [dx, dy] = MOVE[dir];
    const nx = bot.x + dx, ny = bot.y + dy;
    if (nx < 0 || nx >= G || ny < 0 || ny >= G || grid[ny][nx] !== null) continue;

    // Dead-end avoidance
    const reach = floodReach(nx, ny, grid, G);
    if (reach < 6) continue;

    // Voronoi territory vs opponents
    const result = voronoiScores(bot, dir, grid,
      opponents.length ? [...opponents, bot] : [bot], G);
    if (!result) continue;

    let score = result.mine * 2 - result.opponentTotal * 3;

    // Aggressive: minimize distance to nearest enemy
    if (opponents.length > 0) {
      let minDist = Infinity;
      for (const opp of opponents) {
        const d = Math.abs(nx - opp.x) + Math.abs(ny - opp.y);
        if (d < minDist) minDist = d;
      }
      score += (G * 2 - minDist) * 22;
    }

    // Survival bonus for open space
    score += Math.min(reach, 60) * 0.4;

    if (score > bestScore) { bestScore = score; best = dir; }
  }

  if (best) bot.nextDir = best;
}

// ── Room ───────────────────────────────────────────────────────────────────
class Room {
  constructor(code) {
    this.code=code; this.players=new Map(); this.hostId=null;
    this.state='lobby'; this.grid=null; this.teamGrid=null;
    this.interval=null; this.botCount=0; this.gridSize=64;
    this.gameMode='ffa'; // 'ffa' | 'teams'
  }

  _mkPlayer(id, name, isBot, team = 0) {
    const used = new Set([...this.players.values()].map(p => p.color));
    let color;
    if (this.gameMode === 'teams' && team > 0) {
      color = TEAM_COLORS[team];
    } else {
      color = COLORS.find(c => !used.has(c)) || COLORS[0];
    }
    const STYLES = ['blade', 'tank', 'speeder'];
    const bikeStyle = isBot ? STYLES[Math.floor(Math.random() * 3)] : 'blade';
    return { id, name, color, bikeStyle, customBike: null, ready: isBot, team,
             x:0, y:0, dir:'RIGHT', nextDir:'RIGHT',
             alive:true, trail:[], trailActive:true, isBot };
  }

  addPlayer(sid, name) {
    if (this.players.size >= MAX_PL) return false;
    this.players.set(sid, this._mkPlayer(sid, name || `Player ${this.players.size+1}`, false));
    return true;
  }

  addBot() {
    if (this.players.size >= MAX_PL) return false;
    const id = `bot-${++this.botCount}`;
    const used = new Set([...this.players.values()].map(p => p.name));
    const name = BOT_NAMES.find(n => !used.has(n)) || `CPU-${this.botCount}`;
    let team = 0;
    if (this.gameMode === 'teams') {
      const counts = {1:0,2:0,3:0,4:0};
      for (const p of this.players.values()) if (p.team > 0) counts[p.team]++;
      team = Number(Object.entries(counts).sort((a,b) => a[1]-b[1])[0][0]);
    }
    this.players.set(id, this._mkPlayer(id, name, true, team));
    return true;
  }

  removeLastBot() {
    const bots = [...this.players.entries()].filter(([,p]) => p.isBot);
    if (bots.length) this.players.delete(bots[bots.length-1][0]);
  }

  removePlayer(sid) { this.players.delete(sid); }

  toggleTrail(sid) {
    const p = this.players.get(sid);
    if (p && !p.isBot) { p.trailActive = !p.trailActive; return p.trailActive; }
    return null;
  }

  startGame() {
    const G = this.gridSize;
    this.state = 'playing';
    this.grid = Array.from({length:G}, () => new Array(G).fill(null));
    this.teamGrid = Array.from({length:G}, () => new Uint8Array(G));
    const all = [...this.players.values()];
    const slots = makeStarts(G, all.length);
    all.forEach((p, i) => {
      const s = slots[i] || slots[0];
      p.x=s.x; p.y=s.y; p.dir=s.dir; p.nextDir=s.dir;
      p.alive=true; p.trail=[{x:s.x,y:s.y}]; p.trailActive=true;
      this.grid[s.y][s.x] = p.id;
      this.teamGrid[s.y][s.x] = p.team || 0;
    });
    const players = all.map(q => ({
      id:q.id, name:q.name, color:q.color, bikeStyle:q.bikeStyle,
      customBike:q.customBike, x:q.x, y:q.y, dir:q.dir, isBot:q.isBot, team:q.team
    }));
    for (const [sid, p] of this.players) {
      if (!p.isBot) io.to(sid).emit('game-start', {
        myId:sid, gridSize:G, tickMs:TICK_MS, players, gameMode:this.gameMode
      });
    }
    this.interval = setInterval(() => this.tick(), TICK_MS);
  }

  tick() {
    const G = this.gridSize;
    const all = [...this.players.values()];
    for (const p of all) if (p.isBot && p.alive) botDecide(p, this.grid, all, G);

    for (const p of all) {
      if (!p.alive) continue;
      p.dir = p.nextDir;
      const [dx, dy] = MOVE[p.dir];
      const nx = p.x + dx, ny = p.y + dy;

      if (nx < 0 || nx >= G || ny < 0 || ny >= G) { p.alive = false; continue; }

      const cell = this.grid[ny][nx];
      if (cell !== null) {
        // In team mode, same-team trails are passable
        if (this.gameMode === 'teams' && this.teamGrid[ny][nx] === p.team && p.team > 0) {
          p.x = nx; p.y = ny; p.trail.push({x:nx, y:ny});
          continue;
        }
        p.alive = false; continue;
      }

      p.x = nx; p.y = ny;
      p.trail.push({x:nx, y:ny});
      if (p.trailActive) {
        this.grid[ny][nx] = p.id;
        this.teamGrid[ny][nx] = p.team || 0;
      }
    }

    const alive = all.filter(p => p.alive);
    let gameOver = false, winnerData = null;

    if (this.gameMode === 'teams') {
      const aliveTeams = new Set(alive.filter(p => p.team > 0).map(p => p.team));
      if (aliveTeams.size <= 1) {
        gameOver = true;
        if (aliveTeams.size === 1) {
          const wt = [...aliveTeams][0];
          winnerData = {
            team: wt, name: `TEAM ${wt}`, color: TEAM_COLORS[wt],
            members: alive.filter(p => p.team === wt).map(p => p.name)
          };
        }
      }
    } else {
      if (alive.length <= 1) {
        gameOver = true;
        winnerData = alive[0] ? {id:alive[0].id, name:alive[0].name, color:alive[0].color} : null;
      }
    }

    io.to(this.code).emit('tick', {
      players: all.map(p => ({
        id:p.id, x:p.x, y:p.y, dir:p.dir, alive:p.alive,
        trailActive:p.trailActive,
        newTrail: p.trailActive && p.trail.length >= 2 ? p.trail[p.trail.length-2] : null,
      })),
    });

    if (gameOver) {
      clearInterval(this.interval); this.interval = null; this.state = 'finished';
      io.to(this.code).emit('game-over', { winner: winnerData });
    }
  }

  setDir(sid, dir) {
    const p = this.players.get(sid);
    if (p && !p.isBot && p.alive && dir !== OPP[p.dir]) p.nextDir = dir;
  }

  lobby() {
    const others = [...this.players.values()].filter(p => !p.isBot && p.id !== this.hostId);
    const allReady = others.every(p => p.ready);
    return {
      code:this.code, state:this.state, gridSize:this.gridSize, allReady,
      gameMode: this.gameMode,
      players: [...this.players.values()].map(p => ({
        id:p.id, name:p.name, color:p.color, bikeStyle:p.bikeStyle,
        customBike:p.customBike, ready:p.ready, isBot:p.isBot, team:p.team
      }))
    };
  }

  restart() {
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
    this.state = 'lobby'; this.grid = null; this.teamGrid = null;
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
  let room = null;

  socket.on('create-room', ({name}) => {
    const code = genCode();
    room = new Room(code); room.hostId = socket.id;
    room.addPlayer(socket.id, name);
    rooms.set(code, room); socket.join(code);
    socket.emit('room-created', room.lobby());
  });

  socket.on('join-room', ({code, name}) => {
    const r = rooms.get(code.toUpperCase().trim());
    if (!r) return socket.emit('room-error', 'Room not found');
    if (r.state !== 'lobby') return socket.emit('room-error', 'Game already in progress');
    if (r.players.size >= MAX_PL) return socket.emit('room-error', 'Room is full');
    r.addPlayer(socket.id, name); socket.join(r.code); room = r;
    socket.emit('room-joined', r.lobby());
    io.to(r.code).emit('lobby-update', r.lobby());
  });

  socket.on('add-bot', () => {
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    room.addBot(); io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('remove-bot', () => {
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    room.removeLastBot(); io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('set-grid-size', ({size}) => {
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    if (!Object.values(GRID_SIZES).includes(size)) return;
    room.gridSize = size;
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('set-game-mode', ({mode}) => {
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    if (!['ffa', 'teams'].includes(mode)) return;
    room.gameMode = mode;
    if (mode === 'ffa') {
      for (const p of room.players.values()) p.team = 0;
      // Restore unique colors
      const usedColors = [];
      for (const p of room.players.values()) {
        const col = COLORS.find(c => !usedColors.includes(c)) || COLORS[0];
        p.color = col; usedColors.push(col);
      }
    } else {
      let t = 1;
      for (const p of room.players.values()) {
        p.team = t;
        p.color = TEAM_COLORS[t];
        t = t % 4 + 1;
      }
    }
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('set-team', ({team}) => {
    if (!room || room.state !== 'lobby' || room.gameMode !== 'teams') return;
    if (![1,2,3,4].includes(team)) return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot) return;
    const count = [...room.players.values()].filter(q => q.team === team).length;
    if (count >= 4) return;
    p.team = team;
    p.color = TEAM_COLORS[team];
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
    const others = [...room.players.values()].filter(p => !p.isBot && p.id !== socket.id);
    if (!others.every(p => p.ready)) return;
    room.startGame();
  });

  socket.on('restart-game', () => {
    if (!room || room.hostId !== socket.id || room.state !== 'finished') return;
    room.restart();
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('pause-game', () => {
    if (!room || room.state !== 'playing') return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot) return;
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

  socket.on('turn', ({dir}) => { if (room) room.setDir(socket.id, dir); });

  socket.on('pick-color', ({color}) => {
    if (!room || room.state !== 'lobby' || room.gameMode === 'teams') return;
    if (!COLORS.includes(color)) return;
    const p = room.players.get(socket.id);
    if (!p || p.isBot || p.color === color) return;
    const taken = [...room.players.values()].some(q => q.id !== socket.id && q.color === color);
    if (taken) return;
    p.color = color;
    io.to(room.code).emit('lobby-update', room.lobby());
  });

  socket.on('toggle-trail', () => {
    if (!room) return;
    const active = room.toggleTrail(socket.id);
    if (active !== null) socket.emit('trail-status', {active});
  });

  socket.on('team-chat', ({msg}) => {
    if (!room) return;
    const p = room.players.get(socket.id);
    if (!p || !msg || typeof msg !== 'string') return;
    const text = msg.slice(0, 200).replace(/</g, '&lt;');
    if (room.gameMode === 'teams' && p.team > 0) {
      for (const [sid, q] of room.players) {
        if (!q.isBot && q.team === p.team) {
          io.to(sid).emit('team-chat', { from: p.name, color: p.color, msg: text });
        }
      }
    } else {
      io.to(room.code).emit('team-chat', { from: p.name, color: p.color, msg: text });
    }
  });

  // WebRTC signaling relay
  socket.on('webrtc-signal', ({to, signal}) => {
    if (!room) return;
    const target = room.players.get(to);
    if (!target || target.isBot) return;
    io.to(to).emit('webrtc-signal', { from: socket.id, signal });
  });

  socket.on('disconnect', () => {
    if (!room) return;
    room.removePlayer(socket.id);
    if (room.players.size === 0) { room.destroy(); rooms.delete(room.code); }
    else {
      if (room.hostId === socket.id) {
        const h = [...room.players.values()].find(p => !p.isBot);
        room.hostId = h ? h.id : [...room.players.keys()][0];
      }
      io.to(room.code).emit('lobby-update', room.lobby());
    }
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => console.log(`Listening on port ${PORT}`));

const path = require('path');
const os = require('os');
const http = require('http');
const express = require('express');
const cors = require('cors');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const engine = require('./gameEngine');

const PORT = process.env.PORT || 3000;
const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const rooms = new Map();

function getLocalIPv4() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push({ name, address: net.address });
      }
    }
  }
  const preferred =
    candidates.find((c) => c.address.startsWith('192.168.')) ||
    candidates.find((c) => c.address.startsWith('10.')) ||
    candidates[0];
  return preferred ? preferred.address : 'localhost';
}

function broadcastRoom(room) {
  for (const player of room.players) {
    if (player.socketId && player.connected) {
      io.to(player.socketId).emit('room:update', engine.sanitizeRoomForPlayer(room, player.id));
    }
  }
}

function findRoomBySocket(socketId) {
  for (const room of rooms.values()) {
    const player = room.players.find((p) => p.socketId === socketId);
    if (player) return { room, player };
  }
  return null;
}

// ==========================================
// HTTP API（QR Code、區域網路 IP、題庫資訊）
// ==========================================
app.get('/api/meta', (req, res) => {
  res.json({
    totalFoodPairs: engine.FOOD_WORD_BANK.length,
    foodCategories: engine.FOOD_CATEGORIES,
    totalMinorityQuestions: engine.MINORITY_QUESTIONS.length,
    avatars: engine.AVATARS,
    lanIp: getLocalIPv4(),
    port: Number(PORT),
  });
});

app.get('/api/qrcode', async (req, res) => {
  const targetUrl = String(req.query.url || '');
  if (!targetUrl) {
    return res.status(400).json({ error: '缺少 url 參數' });
  }
  try {
    const dataUrl = await QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0b0914',
        light: '#ffffff',
      },
    });
    res.json({ dataUrl, url: targetUrl });
  } catch (err) {
    res.status(500).json({ error: 'QR Code 產生失敗' });
  }
});

// 靜態檔案（Production / Build 後由同一個 Express Server 提供）
const distPath = path.join(__dirname, '..', 'dist');
app.use(express.static(distPath));
app.use((req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
  res.sendFile(path.join(distPath, 'index.html'), (err) => {
    if (err) {
      res.status(200).send('微醺派對屋後端運行中！請先執行 npm run build 或使用 Vite 開發伺服器。');
    }
  });
});

// ==========================================
// Socket.IO 即時連線事件
// ==========================================
io.on('connection', (socket) => {
  // 時間同步 ping（用於《誰是最後一個》視覺同步校準）
  socket.on('time:ping', (clientSentAt, cb) => {
    if (typeof cb === 'function') {
      cb({ clientSentAt, serverTime: Date.now() });
    }
  });

  // 建立房間
  socket.on('room:create', ({ playerId, name, avatar }, cb) => {
    const code = engine.generateRoomCode(rooms);
    const player = engine.createPlayer({
      id: playerId,
      socketId: socket.id,
      name,
      avatar,
    });
    const room = engine.createRoom(code, player);
    rooms.set(code, room);
    socket.join(code);

    if (typeof cb === 'function') {
      cb({ ok: true, room: engine.sanitizeRoomForPlayer(room, player.id) });
    }
  });

  // 加入或斷線重連房間
  socket.on('room:join', ({ code, playerId, name, avatar }, cb) => {
    const cleanCode = String(code || '').trim().toUpperCase();
    const room = rooms.get(cleanCode);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: '找不到這個房號，請確認後再試！' });
      return;
    }

    let existing = room.players.find((p) => p.id === playerId);
    if (existing) {
      existing.socketId = socket.id;
      existing.connected = true;
      if (name && name.trim()) existing.name = name.trim().slice(0, 12);
      if (avatar) existing.avatar = avatar;
    } else {
      if (room.players.length >= 16) {
        if (typeof cb === 'function') cb({ ok: false, error: '房間已滿（最多 16 人）！' });
        return;
      }
      existing = engine.createPlayer({
        id: playerId,
        socketId: socket.id,
        name,
        avatar,
      });
      room.players.push(existing);
    }

    // 如果原本房主斷線，恢復或移交房主
    const currentHost = room.players.find((p) => p.id === room.hostId);
    if (!currentHost || !currentHost.connected) {
      room.hostId = existing.id;
    }

    socket.join(cleanCode);
    broadcastRoom(room);
    if (typeof cb === 'function') {
      cb({ ok: true, room: engine.sanitizeRoomForPlayer(room, existing.id) });
    }
  });

  // 離開房間
  socket.on('room:leave', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    room.players = room.players.filter((p) => p.id !== player.id);
    socket.leave(room.code);

    if (room.players.length === 0) {
      rooms.delete(room.code);
      return;
    }
    if (room.hostId === player.id) {
      const nextHost = room.players.find((p) => p.connected) || room.players[0];
      room.hostId = nextHost.id;
    }
    broadcastRoom(room);
  });

  // 回到大廳
  socket.on('game:return_lobby', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (room.hostId !== player.id) return;
    room.status = 'lobby';
    room.activeGame = null;
    room.gameState = null;
    broadcastRoom(room);
  });

  // 手動幫某人加 1 杯（派對現場「指定乾杯」按鈕）
  socket.on('room:cheers', ({ targetId }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    engine.addDrink(room, targetId, 1, `被 ${player.name} 指定乾杯 🍻`);
    broadcastRoom(room);
  });

  // 啟動遊戲
  socket.on('game:start', ({ game, options }, cb) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (room.hostId !== player.id) {
      if (typeof cb === 'function') cb({ ok: false, error: '只有房主可以開始遊戲！' });
      return;
    }

    let result = { error: '未知遊戲類型' };
    if (game === 'undercover') {
      result = engine.startUndercover(room, options);
    } else if (game === 'reaction') {
      result = engine.startReaction(room, () => broadcastRoom(room));
    } else if (game === 'mines') {
      result = engine.startMines(room, options);
    } else if (game === 'minority') {
      result = engine.startMinority(room);
    }

    if (result.error) {
      if (typeof cb === 'function') cb({ ok: false, error: result.error });
      return;
    }

    broadcastRoom(room);
    if (typeof cb === 'function') cb({ ok: true });
  });

  // 《誰是臥底》操作
  socket.on('undercover:next_speaker', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    engine.advanceUndercoverSpeaker(found.room);
    broadcastRoom(found.room);
  });

  socket.on('undercover:start_vote', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (found.room.hostId !== found.player.id) return;
    engine.startUndercoverVoting(found.room);
    broadcastRoom(found.room);
  });

  socket.on('undercover:vote', ({ targetId }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (engine.castUndercoverVote(found.room, found.player.id, targetId)) {
      broadcastRoom(found.room);
    }
  });

  socket.on('undercover:finalize_vote', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (found.room.hostId !== found.player.id) return;
    engine.finalizeUndercoverVoting(found.room);
    broadcastRoom(found.room);
  });

  socket.on('undercover:next_round', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (found.room.hostId !== found.player.id) return;
    engine.nextUndercoverRound(found.room);
    broadcastRoom(found.room);
  });

  // 《誰是最後一個》提交反應時間
  socket.on('reaction:tap', ({ reactionMs, falseStart }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (engine.submitReaction(found.room, found.player.id, { reactionMs, falseStart })) {
      broadcastRoom(found.room);
    }
  });

  // 《踩地雷酒杯》選杯
  socket.on('mines:pick', ({ cupIndex }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (engine.pickMineCup(found.room, found.player.id, cupIndex)) {
      broadcastRoom(found.room);
    }
  });

  // 《少數派喝！》投票與提前揭曉
  socket.on('minority:choose', ({ choice }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (engine.submitMinorityChoice(found.room, found.player.id, choice)) {
      broadcastRoom(found.room);
    }
  });

  socket.on('minority:reveal', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    if (found.room.hostId !== found.player.id) return;
    engine.finalizeMinority(found.room);
    broadcastRoom(found.room);
  });

  // 斷線處理（保留玩家紀錄讓手機鎖屏後能無縫重連）
  socket.on('disconnect', () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    player.connected = false;
    player.socketId = null;

    const onlinePlayers = room.players.filter((p) => p.connected);
    if (onlinePlayers.length > 0 && room.hostId === player.id) {
      room.hostId = onlinePlayers[0].id;
    }
    broadcastRoom(room);

    // 若全房間無人連線超過 15 分鐘自動清理
    if (onlinePlayers.length === 0) {
      setTimeout(() => {
        const latest = rooms.get(room.code);
        if (latest && latest.players.every((p) => !p.connected)) {
          rooms.delete(room.code);
        }
      }, 15 * 60 * 1000);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLocalIPv4();
  console.log(`\n🍻 微醺派對屋已啟動！`);
  console.log(`   本機網址：http://localhost:${PORT}`);
  console.log(`   區域網路（手機掃 QR 連線）：http://${lanIp}:${PORT}`);
  console.log(`   美食跨界題庫數量：${engine.FOOD_WORD_BANK.length} 組\n`);
});

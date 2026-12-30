const { FOOD_WORD_BANK, FOOD_CATEGORIES } = require('./data/undercoverFood');
const { MINORITY_QUESTIONS } = require('./data/minorityQuestions');

const AVATARS = ['🍻', '🥃', '🍸', '🍷', '🥂', '🦊', '🐱', '🐶', '🐼', '🐸', '🦄', '🐙', '🔥', '⚡', '👑', '🍕'];

function generateRoomCode(existingRooms) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (existingRooms.has(code));
  return code;
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createRoom(code, hostPlayer) {
  return {
    code,
    hostId: hostPlayer.id,
    createdAt: Date.now(),
    players: [hostPlayer],
    status: 'lobby', // lobby | playing
    activeGame: null, // undercover | reaction | mines | minority
    gameState: null,
    usedUndercoverIds: [],
    usedMinorityIndices: [],
    history: [], // 最近的喝酒事件紀錄
  };
}

function createPlayer({ id, socketId, name, avatar }) {
  return {
    id,
    socketId,
    name: name.trim().slice(0, 12) || '派對玩家',
    avatar: avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)],
    connected: true,
    drinks: 0,
  };
}

function addDrink(room, playerId, amount, reason) {
  const p = room.players.find((pl) => pl.id === playerId);
  if (!p) return;
  p.drinks += amount;
  room.history.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    playerName: p.name,
    avatar: p.avatar,
    amount,
    reason,
    at: Date.now(),
  });
  if (room.history.length > 30) room.history.pop();
}

// ==========================================
// 1. 《誰是臥底：美食跨界版》
// ==========================================
function startUndercover(room, options = {}) {
  const players = room.players.filter((p) => p.connected);
  if (players.length < 3) {
    return { error: '《誰是臥底》至少需要 3 位在線玩家才能開始！' };
  }

  const category = options.category || '全部隨機';
  const showCategoryHint = options.showCategoryHint !== false;
  const allowBlank = Boolean(options.allowBlank) && players.length >= 4;
  let spyCount = Number(options.spyCount) || 1;
  if (players.length <= 4) spyCount = 1;
  else if (spyCount > Math.floor((players.length - 1) / 2)) {
    spyCount = Math.max(1, Math.floor((players.length - 1) / 2));
  }

  // 篩選題庫並排除已玩過
  let pool =
    category === '全部隨機'
      ? FOOD_WORD_BANK
      : FOOD_WORD_BANK.filter((item) => item.category === category);

  let available = pool.filter((item) => !room.usedUndercoverIds.includes(item.id));
  if (available.length === 0) {
    // 該分類全玩完則重置該分類紀錄
    const poolIds = new Set(pool.map((p) => p.id));
    room.usedUndercoverIds = room.usedUndercoverIds.filter((id) => !poolIds.has(id));
    available = pool;
  }

  const picked = available[Math.floor(Math.random() * available.length)];
  room.usedUndercoverIds.push(picked.id);

  // 隨機交換 A/B 誰當平民詞
  const swap = Math.random() < 0.5;
  const civilianWord = swap ? picked.a : picked.b;
  const spyWord = swap ? picked.b : picked.a;

  // 分配角色
  const shuffledIds = shuffle(players.map((p) => p.id));
  const spyIds = new Set(shuffledIds.slice(0, spyCount));
  const blankId = allowBlank ? shuffledIds[spyCount] : null;

  const roles = {};
  const aliveIds = [];
  for (const p of players) {
    aliveIds.push(p.id);
    if (spyIds.has(p.id)) {
      roles[p.id] = { role: 'spy', word: spyWord };
    } else if (p.id === blankId) {
      roles[p.id] = { role: 'blank', word: '（你是白板！靠演技硬掰）' };
    } else {
      roles[p.id] = { role: 'civilian', word: civilianWord };
    }
  }

  // 隨機決定發言順序
  const speakingOrder = shuffle(aliveIds);

  room.status = 'playing';
  room.activeGame = 'undercover';
  room.gameState = {
    phase: 'speaking', // speaking | voting | round_result | game_over
    round: 1,
    category: picked.category,
    showCategoryHint,
    civilianWord,
    spyWord,
    roles,
    aliveIds,
    eliminatedIds: [],
    speakingOrder,
    currentSpeakerIndex: 0,
    votes: {}, // voterId -> targetId
    lastResult: null,
    winner: null, // civilian | spy | blank
    drinkSummary: [],
  };

  return { ok: true };
}

function advanceUndercoverSpeaker(room) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'undercover' || gs.phase !== 'speaking') return;
  if (gs.currentSpeakerIndex + 1 < gs.speakingOrder.length) {
    gs.currentSpeakerIndex += 1;
  } else {
    gs.phase = 'voting';
    gs.votes = {};
  }
}

function startUndercoverVoting(room) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'undercover') return;
  gs.phase = 'voting';
  gs.votes = {};
}

function castUndercoverVote(room, voterId, targetId) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'undercover' || gs.phase !== 'voting') return false;
  if (!gs.aliveIds.includes(voterId) || !gs.aliveIds.includes(targetId)) return false;
  if (voterId === targetId) return false;

  gs.votes[voterId] = targetId;

  // 檢查是否所有存活且在線玩家都已投票
  const activeVoters = gs.aliveIds.filter((id) => {
    const p = room.players.find((pl) => pl.id === id);
    return p && p.connected;
  });
  const allVoted = activeVoters.every((id) => Boolean(gs.votes[id]));
  if (allVoted) {
    finalizeUndercoverVoting(room);
  }
  return true;
}

function finalizeUndercoverVoting(room) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'undercover' || gs.phase !== 'voting') return;

  const tally = {};
  for (const targetId of Object.values(gs.votes)) {
    tally[targetId] = (tally[targetId] || 0) + 1;
  }

  let maxVotes = 0;
  let topTargets = [];
  for (const [id, count] of Object.entries(tally)) {
    if (count > maxVotes) {
      maxVotes = count;
      topTargets = [id];
    } else if (count === maxVotes) {
      topTargets.push(id);
    }
  }

  const drinkSummary = [];

  // 平手：平手者各喝 1 口，無人出局進入下一輪
  if (topTargets.length !== 1 || maxVotes === 0) {
    for (const id of topTargets) {
      addDrink(room, id, 1, '臥底投票平手罰喝');
      const p = room.players.find((pl) => pl.id === id);
      if (p) drinkSummary.push(`${p.name} 平票各喝 1 口`);
    }
    gs.lastResult = {
      tie: true,
      tally,
      eliminatedId: null,
      message: topTargets.length > 1 ? '最高票平手！平票玩家各喝 1 口，進入下一輪！' : '本輪無人投票，進入下一輪！',
      drinkSummary,
    };
    gs.phase = 'round_result';
    return;
  }

  const eliminatedId = topTargets[0];
  const eliminatedPlayer = room.players.find((p) => p.id === eliminatedId);
  const roleInfo = gs.roles[eliminatedId];

  gs.aliveIds = gs.aliveIds.filter((id) => id !== eliminatedId);
  gs.eliminatedIds.push(eliminatedId);

  if (roleInfo.role === 'spy') {
    const penalty = gs.round === 1 ? 2 : 1;
    addDrink(room, eliminatedId, penalty, gs.round === 1 ? '第一輪被秒抓臥底！加罰 2 杯' : '臥底被抓喝 1 杯');
    drinkSummary.push(
      `🕵️ ${eliminatedPlayer?.name} 是臥底！${gs.round === 1 ? '第一輪秒殺加罰 2 杯！' : '罰喝 1 杯！'}`
    );
  } else if (roleInfo.role === 'blank') {
    addDrink(room, eliminatedId, 1, '白板被抓喝 1 杯');
    drinkSummary.push(`🃏 ${eliminatedPlayer?.name} 是白板！罰喝 1 杯！`);
  } else {
    // 投錯平民：投給他的人各喝 1 口
    for (const [voterId, targetId] of Object.entries(gs.votes)) {
      if (targetId === eliminatedId) {
        addDrink(room, voterId, 1, `誤殺平民 ${eliminatedPlayer?.name}`);
        const vp = room.players.find((pl) => pl.id === voterId);
        if (vp) drinkSummary.push(`${vp.name} 投錯平民，罰喝 1 口`);
      }
    }
  }

  // 勝負判斷
  const aliveSpies = gs.aliveIds.filter((id) => gs.roles[id].role === 'spy');
  const aliveBlanks = gs.aliveIds.filter((id) => gs.roles[id].role === 'blank');
  const aliveCivilians = gs.aliveIds.filter((id) => gs.roles[id].role === 'civilian');

  if (aliveSpies.length === 0 && aliveBlanks.length === 0) {
    gs.winner = 'civilian';
    gs.phase = 'game_over';
  } else if (aliveCivilians.length <= 1 || gs.aliveIds.length <= 2) {
    gs.winner = aliveSpies.length > 0 ? 'spy' : 'blank';
    gs.phase = 'game_over';
    // 平民全員罰喝
    for (const [id, info] of Object.entries(gs.roles)) {
      if (info.role === 'civilian') {
        addDrink(room, id, 1, '臥底成功潛伏！平民全員罰喝');
      }
    }
    drinkSummary.push('🔥 臥底逆轉勝！全場平民一起喝 1 杯！');
  } else {
    gs.phase = 'round_result';
  }

  gs.lastResult = {
    tie: false,
    tally,
    eliminatedId,
    eliminatedRole: roleInfo.role,
    message:
      roleInfo.role === 'spy'
        ? `抓到臥底！${eliminatedPlayer?.name} 出局！`
        : roleInfo.role === 'blank'
          ? `抓到白板！${eliminatedPlayer?.name} 出局！`
          : `慘了！${eliminatedPlayer?.name} 是無辜平民！`,
    drinkSummary,
  };
}

function nextUndercoverRound(room) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'undercover' || gs.phase !== 'round_result') return;
  gs.round += 1;
  gs.speakingOrder = shuffle(gs.aliveIds);
  gs.currentSpeakerIndex = 0;
  gs.votes = {};
  gs.phase = 'speaking';
}

// ==========================================
// 2. 《誰是最後一個》（公平同步毫秒反應測試）
// ==========================================
function startReaction(room, onTimeoutFinalize) {
  const players = room.players.filter((p) => p.connected);
  if (players.length < 2) {
    return { error: '《誰是最後一個》至少需要 2 位在線玩家！' };
  }

  const delayMs = 2600 + Math.floor(Math.random() * 3800); // 2.6 ~ 6.4 秒隨機
  const goAt = Date.now() + delayMs;
  const roundId = `rx-${Date.now()}`;

  room.status = 'playing';
  room.activeGame = 'reaction';
  room.gameState = {
    roundId,
    phase: 'armed', // armed | result
    startedAt: Date.now(),
    goAt,
    delayMs,
    participantIds: players.map((p) => p.id),
    submissions: {}, // playerId -> { reactionMs, falseStart, at }
    rankings: [],
    drinkSummary: [],
  };

  // 保底超時結算（變綠後 6 秒還沒按就自動結算）
  setTimeout(() => {
    if (
      room.activeGame === 'reaction' &&
      room.gameState &&
      room.gameState.roundId === roundId &&
      room.gameState.phase === 'armed'
    ) {
      finalizeReaction(room);
      if (onTimeoutFinalize) onTimeoutFinalize();
    }
  }, delayMs + 6000);

  return { ok: true };
}

function submitReaction(room, playerId, { reactionMs, falseStart }) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'reaction' || gs.phase !== 'armed') return false;
  if (!gs.participantIds.includes(playerId)) return false;
  if (gs.submissions[playerId]) return false;

  const cleanMs = falseStart
    ? null
    : Math.max(40, Math.min(9999, Math.round(Number(reactionMs) || 9999)));

  gs.submissions[playerId] = {
    falseStart: Boolean(falseStart),
    reactionMs: cleanMs,
    at: Date.now(),
  };

  const allDone = gs.participantIds.every((id) => Boolean(gs.submissions[id]));
  if (allDone) {
    finalizeReaction(room);
  }
  return true;
}

function finalizeReaction(room) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'reaction' || gs.phase === 'result') return;

  const valid = [];
  const falseStarters = [];
  const timeouts = [];

  for (const id of gs.participantIds) {
    const p = room.players.find((pl) => pl.id === id);
    const sub = gs.submissions[id];
    const base = {
      playerId: id,
      name: p?.name || '玩家',
      avatar: p?.avatar || '🍻',
    };
    if (!sub) {
      timeouts.push({ ...base, status: 'timeout', reactionMs: null });
    } else if (sub.falseStart) {
      falseStarters.push({ ...base, status: 'false_start', reactionMs: null });
    } else {
      valid.push({ ...base, status: 'ok', reactionMs: sub.reactionMs });
    }
  }

  valid.sort((a, b) => a.reactionMs - b.reactionMs);
  const rankings = [...valid, ...timeouts, ...falseStarters];
  const drinkSummary = [];

  for (const fs of falseStarters) {
    addDrink(room, fs.playerId, 2, '反應測試搶跑！罰 2 口');
    drinkSummary.push(`🚨 ${fs.name} 偷跑搶按！直接罰喝 2 口！`);
  }

  for (const to of timeouts) {
    addDrink(room, to.playerId, 1, '反應測試發呆超時');
    drinkSummary.push(`💤 ${to.name} 睡著沒按，罰喝 1 口！`);
  }

  // 若沒人超時，最慢的合法玩家喝 1 口（且至少有 2 人有效，或所有人中最後一名）
  if (timeouts.length === 0 && valid.length >= 2) {
    const slowest = valid[valid.length - 1];
    addDrink(room, slowest.playerId, 1, `手速墊底 (${slowest.reactionMs}ms)`);
    drinkSummary.push(`🐢 ${slowest.name} 全場最慢（${slowest.reactionMs} ms），罰喝 1 口！`);
  }

  gs.rankings = rankings;
  gs.drinkSummary = drinkSummary;
  gs.phase = 'result';
}

// ==========================================
// 3. 《踩地雷酒杯》（俄羅斯轉盤）
// ==========================================
function startMines(room, options = {}) {
  const players = room.players.filter((p) => p.connected);
  if (players.length < 2) {
    return { error: '《踩地雷酒杯》至少需要 2 位在線玩家！' };
  }

  const cupCount = [9, 12, 16].includes(Number(options.cupCount)) ? Number(options.cupCount) : 12;
  const maxPoisons = Math.max(1, Math.min(3, Number(options.poisonCount) || 2));

  const indices = shuffle(Array.from({ length: cupCount }, (_, i) => i));
  const poisonSet = new Set(indices.slice(0, maxPoisons));
  const bonusIndex = indices[maxPoisons]; // 1 杯幸運指定卡
  const reverseIndex = indices[maxPoisons + 1]; // 1 杯反轉順序

  const cups = Array.from({ length: cupCount }, (_, i) => {
    let type = 'safe';
    if (poisonSet.has(i)) type = 'poison';
    else if (i === bonusIndex) type = 'assign';
    else if (i === reverseIndex) type = 'reverse';
    return {
      index: i,
      revealed: false,
      type,
      openedBy: null,
    };
  });

  const turnOrder = shuffle(players.map((p) => p.id));

  room.status = 'playing';
  room.activeGame = 'mines';
  room.gameState = {
    phase: 'playing', // playing | game_over
    cups,
    poisonTotal: maxPoisons,
    poisonsFound: 0,
    turnOrder,
    currentTurnIndex: 0,
    direction: 1,
    lastEvent: '輪流挑選酒杯，千萬別喝到毒藥！',
  };

  return { ok: true };
}

function pickMineCup(room, playerId, cupIndex) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'mines' || gs.phase !== 'playing') return false;

  const currentPlayerId = gs.turnOrder[gs.currentTurnIndex];
  if (currentPlayerId !== playerId) return false;

  const cup = gs.cups[cupIndex];
  if (!cup || cup.revealed) return false;

  const player = room.players.find((p) => p.id === playerId);
  cup.revealed = true;
  cup.openedBy = { id: playerId, name: player?.name || '玩家', avatar: player?.avatar || '🍻' };

  if (cup.type === 'poison') {
    gs.poisonsFound += 1;
    addDrink(room, playerId, 1, '踩到毒藥酒杯！');
    gs.lastEvent = `☠️ 碰！${player?.name} 喝到毒藥酒杯！直接罰喝 1 杯！`;
    if (gs.poisonsFound >= gs.poisonTotal) {
      gs.phase = 'game_over';
      // 揭曉所有未開杯子
      gs.cups.forEach((c) => {
        c.revealed = true;
      });
      return true;
    }
  } else if (cup.type === 'assign') {
    gs.lastEvent = `🎁 幸運卡！${player?.name} 安全過關，並可現場指定一人喝 1 口！`;
  } else if (cup.type === 'reverse') {
    gs.direction *= -1;
    gs.lastEvent = `🔄 順序反轉！${player?.name} 安全過關，回合方向反轉！`;
  } else {
    gs.lastEvent = `✨ ${player?.name} 選到安全酒杯，驚險過關！`;
  }

  // 推進下一位玩家
  const len = gs.turnOrder.length;
  gs.currentTurnIndex = (gs.currentTurnIndex + gs.direction + len) % len;
  return true;
}

// ==========================================
// 4. 《少數派喝！》（極端二選一）
// ==========================================
function startMinority(room) {
  const players = room.players.filter((p) => p.connected);
  if (players.length < 2) {
    return { error: '《少數派喝！》至少需要 2 位在線玩家！' };
  }

  let available = MINORITY_QUESTIONS.map((_, idx) => idx).filter(
    (idx) => !room.usedMinorityIndices.includes(idx)
  );
  if (available.length === 0) {
    room.usedMinorityIndices = [];
    available = MINORITY_QUESTIONS.map((_, idx) => idx);
  }

  const pickedIdx = available[Math.floor(Math.random() * available.length)];
  room.usedMinorityIndices.push(pickedIdx);
  const q = MINORITY_QUESTIONS[pickedIdx];

  room.status = 'playing';
  room.activeGame = 'minority';
  room.gameState = {
    phase: 'voting', // voting | result
    question: q,
    participantIds: players.map((p) => p.id),
    choices: {}, // playerId -> 'A' | 'B'
    result: null,
  };

  return { ok: true };
}

function submitMinorityChoice(room, playerId, choice) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'minority' || gs.phase !== 'voting') return false;
  if (choice !== 'A' && choice !== 'B') return false;
  if (!gs.participantIds.includes(playerId)) return false;

  gs.choices[playerId] = choice;

  const activeIds = gs.participantIds.filter((id) => {
    const p = room.players.find((pl) => pl.id === id);
    return p && p.connected;
  });

  if (activeIds.every((id) => Boolean(gs.choices[id]))) {
    finalizeMinority(room);
  }
  return true;
}

function finalizeMinority(room) {
  const gs = room.gameState;
  if (!gs || room.activeGame !== 'minority' || gs.phase === 'result') return;

  const teamA = [];
  const teamB = [];
  for (const [id, choice] of Object.entries(gs.choices)) {
    const p = room.players.find((pl) => pl.id === id);
    const info = { id, name: p?.name || '玩家', avatar: p?.avatar || '🍻' };
    if (choice === 'A') teamA.push(info);
    else teamB.push(info);
  }

  let verdict = '';
  let losingSide = null;
  const drinkSummary = [];

  if (teamA.length === 0 || teamB.length === 0) {
    verdict = '🎉 全場超有默契！全員安全免喝！';
  } else if (teamA.length === teamB.length) {
    losingSide = 'TIE';
    verdict = '🍻 居然平手！全場乾杯各喝 1 口！';
    for (const p of [...teamA, ...teamB]) {
      addDrink(room, p.id, 1, '少數派投票平手全場喝');
    }
    drinkSummary.push('全場平手，所有人一起喝 1 口！');
  } else if (teamA.length < teamB.length) {
    losingSide = 'A';
    verdict = `🍻 選項 A 是少數派（${teamA.length} vs ${teamB.length}）！選 A 的人通通喝！`;
    for (const p of teamA) {
      addDrink(room, p.id, 1, '少數派落敗');
      drinkSummary.push(`${p.name} 罰喝 1 口`);
    }
  } else {
    losingSide = 'B';
    verdict = `🍻 選項 B 是少數派（${teamB.length} vs ${teamA.length}）！選 B 的人通通喝！`;
    for (const p of teamB) {
      addDrink(room, p.id, 1, '少數派落敗');
      drinkSummary.push(`${p.name} 罰喝 1 口`);
    }
  }

  gs.result = {
    teamA,
    teamB,
    losingSide,
    verdict,
    drinkSummary,
  };
  gs.phase = 'result';
}

// ==========================================
// 依玩家視角裁切房間狀態（隱藏秘密底牌與未揭曉毒藥）
// ==========================================
function sanitizeRoomForPlayer(room, viewerId) {
  const base = {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    activeGame: room.activeGame,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      drinks: p.drinks,
      isHost: p.id === room.hostId,
    })),
    history: room.history.slice(0, 12),
    gameState: null,
  };

  if (!room.gameState) return base;

  if (room.activeGame === 'undercover') {
    const gs = room.gameState;
    const isOver = gs.phase === 'game_over';
    const myRole = gs.roles[viewerId] || null;
    base.gameState = {
      phase: gs.phase,
      round: gs.round,
      category: gs.showCategoryHint || isOver ? gs.category : '盲抽隱藏類別',
      showCategoryHint: gs.showCategoryHint,
      aliveIds: gs.aliveIds,
      eliminatedIds: gs.eliminatedIds,
      speakingOrder: gs.speakingOrder,
      currentSpeakerIndex: gs.currentSpeakerIndex,
      myWord: myRole ? myRole.word : null,
      myRoleType: isOver ? myRole?.role : myRole?.role === 'blank' ? 'blank' : 'hidden',
      votedPlayerIds: Object.keys(gs.votes),
      myVote: gs.votes[viewerId] || null,
      lastResult: gs.lastResult,
      winner: gs.winner,
      revealAll: isOver
        ? {
            civilianWord: gs.civilianWord,
            spyWord: gs.spyWord,
            roles: gs.roles,
          }
        : null,
    };
  } else if (room.activeGame === 'reaction') {
    const gs = room.gameState;
    base.gameState = {
      roundId: gs.roundId,
      phase: gs.phase,
      goAt: gs.goAt,
      serverNow: Date.now(),
      participantIds: gs.participantIds,
      submittedIds: Object.keys(gs.submissions),
      mySubmission: gs.submissions[viewerId] || null,
      rankings: gs.phase === 'result' ? gs.rankings : [],
      drinkSummary: gs.phase === 'result' ? gs.drinkSummary : [],
    };
  } else if (room.activeGame === 'mines') {
    const gs = room.gameState;
    base.gameState = {
      phase: gs.phase,
      poisonTotal: gs.poisonTotal,
      poisonsFound: gs.poisonsFound,
      turnOrder: gs.turnOrder,
      currentTurnIndex: gs.currentTurnIndex,
      currentPlayerId: gs.turnOrder[gs.currentTurnIndex],
      direction: gs.direction,
      lastEvent: gs.lastEvent,
      cups: gs.cups.map((c) => ({
        index: c.index,
        revealed: c.revealed,
        type: c.revealed ? c.type : 'hidden',
        openedBy: c.openedBy,
      })),
    };
  } else if (room.activeGame === 'minority') {
    const gs = room.gameState;
    base.gameState = {
      phase: gs.phase,
      question: gs.question,
      participantIds: gs.participantIds,
      votedIds: Object.keys(gs.choices),
      myChoice: gs.choices[viewerId] || null,
      result: gs.phase === 'result' ? gs.result : null,
    };
  }

  return base;
}

module.exports = {
  AVATARS,
  FOOD_WORD_BANK,
  FOOD_CATEGORIES,
  MINORITY_QUESTIONS,
  generateRoomCode,
  createRoom,
  createPlayer,
  addDrink,
  startUndercover,
  advanceUndercoverSpeaker,
  startUndercoverVoting,
  castUndercoverVote,
  finalizeUndercoverVoting,
  nextUndercoverRound,
  startReaction,
  submitReaction,
  finalizeReaction,
  startMines,
  pickMineCup,
  startMinority,
  submitMinorityChoice,
  finalizeMinority,
  sanitizeRoomForPlayer,
};

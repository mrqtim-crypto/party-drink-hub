import { FOOD_WORD_BANK } from './undercoverFood';

export const AVATARS = ['🍻', '🥃', '🍸', '🍷', '🥂', '🦊', '🐱', '🐶', '🐼', '🐸', '🦄', '🔥'];

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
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

export function createPlayer({ id, name, avatar }) {
  return {
    id,
    name: (name || '').trim().slice(0, 12) || '派對玩家',
    avatar: avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)],
    connected: true,
    drinks: 0,
  };
}

export function createRoom(code, hostPlayer) {
  return {
    code,
    hostId: hostPlayer.id,
    players: [hostPlayer],
    status: 'lobby', // lobby | playing
    gameState: null,
    usedWordIds: [],
    history: [],
  };
}

export function addDrink(room, playerId, amount, reason) {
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

export function startUndercover(room, options = {}) {
  const players = room.players.filter((p) => p.connected);
  if (players.length < 3) {
    return { error: '《誰是臥底》至少需要 3 位在線玩家才能開始！' };
  }

  const category = options.category || '跨界神配對';
  const showCategoryHint = options.showCategoryHint !== false;
  const allowBlank = Boolean(options.allowBlank) && players.length >= 4;
  let spyCount = Number(options.spyCount) || 1;
  if (players.length <= 4) spyCount = 1;
  else if (spyCount > Math.floor((players.length - 1) / 2)) {
    spyCount = Math.max(1, Math.floor((players.length - 1) / 2));
  }

  let pool =
    category === '全部隨機'
      ? FOOD_WORD_BANK
      : FOOD_WORD_BANK.filter((item) => item.category === category);

  let available = pool.filter((item) => !room.usedWordIds.includes(item.id));
  if (available.length === 0) {
    const poolIds = new Set(pool.map((p) => p.id));
    room.usedWordIds = room.usedWordIds.filter((id) => !poolIds.has(id));
    available = pool;
  }

  const picked = available[Math.floor(Math.random() * available.length)];
  room.usedWordIds.push(picked.id);

  const swap = Math.random() < 0.5;
  const civilianWord = swap ? picked.a : picked.b;
  const spyWord = swap ? picked.b : picked.a;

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

  const speakingOrder = shuffle(aliveIds);

  room.status = 'playing';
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
    votes: {},
    lastResult: null,
    winner: null,
  };

  return { ok: true };
}

export function advanceSpeaker(room) {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'speaking') return;
  if (gs.currentSpeakerIndex + 1 < gs.speakingOrder.length) {
    gs.currentSpeakerIndex += 1;
  } else {
    gs.phase = 'voting';
    gs.votes = {};
  }
}

export function startVoting(room) {
  const gs = room.gameState;
  if (!gs) return;
  gs.phase = 'voting';
  gs.votes = {};
}

export function castVote(room, voterId, targetId) {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'voting') return false;
  if (!gs.aliveIds.includes(voterId) || !gs.aliveIds.includes(targetId)) return false;
  if (voterId === targetId) return false;

  gs.votes[voterId] = targetId;

  const activeVoters = gs.aliveIds.filter((id) => {
    const p = room.players.find((pl) => pl.id === id);
    return p && p.connected;
  });
  if (activeVoters.every((id) => Boolean(gs.votes[id]))) {
    finalizeVoting(room);
  }
  return true;
}

export function finalizeVoting(room) {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'voting') return;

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
      message:
        topTargets.length > 1
          ? '最高票平手！平票玩家各喝 1 口，進入下一輪！'
          : '本輪無人投票，進入下一輪！',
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
    addDrink(
      room,
      eliminatedId,
      penalty,
      gs.round === 1 ? '第一輪被秒抓臥底！加罰 2 杯' : '臥底被抓喝 1 杯'
    );
    drinkSummary.push(
      `🕵️ ${eliminatedPlayer?.name} 是臥底！${gs.round === 1 ? '第一輪秒殺加罰 2 杯！' : '罰喝 1 杯！'}`
    );
  } else if (roleInfo.role === 'blank') {
    addDrink(room, eliminatedId, 1, '白板被抓喝 1 杯');
    drinkSummary.push(`🃏 ${eliminatedPlayer?.name} 是白板！罰喝 1 杯！`);
  } else {
    for (const [voterId, targetId] of Object.entries(gs.votes)) {
      if (targetId === eliminatedId) {
        addDrink(room, voterId, 1, `誤殺平民 ${eliminatedPlayer?.name}`);
        const vp = room.players.find((pl) => pl.id === voterId);
        if (vp) drinkSummary.push(`${vp.name} 投錯平民，罰喝 1 口`);
      }
    }
  }

  const aliveSpies = gs.aliveIds.filter((id) => gs.roles[id].role === 'spy');
  const aliveBlanks = gs.aliveIds.filter((id) => gs.roles[id].role === 'blank');
  const aliveCivilians = gs.aliveIds.filter((id) => gs.roles[id].role === 'civilian');

  if (aliveSpies.length === 0 && aliveBlanks.length === 0) {
    gs.winner = 'civilian';
    gs.phase = 'game_over';
  } else if (aliveCivilians.length <= 1 || gs.aliveIds.length <= 2) {
    gs.winner = aliveSpies.length > 0 ? 'spy' : 'blank';
    gs.phase = 'game_over';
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

export function nextRound(room) {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'round_result') return;
  gs.round += 1;
  gs.speakingOrder = shuffle(gs.aliveIds);
  gs.currentSpeakerIndex = 0;
  gs.votes = {};
  gs.phase = 'speaking';
}

export function sanitizeRoomForPlayer(room, viewerId) {
  const gs = room.gameState;
  const isOver = gs?.phase === 'game_over';
  const myRole = gs?.roles?.[viewerId] || null;

  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    usedCount: room.usedWordIds.length,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      drinks: p.drinks,
      isHost: p.id === room.hostId,
    })),
    history: room.history.slice(0, 12),
    gameState: gs
      ? {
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
        }
      : null,
  };
}

import { FOOD_WORD_BANK } from './undercoverFood.js';

export const MAX_PLAYERS = 16;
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

export function getMaxSpyCount(playerCount) {
  if (playerCount <= 4) return 1;
  if (playerCount <= 7) return 2;
  if (playerCount <= 11) return 3;
  return 4;
}

export function createPlayer({ id, name, avatar }) {
  return {
    id,
    name: (name || '').trim().slice(0, 12) || '派對玩家',
    avatar: avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)],
    connected: true,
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
    roundNumber: 0,
  };
}

export function startUndercover(room, options = {}) {
  const players = room.players.filter((p) => p.connected);
  if (players.length < 3) {
    return { error: '《誰是臥底》至少需要 3 位在線玩家才能發牌！' };
  }

  const category = options.category || '跨界神配對';
  const showCategoryHint = options.showCategoryHint !== false;
  const allowBlank = Boolean(options.allowBlank) && players.length >= 4;
  const maxSpy = getMaxSpyCount(players.length);
  const spyCount = Math.max(1, Math.min(maxSpy, Number(options.spyCount) || 1));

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
  room.roundNumber += 1;

  const swap = Math.random() < 0.5;
  const civilianWord = swap ? picked.a : picked.b;
  const spyWord = swap ? picked.b : picked.a;

  const shuffledIds = shuffle(players.map((p) => p.id));
  const spyIds = new Set(shuffledIds.slice(0, spyCount));
  const blankId = allowBlank ? shuffledIds[spyCount] : null;

  const roles = {};
  const participantIds = [];
  for (const p of players) {
    participantIds.push(p.id);
    if (spyIds.has(p.id)) {
      roles[p.id] = { role: 'spy', word: spyWord };
    } else if (p.id === blankId) {
      roles[p.id] = { role: 'blank', word: '（你是白板！靠演技硬掰）' };
    } else {
      roles[p.id] = { role: 'civilian', word: civilianWord };
    }
  }

  const firstSpeakerId = participantIds[Math.floor(Math.random() * participantIds.length)];

  room.status = 'playing';
  room.gameState = {
    dealId: `deal-${Date.now()}`,
    roundNumber: room.roundNumber,
    phase: 'dealt', // dealt | revealed
    category: picked.category,
    showCategoryHint,
    spyCount,
    hasBlank: Boolean(blankId),
    civilianWord,
    spyWord,
    roles,
    participantIds,
    firstSpeakerId,
  };

  return { ok: true };
}

export function revealRound(room) {
  if (!room.gameState) return;
  room.gameState.phase = 'revealed';
}

export function sanitizeRoomForPlayer(room, viewerId) {
  const gs = room.gameState;
  const isRevealed = gs?.phase === 'revealed';
  const myRole = gs?.roles?.[viewerId] || null;

  // 在大廳只保留在線玩家顯示，避免離線幽靈名牌干擾
  const visiblePlayers =
    room.status === 'lobby'
      ? room.players.filter((p) => p.connected)
      : room.players;

  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    usedCount: room.usedWordIds.length,
    maxPlayers: MAX_PLAYERS,
    players: visiblePlayers.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      isHost: p.id === room.hostId,
    })),
    gameState: gs
      ? {
          dealId: gs.dealId,
          roundNumber: gs.roundNumber,
          phase: gs.phase,
          category: gs.showCategoryHint || isRevealed ? gs.category : '盲抽隱藏類別',
          showCategoryHint: gs.showCategoryHint,
          spyCount: gs.spyCount,
          hasBlank: gs.hasBlank,
          participantIds: gs.participantIds,
          firstSpeakerId: gs.firstSpeakerId,
          myWord: myRole ? myRole.word : null,
          myIsBlank: myRole?.role === 'blank',
          revealAll: isRevealed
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

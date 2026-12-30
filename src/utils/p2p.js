import Peer from 'peerjs';
import * as engine from '../game/undercoverEngine';

const PEER_PREFIX = 'pdh-uc-';
const PLAYER_ID_KEY = 'party_uc_player_id';
const PLAYER_NAME_KEY = 'party_uc_player_name';
const PLAYER_AVATAR_KEY = 'party_uc_player_avatar';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

export function getOrCreatePlayerId() {
  let id = localStorage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

export function getSavedProfile() {
  return {
    name: localStorage.getItem(PLAYER_NAME_KEY) || '',
    avatar: localStorage.getItem(PLAYER_AVATAR_KEY) || '🍻',
  };
}

export function saveProfile(name, avatar) {
  if (name) localStorage.setItem(PLAYER_NAME_KEY, name);
  if (avatar) localStorage.setItem(PLAYER_AVATAR_KEY, avatar);
}

class PartyP2PClient {
  constructor() {
    this.peer = null;
    this.isHost = false;
    this.room = null;
    this.hostConn = null;
    this.guestConns = new Map(); // playerId -> DataConnection
    this.playerId = getOrCreatePlayerId();
    this.listeners = new Set();
    this.statusListeners = new Set();
  }

  onRoomUpdate(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  onStatus(cb) {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  notifyStatus(msg) {
    this.statusListeners.forEach((cb) => cb(msg));
  }

  broadcastRoom() {
    if (!this.isHost || !this.room) return;
    // 更新房主自己畫面
    const hostView = engine.sanitizeRoomForPlayer(this.room, this.playerId);
    this.listeners.forEach((cb) => cb(hostView));

    // 推播專屬裁切狀態給每位已連線玩家（絕不外洩別人底牌）
    for (const [pid, conn] of this.guestConns.entries()) {
      if (conn && conn.open) {
        conn.send({
          type: 'room:update',
          room: engine.sanitizeRoomForPlayer(this.room, pid),
        });
      }
    }
  }

  destroy() {
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    for (const conn of this.guestConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConns.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.isHost = false;
    this.room = null;
  }

  // ==========================================
  // 房主開房（瀏覽器即主機）
  // ==========================================
  createRoom({ name, avatar }) {
    this.destroy();
    return new Promise((resolve, reject) => {
      let attempts = 0;

      const tryOpen = () => {
        attempts += 1;
        const code = engine.generateRoomCode();
        const peer = new Peer(`${PEER_PREFIX}${code}`, {
          config: ICE_CONFIG,
          debug: 0,
        });

        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            peer.destroy();
            reject(new Error('連線信令伺服器超時，請檢查網路後再試！'));
          }
        }, 12000);

        peer.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);

          this.peer = peer;
          this.isHost = true;
          const hostPlayer = engine.createPlayer({ id: this.playerId, name, avatar });
          this.room = engine.createRoom(code, hostPlayer);

          peer.on('connection', (conn) => this.handleIncomingGuest(conn));
          peer.on('disconnected', () => {
            this.notifyStatus('信令伺服器暫時斷線，嘗試自動重連中...');
            try {
              peer.reconnect();
            } catch {
              // ignore
            }
          });

          this.broadcastRoom();
          resolve(engine.sanitizeRoomForPlayer(this.room, this.playerId));
        });

        peer.on('error', (err) => {
          if (settled) return;
          clearTimeout(timer);
          peer.destroy();
          if (err.type === 'unavailable-id' && attempts < 5) {
            tryOpen();
          } else {
            settled = true;
            reject(new Error('建立房間失敗，請稍後再試！'));
          }
        });
      };

      tryOpen();
    });
  }

  handleIncomingGuest(conn) {
    let boundPlayerId = null;

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object' || !this.room) return;

      if (msg.type === 'join') {
        const { playerId, name, avatar } = msg;
        if (!playerId) return;

        let existing = this.room.players.find((p) => p.id === playerId);
        if (existing) {
          existing.connected = true;
          if (name && name.trim()) existing.name = name.trim().slice(0, 12);
          if (avatar) existing.avatar = avatar;
        } else {
          if (this.room.players.length >= 16) {
            conn.send({ type: 'join:error', error: '房間已滿（最多 16 人）！' });
            return;
          }
          existing = engine.createPlayer({ id: playerId, name, avatar });
          this.room.players.push(existing);
        }

        boundPlayerId = playerId;
        this.guestConns.set(playerId, conn);
        conn.send({
          type: 'join:ok',
          room: engine.sanitizeRoomForPlayer(this.room, playerId),
        });
        this.broadcastRoom();
        return;
      }

      if (!boundPlayerId) return;
      this.handleAction(boundPlayerId, msg.type, msg.payload || {});
    });

    const handleDisconnect = () => {
      if (!boundPlayerId || !this.room) return;
      if (this.guestConns.get(boundPlayerId) === conn) {
        this.guestConns.delete(boundPlayerId);
        const p = this.room.players.find((pl) => pl.id === boundPlayerId);
        if (p) p.connected = false;
        this.broadcastRoom();
      }
    };

    conn.on('close', handleDisconnect);
    conn.on('error', handleDisconnect);
  }

  // ==========================================
  // 玩家掃碼／輸入房號加入
  // ==========================================
  joinRoom({ code, name, avatar }) {
    this.destroy();
    const cleanCode = String(code || '').trim().toUpperCase();

    return new Promise((resolve, reject) => {
      const peer = new Peer({
        config: ICE_CONFIG,
        debug: 0,
      });

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          peer.destroy();
          reject(new Error('找不到房間或連線超時，請確認房號正確且房主頁面保持開啟！'));
        }
      }, 12000);

      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, {
          reliable: true,
        });

        conn.on('open', () => {
          conn.send({
            type: 'join',
            playerId: this.playerId,
            name,
            avatar,
          });
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'join:ok') {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              this.peer = peer;
              this.isHost = false;
              this.hostConn = conn;
              this.listeners.forEach((cb) => cb(msg.room));
              resolve(msg.room);
            }
          } else if (msg.type === 'join:error') {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              peer.destroy();
              reject(new Error(msg.error || '加入房間失敗'));
            }
          } else if (msg.type === 'room:update') {
            this.listeners.forEach((cb) => cb(msg.room));
          }
        });

        conn.on('close', () => {
          if (settled) {
            this.notifyStatus('與房主的連線已中斷（可能房主關閉了頁面），可重新整理或重新加入。');
          }
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            peer.destroy();
            reject(new Error('無法連線到房主，請確認房號是否正確！'));
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          peer.destroy();
          if (err.type === 'peer-unavailable') {
            reject(new Error(`找不到房號 ${cleanCode}，請確認房主已開房！`));
          } else {
            reject(new Error('連線失敗，請檢查網路後再試！'));
          }
        }
      });
    });
  }

  // ==========================================
  // 統一操作入口（房主本地執行，玩家透過 WebRTC 送給房主）
  // ==========================================
  sendAction(type, payload = {}) {
    if (this.isHost) {
      return this.handleAction(this.playerId, type, payload);
    }
    if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type, payload });
      return { ok: true };
    }
    return { error: '尚未連線到房主' };
  }

  handleAction(actorId, type, payload) {
    if (!this.room) return { error: '房間不存在' };
    const isActorHost = actorId === this.room.hostId;

    if (type === 'room:cheers') {
      const actor = this.room.players.find((p) => p.id === actorId);
      engine.addDrink(this.room, payload.targetId, 1, `被 ${actor?.name || '朋友'} 指定乾杯 🍻`);
      this.broadcastRoom();
      return { ok: true };
    }

    if (type === 'room:kick' && isActorHost) {
      const targetId = payload.targetId;
      if (targetId && targetId !== this.room.hostId) {
        const conn = this.guestConns.get(targetId);
        if (conn) {
          try {
            conn.close();
          } catch {
            // ignore
          }
          this.guestConns.delete(targetId);
        }
        this.room.players = this.room.players.filter((p) => p.id !== targetId);
        this.broadcastRoom();
      }
      return { ok: true };
    }

    if (type === 'game:start' && isActorHost) {
      const res = engine.startUndercover(this.room, payload.options || {});
      if (res.error) return res;
      this.broadcastRoom();
      return { ok: true };
    }

    if (type === 'game:return_lobby' && isActorHost) {
      this.room.status = 'lobby';
      this.room.gameState = null;
      this.broadcastRoom();
      return { ok: true };
    }

    if (type === 'undercover:next_speaker') {
      engine.advanceSpeaker(this.room);
      this.broadcastRoom();
      return { ok: true };
    }

    if (type === 'undercover:start_vote' && isActorHost) {
      engine.startVoting(this.room);
      this.broadcastRoom();
      return { ok: true };
    }

    if (type === 'undercover:vote') {
      if (engine.castVote(this.room, actorId, payload.targetId)) {
        this.broadcastRoom();
      }
      return { ok: true };
    }

    if (type === 'undercover:finalize_vote' && isActorHost) {
      engine.finalizeVoting(this.room);
      this.broadcastRoom();
      return { ok: true };
    }

    if (type === 'undercover:next_round' && isActorHost) {
      engine.nextRound(this.room);
      this.broadcastRoom();
      return { ok: true };
    }

    return { ok: true };
  }
}

export const partyClient = new PartyP2PClient();

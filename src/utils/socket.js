import { io } from 'socket.io-client';

const PLAYER_ID_KEY = 'party_drink_player_id';
const PLAYER_NAME_KEY = 'party_drink_player_name';
const PLAYER_AVATAR_KEY = 'party_drink_player_avatar';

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

export const socket = io(window.location.origin, {
  autoConnect: true,
  reconnection: true,
  reconnectionDelay: 600,
});

// 估算 Server 與本機時間差（serverTime - clientTime）
export function syncServerClock() {
  return new Promise((resolve) => {
    const samples = [];
    let count = 0;

    const pingOnce = () => {
      const sentAt = Date.now();
      socket.emit('time:ping', sentAt, (res) => {
        if (res && typeof res.serverTime === 'number') {
          const rtt = Date.now() - sentAt;
          const estimatedOffset = res.serverTime + rtt / 2 - Date.now();
          samples.push(estimatedOffset);
        }
        count += 1;
        if (count < 3) {
          setTimeout(pingOnce, 120);
        } else if (samples.length > 0) {
          samples.sort((a, b) => a - b);
          resolve(samples[Math.floor(samples.length / 2)]);
        } else {
          resolve(0);
        }
      });
    };

    pingOnce();
  });
}

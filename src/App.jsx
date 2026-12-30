import React, { useEffect, useMemo, useState } from 'react';
import {
  QrCode,
  Users,
  LogOut,
  Shuffle,
  Beer,
  Crown,
  Utensils,
  Zap,
  Skull,
  Scale,
  ArrowLeft,
  Settings2,
} from 'lucide-react';
import {
  socket,
  getOrCreatePlayerId,
  getSavedProfile,
  saveProfile,
  syncServerClock,
} from './utils/socket';
import { sfx } from './utils/sound';
import QrModal from './components/QrModal';
import UndercoverGame from './components/UndercoverGame';
import ReactionGame from './components/ReactionGame';
import MinesGame from './components/MinesGame';
import MinorityGame from './components/MinorityGame';

const DEFAULT_AVATARS = ['🍻', '🥃', '🍸', '🍷', '🥂', '🦊', '🐱', '🐶', '🐼', '🐸', '🦄', '🔥'];

export default function App() {
  const playerId = useMemo(() => getOrCreatePlayerId(), []);
  const saved = useMemo(() => getSavedProfile(), []);

  const [meta, setMeta] = useState({
    totalFoodPairs: 400,
    foodCategories: ['全部隨機', '跨界神配對'],
    avatars: DEFAULT_AVATARS,
    lanIp: 'localhost',
    port: 3000,
  });

  const [name, setName] = useState(saved.name);
  const [avatar, setAvatar] = useState(saved.avatar);
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState('create'); // create | join
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [serverOffset, setServerOffset] = useState(0);

  // 遊戲設定（房主用）
  const [ucCategory, setUcCategory] = useState('跨界神配對');
  const [ucSpyCount, setUcSpyCount] = useState(1);
  const [ucAllowBlank, setUcAllowBlank] = useState(false);
  const [ucShowHint, setUcShowHint] = useState(true);
  const [minesCups, setMinesCups] = useState(12);
  const [minesPoisons, setMinesPoisons] = useState(2);
  const [showUcOptions, setShowUcOptions] = useState(false);

  // 讀取 URL ?room=XXXX 參數 & 後端 meta
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeFromUrl = params.get('room');
    if (codeFromUrl) {
      setJoinCode(codeFromUrl.toUpperCase().slice(0, 4));
      setMode('join');
    }

    fetch('/api/meta')
      .then((r) => r.json())
      .then((data) => setMeta((prev) => ({ ...prev, ...data })))
      .catch(() => {});

    syncServerClock().then((offset) => setServerOffset(offset));
  }, []);

  // Socket 監聽與自動重連房間
  useEffect(() => {
    const onRoomUpdate = (updatedRoom) => {
      setRoom(updatedRoom);
    };

    const onConnect = () => {
      syncServerClock().then((offset) => setServerOffset(offset));
      const activeCode = sessionStorage.getItem('party_active_room');
      const currentProfile = getSavedProfile();
      if (activeCode && currentProfile.name) {
        socket.emit(
          'room:join',
          {
            code: activeCode,
            playerId,
            name: currentProfile.name,
            avatar: currentProfile.avatar,
          },
          (res) => {
            if (res?.ok) setRoom(res.room);
            else sessionStorage.removeItem('party_active_room');
          }
        );
      }
    };

    socket.on('room:update', onRoomUpdate);
    socket.on('connect', onConnect);

    return () => {
      socket.off('room:update', onRoomUpdate);
      socket.off('connect', onConnect);
    };
  }, [playerId]);

  const isHost = room?.hostId === playerId;

  const handleCreateRoom = (e) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    if (!cleanName) {
      setError('請先輸入你的派對暱稱！');
      return;
    }
    sfx.tap();
    saveProfile(cleanName, avatar);
    socket.emit('room:create', { playerId, name: cleanName, avatar }, (res) => {
      if (res?.ok) {
        sessionStorage.setItem('party_active_room', res.room.code);
        setRoom(res.room);
        window.history.replaceState({}, '', `/?room=${res.room.code}`);
      } else {
        setError(res?.error || '建立房間失敗');
      }
    });
  };

  const handleJoinRoom = (e) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    const cleanCode = joinCode.trim().toUpperCase();
    if (!cleanName) {
      setError('請先輸入你的派對暱稱！');
      return;
    }
    if (cleanCode.length !== 4) {
      setError('請輸入 4 碼房號！');
      return;
    }
    sfx.tap();
    saveProfile(cleanName, avatar);
    socket.emit(
      'room:join',
      { code: cleanCode, playerId, name: cleanName, avatar },
      (res) => {
        if (res?.ok) {
          sessionStorage.setItem('party_active_room', res.room.code);
          setRoom(res.room);
          window.history.replaceState({}, '', `/?room=${res.room.code}`);
        } else {
          setError(res?.error || '加入房間失敗');
        }
      }
    );
  };

  const handleLeaveRoom = () => {
    sfx.tap();
    socket.emit('room:leave');
    sessionStorage.removeItem('party_active_room');
    setRoom(null);
    window.history.replaceState({}, '', '/');
  };

  const startGame = (gameType) => {
    setError('');
    sfx.tap();
    let options = {};
    if (gameType === 'undercover') {
      options = {
        category: ucCategory,
        spyCount: ucSpyCount,
        allowBlank: ucAllowBlank,
        showCategoryHint: ucShowHint,
      };
    } else if (gameType === 'mines') {
      options = { cupCount: minesCups, poisonCount: minesPoisons };
    }

    socket.emit('game:start', { game: gameType, options }, (res) => {
      if (!res?.ok && res?.error) {
        setError(res.error);
        sfx.danger();
      }
    });
  };

  const startRandomGame = () => {
    const onlineCount = room.players.filter((p) => p.connected).length;
    const pool =
      onlineCount >= 3
        ? ['undercover', 'reaction', 'mines', 'minority']
        : ['reaction', 'mines', 'minority'];
    const picked = pool[Math.floor(Math.random() * pool.length)];
    startGame(picked);
  };

  const returnLobby = () => {
    sfx.tap();
    socket.emit('game:return_lobby');
  };

  // ==========================================
  // 畫面一：首頁（建立或掃碼加入房間）
  // ==========================================
  if (!room) {
    return (
      <div className="min-h-[100dvh] flex flex-col justify-center px-4 py-8 max-w-md mx-auto">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/30 text-fuchsia-300 text-xs font-bold mb-3">
            <span>🍻 4 合 1 派對連線</span>
            <span>•</span>
            <span>收錄 {meta.totalFoodPairs}+ 美食跨界題庫</span>
          </div>
          <h1 className="text-4xl font-black tracking-tight bg-gradient-to-r from-fuchsia-400 via-amber-300 to-cyan-300 bg-clip-text text-transparent">
            微醺派對屋
          </h1>
          <p className="text-sm text-white/60 mt-1.5">
            掃 QR Code 免下載秒進房，手機直式順玩整晚
          </p>
        </div>

        <div className="rounded-3xl bg-[#16112b] border border-white/10 p-5 shadow-2xl space-y-5">
          {/* 切換建立 / 加入 */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-black/40">
            <button
              type="button"
              onClick={() => {
                sfx.tap();
                setMode('create');
                setError('');
              }}
              className={`py-2.5 rounded-xl text-sm font-bold transition ${
                mode === 'create' ? 'bg-fuchsia-600 text-white shadow' : 'text-white/60'
              }`}
            >
              開新派對房
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.tap();
                setMode('join');
                setError('');
              }}
              className={`py-2.5 rounded-xl text-sm font-bold transition ${
                mode === 'join' ? 'bg-cyan-600 text-white shadow' : 'text-white/60'
              }`}
            >
              輸入房號加入
            </button>
          </div>

          <form onSubmit={mode === 'create' ? handleCreateRoom : handleJoinRoom} className="space-y-4">
            {mode === 'join' && (
              <div>
                <label className="block text-xs text-white/60 mb-1.5 font-semibold">4 碼房號</label>
                <input
                  type="text"
                  maxLength={4}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="例如：A8K2"
                  className="w-full rounded-2xl bg-black/40 border border-white/15 px-4 py-3.5 text-center text-2xl font-black tracking-[0.35em] text-cyan-300 placeholder:text-white/25 focus:outline-none focus:border-cyan-400"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-white/60 mb-1.5 font-semibold">你的派對暱稱</label>
              <input
                type="text"
                maxLength={12}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="輸入暱稱（最多 12 字）"
                className="w-full rounded-2xl bg-black/40 border border-white/15 px-4 py-3.5 text-base font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-fuchsia-400"
              />
            </div>

            <div>
              <label className="block text-xs text-white/60 mb-2 font-semibold">選擇你的代表頭像</label>
              <div className="grid grid-cols-6 gap-2">
                {(meta.avatars || DEFAULT_AVATARS).slice(0, 12).map((emo) => (
                  <button
                    key={emo}
                    type="button"
                    onClick={() => {
                      sfx.tap();
                      setAvatar(emo);
                    }}
                    className={`aspect-square rounded-2xl text-2xl flex items-center justify-center border transition active:scale-90 ${
                      avatar === emo
                        ? 'bg-fuchsia-500/35 border-fuchsia-400 scale-105'
                        : 'bg-white/5 border-white/10'
                    }`}
                  >
                    {emo}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/20 border border-rose-400/40 px-3.5 py-2.5 text-xs font-bold text-rose-200 text-center">
                {error}
              </div>
            )}

            <button
              type="submit"
              className={`w-full py-4 rounded-2xl font-black text-lg text-white shadow-lg active:scale-95 transition ${
                mode === 'create'
                  ? 'bg-gradient-to-r from-fuchsia-600 to-violet-600'
                  : 'bg-gradient-to-r from-cyan-500 to-blue-600'
              }`}
            >
              {mode === 'create' ? '🎉 建立房間並取得 QR Code' : '🚀 立即進入房間'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================
  // 畫面二：房間內（大廳 或 遊戲中）
  // ==========================================
  const sortedByDrinks = [...room.players].sort((a, b) => b.drinks - a.drinks);

  return (
    <div className="min-h-[100dvh] max-w-md mx-auto flex flex-col px-4 pt-3 safe-bottom">
      {/* 頂部導覽列 */}
      <header className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          {room.status === 'playing' && isHost && (
            <button
              onClick={returnLobby}
              className="p-2 rounded-xl bg-white/10 text-white/80 active:scale-95"
              title="回大廳"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <button
            onClick={() => {
              sfx.tap();
              setShowQr(true);
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/40 active:scale-95"
          >
            <QrCode className="w-4 h-4 text-fuchsia-300" />
            <span className="font-black tracking-widest text-sm text-white">{room.code}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-xs font-bold text-white/70 bg-white/5 px-2.5 py-1.5 rounded-xl">
            <Users className="w-3.5 h-3.5 text-cyan-300" />
            <span>{room.players.filter((p) => p.connected).length} 人</span>
          </div>
          <button
            onClick={handleLeaveRoom}
            className="p-2 rounded-xl bg-white/5 text-white/60 hover:text-rose-300 active:scale-95"
            title="離開房間"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-3 rounded-2xl bg-rose-500/20 border border-rose-400/40 px-4 py-3 text-xs font-bold text-rose-200 text-center">
          {error}
        </div>
      )}

      {/* 主內容區 */}
      <main className="flex-1 pb-6">
        {room.status === 'lobby' && (
          <div className="space-y-5">
            {/* QR Code 邀請卡 */}
            <button
              onClick={() => {
                sfx.tap();
                setShowQr(true);
              }}
              className="w-full rounded-2xl bg-gradient-to-r from-fuchsia-600/25 via-violet-600/25 to-cyan-600/25 border border-fuchsia-400/35 p-4 flex items-center justify-between active:scale-[0.98] transition"
            >
              <div className="text-left">
                <div className="font-black text-base text-white">點此展開 QR Code 揪朋友</div>
                <div className="text-xs text-white/65 mt-0.5">
                  手機一掃免輸房號直接進房（房號 {room.code}）
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-white text-[#0b0914] flex items-center justify-center shrink-0">
                <QrCode className="w-6 h-6" />
              </div>
            </button>

            {/* 玩家名單 & 今晚酒王榜 */}
            <section className="rounded-3xl bg-white/5 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <Beer className="w-4 h-4 text-amber-400" />
                  <span>派對成員 & 今晚酒王榜</span>
                </div>
                <span className="text-[11px] text-white/45">點 🍻 可手動加杯</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {sortedByDrinks.map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-2xl px-3 py-2.5 border flex items-center justify-between gap-1 ${
                      p.connected
                        ? 'bg-[#18132e] border-white/10'
                        : 'bg-white/5 border-white/5 opacity-45'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xl shrink-0">{p.avatar}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1">
                          {p.isHost && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                          <span className="truncate">{p.name}</span>
                        </div>
                        <div className="text-[11px] text-amber-300 font-semibold">
                          已喝 {p.drinks} 杯
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.tap();
                        socket.emit('room:cheers', { targetId: p.id });
                      }}
                      className="px-2 py-1 rounded-lg bg-amber-500/20 text-xs active:scale-90 shrink-0"
                      title="指定乾杯 +1"
                    >
                      🍻
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* 遊戲合輯選擇（房主可開局，非房主可看說明） */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black tracking-wide text-white/80">
                  🎮 選擇派對遊戲（4 合 1）
                </h2>
                {isHost && (
                  <button
                    onClick={startRandomGame}
                    className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 active:scale-95"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>隨機抽一款</span>
                  </button>
                )}
              </div>

              {/* 1. 誰是臥底：美食跨界版 */}
              <div className="rounded-3xl bg-gradient-to-br from-amber-500/20 via-[#1a1433] to-fuchsia-600/20 border border-amber-400/35 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/25 flex items-center justify-center text-amber-300 shrink-0">
                      <Utensils className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="font-black text-lg leading-tight">
                        誰是臥底：美食跨界版
                      </div>
                      <div className="text-xs text-white/65 mt-0.5">
                        {meta.totalFoodPairs}+ 組神配對（例：珍奶 vs 蜂蜜檸檬、牛肉麵 vs 藥燉排骨）
                      </div>
                    </div>
                  </div>
                  {isHost && (
                    <button
                      onClick={() => setShowUcOptions((v) => !v)}
                      className="p-2 rounded-xl bg-white/10 text-white/80 active:scale-95"
                      title="題庫與規則設定"
                    >
                      <Settings2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {isHost && showUcOptions && (
                  <div className="rounded-2xl bg-black/35 p-3 space-y-2.5 text-xs">
                    <div>
                      <div className="text-white/60 mb-1">美食分類（預設主打跨界神配對）</div>
                      <select
                        value={ucCategory}
                        onChange={(e) => setUcCategory(e.target.value)}
                        className="w-full rounded-xl bg-[#16112b] border border-white/15 px-3 py-2 text-white font-bold"
                      >
                        {meta.foodCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-white/70">臥底人數</span>
                      <div className="flex gap-1.5">
                        {[1, 2].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setUcSpyCount(n)}
                            className={`px-3 py-1 rounded-lg font-bold ${
                              ucSpyCount === n ? 'bg-amber-500 text-black' : 'bg-white/10 text-white/70'
                            }`}
                          >
                            {n} 人
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-white/70">開局顯示類別提示</span>
                      <input
                        type="checkbox"
                        checked={ucShowHint}
                        onChange={(e) => setUcShowHint(e.target.checked)}
                        className="w-4 h-4 accent-amber-400"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-white/70">加入 1 名白板（4人以上）</span>
                      <input
                        type="checkbox"
                        checked={ucAllowBlank}
                        onChange={(e) => setUcAllowBlank(e.target.checked)}
                        className="w-4 h-4 accent-amber-400"
                      />
                    </div>
                  </div>
                )}

                {isHost && (
                  <button
                    onClick={() => startGame('undercover')}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-fuchsia-600 font-black text-white text-sm active:scale-95 transition"
                  >
                    開始《誰是臥底》（{ucCategory}）• 3人+
                  </button>
                )}
              </div>

              {/* 2. 誰是最後一個 */}
              <div className="rounded-3xl bg-gradient-to-br from-emerald-500/20 via-[#1a1433] to-teal-600/20 border border-emerald-400/35 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/25 flex items-center justify-center text-emerald-300 shrink-0">
                    <Zap className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-black text-lg leading-tight">誰是最後一個</div>
                    <div className="text-xs text-white/65 mt-0.5">
                      本地毫秒同步不吃網速！變綠最慢按的喝，偷跑罰兩口
                    </div>
                  </div>
                </div>
                {isHost && (
                  <button
                    onClick={() => startGame('reaction')}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 font-black text-white text-sm active:scale-95 transition"
                  >
                    開始《誰是最後一個》• 2人+
                  </button>
                )}
              </div>

              {/* 3. 踩地雷酒杯 */}
              <div className="rounded-3xl bg-gradient-to-br from-rose-500/20 via-[#1a1433] to-purple-600/20 border border-rose-400/35 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-rose-500/25 flex items-center justify-center text-rose-300 shrink-0">
                    <Skull className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-black text-lg leading-tight">踩地雷酒杯</div>
                    <div className="text-xs text-white/65 mt-0.5">
                      輪流挑酒杯，藏有毒藥、幸運指定與反轉順序卡！
                    </div>
                  </div>
                </div>
                {isHost && (
                  <div className="flex items-center gap-2 text-xs">
                    <select
                      value={minesCups}
                      onChange={(e) => setMinesCups(Number(e.target.value))}
                      className="rounded-xl bg-black/40 border border-white/15 px-2.5 py-2 text-white font-bold"
                    >
                      <option value={9}>9 杯</option>
                      <option value={12}>12 杯</option>
                      <option value={16}>16 杯</option>
                    </select>
                    <select
                      value={minesPoisons}
                      onChange={(e) => setMinesPoisons(Number(e.target.value))}
                      className="rounded-xl bg-black/40 border border-white/15 px-2.5 py-2 text-white font-bold"
                    >
                      <option value={1}>1 顆毒藥</option>
                      <option value={2}>2 顆毒藥</option>
                      <option value={3}>3 顆毒藥</option>
                    </select>
                    <button
                      onClick={() => startGame('mines')}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-fuchsia-600 font-black text-white active:scale-95"
                    >
                      開局 • 2人+
                    </button>
                  </div>
                )}
              </div>

              {/* 4. 少數派喝！ */}
              <div className="rounded-3xl bg-gradient-to-br from-cyan-500/20 via-[#1a1433] to-blue-600/20 border border-cyan-400/35 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-500/25 flex items-center justify-center text-cyan-300 shrink-0">
                    <Scale className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-black text-lg leading-tight">少數派喝！</div>
                    <div className="text-xs text-white/65 mt-0.5">
                      極端二選一大亂鬥，站錯邊的少數派通通喝，平手全場乾杯！
                    </div>
                  </div>
                </div>
                {isHost && (
                  <button
                    onClick={() => startGame('minority')}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 font-black text-white text-sm active:scale-95 transition"
                  >
                    開始《少數派喝！》• 2人+
                  </button>
                )}
              </div>

              {!isHost && (
                <div className="text-center text-xs text-white/50 pt-1">
                  等待房主選擇遊戲並按下開始...
                </div>
              )}
            </section>

            {/* 最新乾杯紀錄 */}
            {room.history?.length > 0 && (
              <section className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
                <div className="text-xs font-bold text-white/50">📜 最近乾杯紀錄</div>
                {room.history.slice(0, 5).map((h) => (
                  <div key={h.id} className="text-xs text-white/80 flex items-center justify-between">
                    <span className="truncate">
                      {h.avatar} <b>{h.playerName}</b>：{h.reason}
                    </span>
                    <span className="text-amber-300 font-bold shrink-0 ml-2">+{h.amount}杯</span>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}

        {/* 進行中的遊戲 */}
        {room.status === 'playing' && room.activeGame === 'undercover' && (
          <UndercoverGame
            room={room}
            playerId={playerId}
            isHost={isHost}
            socket={socket}
            onReplay={() => startGame('undercover')}
            onReturnLobby={returnLobby}
          />
        )}

        {room.status === 'playing' && room.activeGame === 'reaction' && (
          <ReactionGame
            room={room}
            playerId={playerId}
            isHost={isHost}
            socket={socket}
            serverOffset={serverOffset}
            onReplay={() => startGame('reaction')}
            onReturnLobby={returnLobby}
          />
        )}

        {room.status === 'playing' && room.activeGame === 'mines' && (
          <MinesGame
            room={room}
            playerId={playerId}
            isHost={isHost}
            socket={socket}
            onReplay={() => startGame('mines')}
            onReturnLobby={returnLobby}
          />
        )}

        {room.status === 'playing' && room.activeGame === 'minority' && (
          <MinorityGame
            room={room}
            isHost={isHost}
            socket={socket}
            onReplay={() => startGame('minority')}
            onReturnLobby={returnLobby}
          />
        )}
      </main>

      {showQr && (
        <QrModal
          roomCode={room.code}
          lanIp={meta.lanIp}
          serverPort={meta.port}
          onClose={() => setShowQr(false)}
        />
      )}
    </div>
  );
}

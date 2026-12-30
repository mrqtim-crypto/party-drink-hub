import React, { useEffect, useMemo, useState } from 'react';
import {
  QrCode,
  Users,
  LogOut,
  Beer,
  Crown,
  Utensils,
  ArrowLeft,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { FOOD_WORD_BANK, FOOD_CATEGORIES } from './game/undercoverFood';
import { AVATARS } from './game/undercoverEngine';
import {
  partyClient,
  getOrCreatePlayerId,
  getSavedProfile,
  saveProfile,
} from './utils/p2p';
import { sfx } from './utils/sound';
import QrModal from './components/QrModal';
import UndercoverGame from './components/UndercoverGame';

export default function App() {
  const playerId = useMemo(() => getOrCreatePlayerId(), []);
  const saved = useMemo(() => getSavedProfile(), []);

  const [name, setName] = useState(saved.name);
  const [avatar, setAvatar] = useState(saved.avatar);
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState('create'); // create | join
  const [loading, setLoading] = useState(false);
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showQr, setShowQr] = useState(false);

  // 房主開局設定
  const [category, setCategory] = useState('跨界神配對');
  const [spyCount, setSpyCount] = useState(1);
  const [allowBlank, setAllowBlank] = useState(false);
  const [showHint, setShowHint] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeFromUrl = params.get('room');
    if (codeFromUrl) {
      setJoinCode(codeFromUrl.toUpperCase().slice(0, 4));
      setMode('join');
    }

    const unsubRoom = partyClient.onRoomUpdate((updated) => {
      setRoom(updated);
    });
    const unsubStatus = partyClient.onStatus((msg) => {
      setNotice(msg);
    });

    return () => {
      unsubRoom();
      unsubStatus();
    };
  }, []);

  const isHost = room?.hostId === playerId;

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const cleanName = name.trim();
    if (!cleanName) {
      setError('請先輸入你的派對暱稱！');
      return;
    }
    sfx.tap();
    saveProfile(cleanName, avatar);
    setLoading(true);
    try {
      const created = await partyClient.createRoom({ name: cleanName, avatar });
      setRoom(created);
      window.history.replaceState({}, '', `${window.location.pathname}?room=${created.code}`);
    } catch (err) {
      setError(err.message || '建立房間失敗');
      sfx.danger();
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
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
    setLoading(true);
    try {
      const joined = await partyClient.joinRoom({
        code: cleanCode,
        name: cleanName,
        avatar,
      });
      setRoom(joined);
      window.history.replaceState({}, '', `${window.location.pathname}?room=${joined.code}`);
    } catch (err) {
      setError(err.message || '加入房間失敗');
      sfx.danger();
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveRoom = () => {
    sfx.tap();
    partyClient.destroy();
    setRoom(null);
    setNotice('');
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleStartGame = () => {
    setError('');
    sfx.tap();
    const res = partyClient.sendAction('game:start', {
      options: {
        category,
        spyCount,
        allowBlank,
        showCategoryHint: showHint,
      },
    });
    if (res?.error) {
      setError(res.error);
      sfx.danger();
    }
  };

  const handleReturnLobby = () => {
    sfx.tap();
    partyClient.sendAction('game:return_lobby');
  };

  // ==========================================
  // 畫面一：首頁（開房 / 掃 QR 加入）
  // ==========================================
  if (!room) {
    return (
      <div className="min-h-[100dvh] flex flex-col justify-center px-4 py-8 max-w-md mx-auto">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 text-xs font-bold mb-3">
            <Utensils className="w-3.5 h-3.5" />
            <span>收錄 {FOOD_WORD_BANK.length} 組美食跨界神配對</span>
          </div>
          <h1 className="text-4xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-fuchsia-400 to-violet-300 bg-clip-text text-transparent">
            誰是臥底：美食局
          </h1>
          <p className="text-sm text-white/60 mt-1.5">
            掃 QR Code 免下載直接連，酒桌破冰神器 🍻
          </p>
        </div>

        <div className="rounded-3xl bg-[#16112b] border border-white/10 p-5 shadow-2xl space-y-5">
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
                mode === 'join' ? 'bg-amber-500 text-black shadow' : 'text-white/60'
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
                  className="w-full rounded-2xl bg-black/40 border border-white/15 px-4 py-3.5 text-center text-2xl font-black tracking-[0.35em] text-amber-300 placeholder:text-white/25 focus:outline-none focus:border-amber-400"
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
                {AVATARS.map((emo) => (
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
              disabled={loading}
              className={`w-full py-4 rounded-2xl font-black text-lg shadow-lg active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-60 ${
                mode === 'create'
                  ? 'bg-gradient-to-r from-fuchsia-600 to-violet-600 text-white'
                  : 'bg-gradient-to-r from-amber-400 to-orange-500 text-black'
              }`}
            >
              {loading && <Loader2 className="w-5 h-5 animate-spin" />}
              <span>
                {loading
                  ? '建立連線中...'
                  : mode === 'create'
                    ? '🎉 建立房間並取得 QR Code'
                    : '🚀 立即進入房間'}
              </span>
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-white/35 mt-5">
          零伺服器 P2P 即時連線 • 開房後請保持房主頁面開啟
        </p>
      </div>
    );
  }

  // ==========================================
  // 畫面二：房間大廳 / 遊戲進行中
  // ==========================================
  const sortedByDrinks = [...room.players].sort((a, b) => b.drinks - a.drinks);
  const onlineCount = room.players.filter((p) => p.connected).length;

  return (
    <div className="min-h-[100dvh] max-w-md mx-auto flex flex-col px-4 pt-3 safe-bottom">
      <header className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          {room.status === 'playing' && isHost && (
            <button
              onClick={handleReturnLobby}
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
            <Users className="w-3.5 h-3.5 text-amber-300" />
            <span>{onlineCount} 人在線</span>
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

      {notice && (
        <div className="mb-3 rounded-2xl bg-amber-500/20 border border-amber-400/40 px-4 py-2.5 text-xs font-bold text-amber-200 text-center">
          {notice}
        </div>
      )}

      {error && (
        <div className="mb-3 rounded-2xl bg-rose-500/20 border border-rose-400/40 px-4 py-3 text-xs font-bold text-rose-200 text-center">
          {error}
        </div>
      )}

      <main className="flex-1 pb-6">
        {room.status === 'lobby' && (
          <div className="space-y-4">
            {/* QR Code 邀請卡 */}
            <button
              onClick={() => {
                sfx.tap();
                setShowQr(true);
              }}
              className="w-full rounded-2xl bg-gradient-to-r from-fuchsia-600/25 via-violet-600/25 to-amber-500/25 border border-fuchsia-400/35 p-4 flex items-center justify-between active:scale-[0.98] transition"
            >
              <div className="text-left">
                <div className="font-black text-base text-white">點此展開 QR Code 揪朋友</div>
                <div className="text-xs text-white/65 mt-0.5">
                  任何手機一掃直接進房（房號 {room.code}）
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-white text-[#0b0914] flex items-center justify-center shrink-0">
                <QrCode className="w-6 h-6" />
              </div>
            </button>

            {/* 房主開局設定面板 */}
            <section className="rounded-3xl bg-gradient-to-b from-amber-500/15 to-[#16112b] border border-amber-400/35 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-black text-base text-amber-200">
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>本局美食題庫與規則</span>
                </div>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 text-white/70">
                  已玩 {room.usedCount || 0} / {FOOD_WORD_BANK.length} 題
                </span>
              </div>

              {isHost ? (
                <div className="space-y-3 text-sm">
                  <div>
                    <label className="block text-xs text-white/60 mb-1.5 font-semibold">
                      美食分類（預設「跨界神配對」最燒腦）
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-2xl bg-black/45 border border-white/15 px-3.5 py-3 text-white font-bold focus:outline-none focus:border-amber-400"
                    >
                      {FOOD_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-black/30 border border-white/10 p-3 flex items-center justify-between">
                      <span className="text-xs text-white/70 font-semibold">臥底人數</span>
                      <div className="flex gap-1">
                        {[1, 2].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => {
                              sfx.tap();
                              setSpyCount(n);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                              spyCount === n ? 'bg-amber-400 text-black' : 'bg-white/10 text-white/70'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="rounded-2xl bg-black/30 border border-white/10 p-3 flex items-center justify-between cursor-pointer">
                      <span className="text-xs text-white/70 font-semibold">顯示類別提示</span>
                      <input
                        type="checkbox"
                        checked={showHint}
                        onChange={(e) => setShowHint(e.target.checked)}
                        className="w-4 h-4 accent-amber-400"
                      />
                    </label>
                  </div>

                  <label className="rounded-2xl bg-black/30 border border-white/10 p-3 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white/85">白板模式（4 人以上生效）</div>
                      <div className="text-[11px] text-white/45">多 1 位完全沒題目的玩家，全程靠聽別人硬掰</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={allowBlank}
                      onChange={(e) => setAllowBlank(e.target.checked)}
                      className="w-4 h-4 accent-fuchsia-400"
                    />
                  </label>

                  <button
                    onClick={handleStartGame}
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-fuchsia-500 to-violet-600 font-black text-base text-white shadow-lg active:scale-95 transition"
                  >
                    🍜 開始《誰是臥底》（至少 3 人）
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-black/30 p-4 text-center text-sm text-white/70">
                  等待房主設定好題庫並按下開始...
                </div>
              )}
            </section>

            {/* 玩家名單 & 今晚酒王榜 */}
            <section className="rounded-3xl bg-white/5 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <Beer className="w-4 h-4 text-amber-400" />
                  <span>派對成員 & 今晚酒王榜</span>
                </div>
                <span className="text-[11px] text-white/45">點 🍻 可現場加杯</span>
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
                        partyClient.sendAction('room:cheers', { targetId: p.id });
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

        {room.status === 'playing' && room.gameState && (
          <UndercoverGame
            room={room}
            playerId={playerId}
            isHost={isHost}
            client={partyClient}
            onReplay={handleStartGame}
            onReturnLobby={handleReturnLobby}
          />
        )}
      </main>

      {showQr && <QrModal roomCode={room.code} onClose={() => setShowQr(false)} />}
    </div>
  );
}

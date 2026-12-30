import React from 'react';
import { Skull, RotateCcw, Sparkles } from 'lucide-react';
import { sfx } from '../utils/sound';

export default function MinesGame({ room, playerId, isHost, socket, onReplay, onReturnLobby }) {
  const gs = room.gameState;
  const playerMap = Object.fromEntries(room.players.map((p) => [p.id, p]));
  const currentPlayer = playerMap[gs.currentPlayerId];
  const isMyTurn = gs.phase === 'playing' && gs.currentPlayerId === playerId;

  const handlePick = (cupIndex) => {
    if (!isMyTurn) return;
    sfx.tap();
    socket.emit('mines:pick', { cupIndex });
  };

  const cols = gs.cups.length === 16 ? 'grid-cols-4' : 'grid-cols-3';

  return (
    <div className="space-y-4">
      {/* 狀態欄 */}
      <div
        className={`rounded-2xl p-4 border text-center transition ${
          isMyTurn
            ? 'bg-fuchsia-600/30 border-fuchsia-400 glow-fuchsia'
            : 'bg-white/5 border-white/15'
        }`}
      >
        <div className="flex items-center justify-between text-xs text-white/60 mb-1.5">
          <span>
            ☠️ 剩餘毒藥：{gs.poisonTotal - gs.poisonsFound} / {gs.poisonTotal}
          </span>
          <span>{gs.direction === 1 ? '順序 ➡️' : '反轉 ⬅️'}</span>
        </div>

        {gs.phase === 'playing' ? (
          <div className="text-lg font-black">
            {isMyTurn ? (
              <span className="text-fuchsia-200">🔥 輪到你了！選一杯喝下去！</span>
            ) : (
              <span>
                等待 {currentPlayer?.avatar} {currentPlayer?.name} 選杯...
              </span>
            )}
          </div>
        ) : (
          <div className="text-xl font-black text-rose-300">☠️ 毒藥已全部揭曉！本局結束！</div>
        )}

        <div className="mt-1.5 text-sm text-amber-200/90 font-medium">{gs.lastEvent}</div>
      </div>

      {/* 酒杯陣列 */}
      <div className={`grid ${cols} gap-3`}>
        {gs.cups.map((cup) => {
          let cardClass = 'bg-[#1c1638] border-white/15 text-white';
          let icon = '🍺';
          let label = `#${cup.index + 1}`;

          if (cup.revealed) {
            if (cup.type === 'poison') {
              cardClass = 'bg-rose-600/35 border-rose-400 text-rose-100';
              icon = '☠️';
              label = '毒藥喝!';
            } else if (cup.type === 'assign') {
              cardClass = 'bg-amber-500/30 border-amber-300 text-amber-100';
              icon = '🎁';
              label = '指定喝';
            } else if (cup.type === 'reverse') {
              cardClass = 'bg-cyan-500/30 border-cyan-300 text-cyan-100';
              icon = '🔄';
              label = '反轉';
            } else {
              cardClass = 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200 opacity-75';
              icon = '✨';
              label = '安全';
            }
          } else if (isMyTurn) {
            cardClass =
              'bg-gradient-to-b from-fuchsia-900/50 to-[#1a1434] border-fuchsia-400/60 hover:border-fuchsia-300 active:scale-90';
          }

          return (
            <button
              key={cup.index}
              type="button"
              disabled={cup.revealed || !isMyTurn}
              onClick={() => handlePick(cup.index)}
              className={`aspect-square rounded-2xl border-2 flex flex-col items-center justify-center p-2 transition ${cardClass}`}
            >
              <div className="text-3xl mb-1">{icon}</div>
              <div className="text-xs font-bold">{label}</div>
              {cup.openedBy && (
                <div className="text-[10px] text-white/60 truncate max-w-full mt-0.5">
                  {cup.openedBy.name}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {gs.phase === 'game_over' && isHost && (
        <div className="flex gap-2.5 pt-1">
          <button
            onClick={() => {
              sfx.tap();
              onReplay();
            }}
            className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-rose-600 to-fuchsia-600 font-bold text-white flex items-center justify-center gap-2 active:scale-95"
          >
            <RotateCcw className="w-5 h-5" />
            <span>重洗酒杯再玩</span>
          </button>
          <button
            onClick={onReturnLobby}
            className="px-4 py-4 rounded-2xl bg-white/10 font-bold text-sm active:scale-95"
          >
            換遊戲
          </button>
        </div>
      )}
    </div>
  );
}

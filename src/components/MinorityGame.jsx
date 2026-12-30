import React from 'react';
import { RotateCcw, Scale } from 'lucide-react';
import { sfx } from '../utils/sound';

export default function MinorityGame({ room, isHost, socket, onReplay, onReturnLobby }) {
  const gs = room.gameState;

  const handleChoose = (choice) => {
    if (gs.phase !== 'voting') return;
    sfx.tap();
    socket.emit('minority:choose', { choice });
  };

  const totalVotes = gs.result
    ? gs.result.teamA.length + gs.result.teamB.length
    : gs.votedIds.length;
  const pctA =
    gs.result && totalVotes > 0 ? Math.round((gs.result.teamA.length / totalVotes) * 100) : 50;
  const pctB = 100 - pctA;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex items-center justify-between">
        <div className="flex items-center gap-2 font-bold text-amber-300">
          <Scale className="w-5 h-5" />
          <span>少數派全部喝！平手全場乾杯！</span>
        </div>
        {gs.phase === 'voting' && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-white/10 text-white/70">
            {gs.votedIds.length} / {gs.participantIds.length} 已選
          </span>
        )}
      </div>

      {/* 選項 A & B */}
      <div className="space-y-3">
        <button
          type="button"
          disabled={gs.phase !== 'voting'}
          onClick={() => handleChoose('A')}
          className={`w-full rounded-3xl p-6 text-left border-2 transition active:scale-[0.98] ${
            gs.myChoice === 'A'
              ? 'bg-fuchsia-600/35 border-fuchsia-400'
              : 'bg-[#191433] border-white/15'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="px-3 py-1 rounded-full bg-fuchsia-500/30 text-fuchsia-200 text-xs font-black">
              選項 A
            </span>
            {gs.myChoice === 'A' && <span className="text-xs font-bold text-fuchsia-300">已選擇 ✓</span>}
            {gs.result && (
              <span className="text-lg font-black text-fuchsia-300">
                {gs.result.teamA.length} 票 ({pctA}%)
              </span>
            )}
          </div>
          <div className="text-xl font-black text-white leading-snug">{gs.question.a}</div>

          {gs.result && gs.result.teamA.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {gs.result.teamA.map((p) => (
                <span key={p.id} className="text-xs px-2.5 py-1 rounded-full bg-black/35 text-white/90">
                  {p.avatar} {p.name}
                </span>
              ))}
            </div>
          )}
        </button>

        <div className="text-center text-xs font-black text-white/40 tracking-widest">VS</div>

        <button
          type="button"
          disabled={gs.phase !== 'voting'}
          onClick={() => handleChoose('B')}
          className={`w-full rounded-3xl p-6 text-left border-2 transition active:scale-[0.98] ${
            gs.myChoice === 'B'
              ? 'bg-cyan-600/35 border-cyan-400'
              : 'bg-[#191433] border-white/15'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="px-3 py-1 rounded-full bg-cyan-500/30 text-cyan-200 text-xs font-black">
              選項 B
            </span>
            {gs.myChoice === 'B' && <span className="text-xs font-bold text-cyan-300">已選擇 ✓</span>}
            {gs.result && (
              <span className="text-lg font-black text-cyan-300">
                {gs.result.teamB.length} 票 ({pctB}%)
              </span>
            )}
          </div>
          <div className="text-xl font-black text-white leading-snug">{gs.question.b}</div>

          {gs.result && gs.result.teamB.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {gs.result.teamB.map((p) => (
                <span key={p.id} className="text-xs px-2.5 py-1 rounded-full bg-black/35 text-white/90">
                  {p.avatar} {p.name}
                </span>
              ))}
            </div>
          )}
        </button>
      </div>

      {gs.phase === 'voting' && isHost && (
        <button
          onClick={() => {
            sfx.tap();
            socket.emit('minority:reveal');
          }}
          className="w-full py-3.5 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold text-sm active:scale-95"
        >
          房主：立即揭曉結果
        </button>
      )}

      {gs.phase === 'result' && gs.result && (
        <div className="rounded-3xl bg-rose-500/15 border border-rose-400/40 p-5 text-center space-y-4">
          <div className="text-xl font-black text-white">{gs.result.verdict}</div>

          {isHost && (
            <div className="flex gap-2.5">
              <button
                onClick={() => {
                  sfx.tap();
                  onReplay();
                }}
                className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-cyan-600 font-bold text-white flex items-center justify-center gap-2 active:scale-95"
              >
                <RotateCcw className="w-5 h-5" />
                <span>下一題</span>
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
      )}
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { Zap, RotateCcw, Trophy, AlertTriangle } from 'lucide-react';
import { sfx } from '../utils/sound';

export default function ReactionGame({
  room,
  playerId,
  isHost,
  socket,
  serverOffset,
  onReplay,
  onReturnLobby,
}) {
  const gs = room.gameState;
  const [status, setStatus] = useState('waiting'); // waiting | green | tapped | false_start
  const [localMs, setLocalMs] = useState(null);
  const greenPerfRef = useRef(null);

  useEffect(() => {
    if (gs.phase !== 'armed') return;
    setStatus('waiting');
    setLocalMs(null);
    greenPerfRef.current = null;

    // 依照校準過的時間差計算本地變綠的精準延遲
    const estimatedServerNow = Date.now() + serverOffset;
    const waitMs = Math.max(300, gs.goAt - estimatedServerNow);

    const timer = setTimeout(() => {
      greenPerfRef.current = performance.now();
      setStatus((prev) => (prev === 'waiting' ? 'green' : prev));
      sfx.go();
    }, waitMs);

    return () => clearTimeout(timer);
  }, [gs.roundId, gs.phase, gs.goAt, serverOffset]);

  const handleTap = () => {
    if (gs.phase !== 'armed' || gs.mySubmission) return;

    if (status === 'waiting') {
      // 偷跑搶按！
      setStatus('false_start');
      sfx.danger();
      socket.emit('reaction:tap', { falseStart: true, reactionMs: null });
    } else if (status === 'green') {
      const elapsed = Math.round(performance.now() - (greenPerfRef.current || performance.now()));
      setLocalMs(elapsed);
      setStatus('tapped');
      sfx.tap();
      socket.emit('reaction:tap', { falseStart: false, reactionMs: elapsed });
    }
  };

  if (gs.phase === 'armed') {
    const bgStyle =
      status === 'false_start'
        ? 'bg-rose-600 border-rose-300'
        : status === 'green'
          ? 'bg-emerald-500 border-emerald-200 shadow-[0_0_50px_rgba(16,185,129,0.75)]'
          : status === 'tapped'
            ? 'bg-violet-700 border-violet-400'
            : 'bg-rose-950/90 border-rose-500/50';

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between text-xs text-white/60 px-1">
          <span>⚡ 本地高精度毫秒同步（不受網路延遲影響）</span>
          <span>
            已完成 {gs.submittedIds.length} / {gs.participantIds.length}
          </span>
        </div>

        {/* 全螢幕超巨型點擊區 */}
        <button
          type="button"
          onPointerDown={handleTap}
          className={`w-full h-[56dvh] min-h-[320px] rounded-[2rem] border-4 flex flex-col items-center justify-center p-6 text-center select-none active:scale-[0.99] transition-colors ${bgStyle}`}
        >
          {status === 'waiting' && (
            <>
              <div className="text-6xl mb-4 animate-pulse">🔴</div>
              <div className="text-3xl font-black text-white mb-2">準備好了嗎...</div>
              <div className="text-base text-rose-200/80">
                螢幕變綠瞬間立刻狂按！<br />偷跑直接罰喝 2 口！
              </div>
            </>
          )}

          {status === 'green' && (
            <>
              <Zap className="w-20 h-20 text-white mb-3 animate-bounce" />
              <div className="text-5xl font-black text-white tracking-wider">快按！！</div>
            </>
          )}

          {status === 'tapped' && (
            <>
              <div className="text-sm text-violet-200 mb-1">你的反應時間</div>
              <div className="text-6xl font-black text-white mb-2">{localMs} ms</div>
              <div className="text-sm text-white/75">等待其他人點擊中...</div>
            </>
          )}

          {status === 'false_start' && (
            <>
              <AlertTriangle className="w-16 h-16 text-white mb-3" />
              <div className="text-3xl font-black text-white mb-2">你偷跑了！！</div>
              <div className="text-base text-rose-100">直接罰喝 2 口，等待本輪結算...</div>
            </>
          )}
        </button>
      </div>
    );
  }

  // 結算排行榜
  return (
    <div className="rounded-3xl bg-white/5 border border-white/15 p-5 space-y-4">
      <div className="text-center">
        <Trophy className="w-10 h-10 text-amber-400 mx-auto mb-1" />
        <div className="text-2xl font-black">⚡ 手速排行榜</div>
      </div>

      {gs.drinkSummary?.length > 0 && (
        <div className="rounded-2xl bg-rose-500/20 border border-rose-400/40 p-4 space-y-1.5">
          <div className="text-xs font-bold text-rose-300">🍻 本局懲罰</div>
          {gs.drinkSummary.map((line, i) => (
            <div key={i} className="text-sm font-bold text-white">
              {line}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {gs.rankings.map((r, idx) => {
          const isMe = r.playerId === playerId;
          const isBad = r.status !== 'ok' || (idx === gs.rankings.length - 1 && gs.rankings.length > 1);
          return (
            <div
              key={r.playerId}
              className={`rounded-2xl px-4 py-3 flex items-center justify-between border ${
                isBad
                  ? 'bg-rose-500/15 border-rose-400/35'
                  : idx === 0
                    ? 'bg-amber-500/15 border-amber-400/40'
                    : 'bg-white/5 border-white/10'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="w-6 text-center font-black text-white/60">
                  {idx === 0 && r.status === 'ok' ? '🥇' : `#${idx + 1}`}
                </span>
                <span className="text-xl">{r.avatar}</span>
                <span className="font-bold">
                  {r.name} {isMe && <span className="text-xs text-fuchsia-300">(你)</span>}
                </span>
              </div>
              <div className="font-black text-right">
                {r.status === 'ok' && <span className="text-emerald-300">{r.reactionMs} ms</span>}
                {r.status === 'false_start' && <span className="text-rose-400 text-sm">搶跑 罰2口</span>}
                {r.status === 'timeout' && <span className="text-amber-300 text-sm">發呆超時</span>}
              </div>
            </div>
          );
        })}
      </div>

      {isHost && (
        <div className="flex gap-2.5 pt-2">
          <button
            onClick={() => {
              sfx.tap();
              onReplay();
            }}
            className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 font-bold text-white flex items-center justify-center gap-2 active:scale-95"
          >
            <RotateCcw className="w-5 h-5" />
            <span>再戰一回合</span>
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

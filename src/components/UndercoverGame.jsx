import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, RotateCcw, Utensils, Sparkles, Mic } from 'lucide-react';
import { sfx } from '../utils/sound';

export default function UndercoverGame({ room, playerId, isHost, client, onReplay, onReturnLobby }) {
  const gs = room.gameState;
  const [hideWord, setHideWord] = useState(false);

  // 每次重新發牌時自動展開新題目並輕震提示
  useEffect(() => {
    setHideWord(false);
    sfx.go();
  }, [gs.dealId]);

  const playerMap = Object.fromEntries(room.players.map((p) => [p.id, p]));
  const firstSpeaker = playerMap[gs.firstSpeakerId];

  // ==========================================
  // 階段一：發牌完成（面對面自由口頭討論與指認）
  // ==========================================
  if (gs.phase === 'dealt') {
    return (
      <div className="space-y-4">
        {/* 類別與局數 */}
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-fuchsia-500/20 to-violet-500/20 border border-white/15 p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/25 flex items-center justify-center text-amber-300">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-white/60">本局類別</div>
              <div className="font-bold text-amber-200">{gs.category}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-white/60">第 {gs.roundNumber} 局</div>
            <div className="text-sm font-bold text-fuchsia-300">{gs.participantIds.length} 人發牌</div>
          </div>
        </div>

        {/* 超大秘密底牌卡（點擊遮蔽防偷看） */}
        {gs.myWord ? (
          <button
            type="button"
            onClick={() => {
              sfx.tap();
              setHideWord((v) => !v);
            }}
            className="w-full min-h-[230px] rounded-[2rem] bg-gradient-to-b from-[#1e173a] to-[#130f26] border-2 border-fuchsia-500/50 p-6 flex flex-col items-center justify-center text-center shadow-2xl active:scale-[0.98] transition"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-fuchsia-300 mb-4 px-3 py-1 rounded-full bg-fuchsia-500/15">
              {hideWord ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{hideWord ? '已遮蔽（點擊顯示題目）' : '點擊卡片可遮蔽防偷看'}</span>
            </div>

            <div className="text-4xl font-black tracking-wide text-white leading-snug">
              {hideWord ? '• • • • •' : gs.myWord}
            </div>

            {!hideWord && (
              <div className="mt-4 text-xs text-white/45">
                面對面口頭輪流描述，別讓別人猜出你是誰！
              </div>
            )}
          </button>
        ) : (
          <div className="rounded-3xl bg-white/5 border border-white/10 p-6 text-center text-sm text-white/60">
            你是這局開始後才加入的觀眾，下一局會自動發牌給你！
          </div>
        )}

        {/* 建議起始發言人 */}
        {firstSpeaker && (
          <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 flex items-center justify-center gap-2 text-sm text-white/80">
            <Mic className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              建議由 <b>{firstSpeaker.avatar} {firstSpeaker.name}</b> 先開始描述
            </span>
          </div>
        )}

        {/* 本局玩家名單 */}
        <div className="flex flex-wrap gap-2 justify-center">
          {gs.participantIds.map((id) => {
            const p = playerMap[id];
            return (
              <span
                key={id}
                className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-white/75"
              >
                {p?.avatar} {p?.name}
                {id === playerId && ' (你)'}
              </span>
            );
          })}
        </div>

        {/* 房主控制：只有「結束本局揭曉底牌」與「換一題重發」 */}
        {isHost ? (
          <div className="space-y-2.5 pt-2">
            <button
              onClick={() => {
                sfx.win();
                client.sendAction('game:reveal');
              }}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-rose-500 via-fuchsia-600 to-violet-600 font-black text-base text-white shadow-lg flex items-center justify-center gap-2 active:scale-95 transition"
            >
              <Sparkles className="w-5 h-5" />
              <span>結束本局，揭曉底牌</span>
            </button>
            <button
              onClick={() => {
                sfx.tap();
                onReplay();
              }}
              className="w-full py-3 rounded-2xl bg-white/8 border border-white/10 text-white/75 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>有人不熟這題？直接重發下一題</span>
            </button>
          </div>
        ) : (
          <div className="text-center text-xs text-white/45 pt-2">
            等現場分出勝負後，由房主按下「結束本局」揭曉底牌
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // 階段二：結束本局，全場揭曉底牌與身分
  // ==========================================
  return (
    <div className="rounded-3xl bg-gradient-to-b from-fuchsia-950/70 to-[#141028] border border-fuchsia-500/40 p-5 space-y-5">
      <div className="text-center space-y-1">
        <div className="text-xs font-bold text-amber-300 tracking-wider uppercase">
          第 {gs.roundNumber} 局 • 底牌揭曉
        </div>
        <div className="text-2xl font-black text-white">🕵️ 誰是真正的臥底？</div>
      </div>

      {gs.revealAll && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 p-4 text-center">
              <div className="text-xs text-emerald-300 font-semibold mb-1">平民題目</div>
              <div className="text-2xl font-black text-white">{gs.revealAll.civilianWord}</div>
            </div>
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 p-4 text-center">
              <div className="text-xs text-rose-300 font-semibold mb-1">臥底題目</div>
              <div className="text-2xl font-black text-white">{gs.revealAll.spyWord}</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs text-white/50 font-semibold">全員身分名單</div>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(gs.revealAll.roles).map(([id, info]) => {
                const p = playerMap[id];
                const badge =
                  info.role === 'spy'
                    ? 'bg-rose-500/30 text-rose-100 border-rose-400/50'
                    : info.role === 'blank'
                      ? 'bg-amber-500/30 text-amber-100 border-amber-400/50'
                      : 'bg-white/5 text-white/80 border-white/10';
                return (
                  <div
                    key={id}
                    className={`rounded-xl border px-3 py-2.5 flex items-center justify-between ${badge}`}
                  >
                    <span className="truncate font-bold text-sm">
                      {p?.avatar} {p?.name}
                    </span>
                    <span className="text-xs font-black shrink-0 ml-1">
                      {info.role === 'spy' ? '🕵️ 臥底' : info.role === 'blank' ? '🃏 白板' : '平民'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {isHost ? (
        <div className="flex gap-2.5 pt-1">
          <button
            onClick={() => {
              sfx.tap();
              onReplay();
            }}
            className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-fuchsia-500 to-violet-600 font-black text-white flex items-center justify-center gap-2 active:scale-95"
          >
            <RotateCcw className="w-5 h-5" />
            <span>開始下一局（不重複）</span>
          </button>
          <button
            onClick={onReturnLobby}
            className="px-4 py-4 rounded-2xl bg-white/10 font-bold text-sm active:scale-95"
          >
            換分類
          </button>
        </div>
      ) : (
        <div className="text-center text-xs text-white/50">等待房主開始下一局...</div>
      )}
    </div>
  );
}

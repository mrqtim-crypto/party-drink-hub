import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, RotateCcw, Utensils, Sparkles, Mic } from 'lucide-react';
import { sfx } from '../utils/sound';

function getWordSizeClass(word) {
  const len = (word || '').length;
  if (len <= 4) return 'text-5xl';
  if (len <= 7) return 'text-4xl';
  if (len <= 10) return 'text-3xl';
  return 'text-2xl';
}

export default function UndercoverGame({ room, playerId, isHost, client, onReplay, onReturnLobby }) {
  const gs = room.gameState;
  const [hideWord, setHideWord] = useState(false);

  useEffect(() => {
    setHideWord(false);
    sfx.go();
  }, [gs.dealId]);

  const playerMap = Object.fromEntries(room.players.map((p) => [p.id, p]));
  const firstSpeaker = playerMap[gs.firstSpeakerId];

  // ==========================================
  // 階段一：發牌完成（手機單手極致版）
  // ==========================================
  if (gs.phase === 'dealt') {
    return (
      <div className="flex flex-col flex-1 justify-between gap-4">
        <div className="space-y-3.5">
          {/* 類別與局數 */}
          <div className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-fuchsia-500/20 to-violet-500/20 border border-white/15 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/25 flex items-center justify-center text-amber-300 shrink-0">
                <Utensils className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-white/60">本局美食類別</div>
                <div className="font-bold text-sm text-amber-200 truncate">{gs.category}</div>
              </div>
            </div>
            <div className="text-right shrink-0 ml-2">
              <div className="text-[11px] text-white/60">第 {gs.roundNumber} 局</div>
              <div className="text-xs font-bold text-fuchsia-300">
                {gs.participantIds.length} 人 • {gs.spyCount} 臥底{gs.hasBlank ? '+1白板' : ''}
              </div>
            </div>
          </div>

          {/* 超大秘密底牌卡（點擊即可遮蔽防旁邊偷看） */}
          {gs.myWord ? (
            <button
              type="button"
              onClick={() => {
                sfx.tap();
                setHideWord((v) => !v);
              }}
              className={`w-full min-h-[34dvh] max-h-[320px] rounded-[2rem] border-2 p-6 flex flex-col items-center justify-center text-center shadow-2xl active:scale-[0.98] transition ${
                hideWord
                  ? 'bg-[#120e22] border-white/15'
                  : 'bg-gradient-to-b from-[#231942] to-[#130f26] border-fuchsia-500/60'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-fuchsia-300 mb-5 px-3.5 py-1.5 rounded-full bg-fuchsia-500/15">
                {hideWord ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span>{hideWord ? '已遮蔽（點擊顯示題目）' : '點擊卡片可立即遮蔽防偷看'}</span>
              </div>

              <div
                className={`font-black tracking-wide text-white leading-snug break-keep ${
                  hideWord ? 'text-4xl text-white/30' : getWordSizeClass(gs.myWord)
                }`}
              >
                {hideWord ? '• • • • •' : gs.myWord}
              </div>

              {!hideWord && (
                <div className="mt-5 text-xs text-white/45">
                  看完記得點一下遮蔽，開始面對面口頭描述！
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
            <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-2.5 flex items-center justify-center gap-2 text-sm text-white/85">
              <Mic className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">
                建議由 <b>{firstSpeaker.avatar} {firstSpeaker.name}</b> 先開始描述
              </span>
            </div>
          )}

          {/* 本局玩家名單（支援 16 人緊湊顯示） */}
          <div className="flex flex-wrap gap-1.5 justify-center">
            {gs.participantIds.map((id) => {
              const p = playerMap[id];
              return (
                <span
                  key={id}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                    id === playerId
                      ? 'bg-fuchsia-500/20 border-fuchsia-400/40 text-fuchsia-200'
                      : 'bg-white/5 border-white/10 text-white/75'
                  }`}
                >
                  {p?.avatar} {p?.name}
                </span>
              );
            })}
          </div>
        </div>

        {/* 底部固定單手拇指操作區 */}
        <div className="sticky bottom-0 pt-2 pb-1 bg-gradient-to-t from-[#0b0914] via-[#0b0914]/95 to-transparent">
          {isHost ? (
            <div className="space-y-2">
              <button
                onClick={() => {
                  sfx.win();
                  client.sendAction('game:reveal');
                }}
                className="w-full min-h-[54px] py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 via-fuchsia-600 to-violet-600 font-black text-base text-white shadow-lg flex items-center justify-center gap-2 active:scale-95 transition"
              >
                <Sparkles className="w-5 h-5" />
                <span>結束本局，揭曉底牌</span>
              </button>
              <button
                onClick={() => {
                  sfx.tap();
                  onReplay();
                }}
                className="w-full min-h-[44px] py-2.5 rounded-2xl bg-white/8 border border-white/10 text-white/75 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>跳過這題，直接重發</span>
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-white/45 py-2">
              等現場分出勝負後，由房主按下「結束本局」揭曉底牌
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // 階段二：結束本局，全場揭曉底牌與身分（16 人優先排序臥底在最上方）
  // ==========================================
  const rolePriority = { spy: 0, blank: 1, civilian: 2 };
  const sortedRoles = gs.revealAll
    ? Object.entries(gs.revealAll.roles).sort(
        (a, b) => (rolePriority[a[1].role] ?? 9) - (rolePriority[b[1].role] ?? 9)
      )
    : [];

  return (
    <div className="flex flex-col flex-1 justify-between gap-4">
      <div className="rounded-3xl bg-gradient-to-b from-fuchsia-950/70 to-[#141028] border border-fuchsia-500/40 p-4 space-y-4">
        <div className="text-center space-y-0.5">
          <div className="text-xs font-bold text-amber-300 tracking-wider uppercase">
            第 {gs.roundNumber} 局 • 底牌揭曉
          </div>
          <div className="text-xl font-black text-white">🕵️ 真相大白！</div>
        </div>

        {gs.revealAll && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 p-3.5 text-center">
                <div className="text-xs text-emerald-300 font-semibold mb-1">平民題目</div>
                <div className="text-xl font-black text-white break-keep">
                  {gs.revealAll.civilianWord}
                </div>
              </div>
              <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 p-3.5 text-center">
                <div className="text-xs text-rose-300 font-semibold mb-1">臥底題目</div>
                <div className="text-xl font-black text-white break-keep">
                  {gs.revealAll.spyWord}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-white/50 font-semibold">
                全員身分名單（臥底優先置頂 • 共 {sortedRoles.length} 人）
              </div>
              <div className="grid grid-cols-2 gap-2 max-h-[38dvh] overflow-y-auto pr-0.5">
                {sortedRoles.map(([id, info]) => {
                  const p = playerMap[id];
                  const badge =
                    info.role === 'spy'
                      ? 'bg-rose-500/35 text-rose-100 border-rose-400/60'
                      : info.role === 'blank'
                        ? 'bg-amber-500/30 text-amber-100 border-amber-400/50'
                        : 'bg-white/5 text-white/75 border-white/10';
                  return (
                    <div
                      key={id}
                      className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-1 ${badge}`}
                    >
                      <span className="truncate font-bold text-xs">
                        {p?.avatar} {p?.name}
                      </span>
                      <span className="text-[11px] font-black shrink-0">
                        {info.role === 'spy' ? '🕵️ 臥底' : info.role === 'blank' ? '🃏 白板' : '平民'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 底部固定操作區 */}
      <div className="sticky bottom-0 pt-2 pb-1 bg-gradient-to-t from-[#0b0914] via-[#0b0914]/95 to-transparent">
        {isHost ? (
          <div className="flex gap-2.5">
            <button
              onClick={() => {
                sfx.tap();
                onReplay();
              }}
              className="flex-1 min-h-[54px] py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-fuchsia-500 to-violet-600 font-black text-white flex items-center justify-center gap-2 active:scale-95 shadow-lg"
            >
              <RotateCcw className="w-5 h-5" />
              <span>開始下一局（不重複）</span>
            </button>
            <button
              onClick={onReturnLobby}
              className="px-4 min-h-[54px] rounded-2xl bg-white/10 font-bold text-sm active:scale-95 shrink-0"
            >
              換分類
            </button>
          </div>
        ) : (
          <div className="text-center text-xs text-white/50 py-2">等待房主開始下一局...</div>
        )}
      </div>
    </div>
  );
}

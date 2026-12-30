import React, { useState } from 'react';
import { Eye, EyeOff, Vote, ArrowRight, RotateCcw, Crown, Utensils } from 'lucide-react';
import { sfx } from '../utils/sound';

export default function UndercoverGame({ room, playerId, isHost, socket, onReplay, onReturnLobby }) {
  const gs = room.gameState;
  const [hideWord, setHideWord] = useState(false);

  const playerMap = Object.fromEntries(room.players.map((p) => [p.id, p]));
  const isAlive = gs.aliveIds.includes(playerId);
  const currentSpeakerId = gs.speakingOrder[gs.currentSpeakerIndex];
  const currentSpeaker = playerMap[currentSpeakerId];

  const handleVote = (targetId) => {
    if (!isAlive || gs.myVote || targetId === playerId) return;
    sfx.tap();
    socket.emit('undercover:vote', { targetId });
  };

  return (
    <div className="space-y-4">
      {/* 類別與回合標頭 */}
      <div className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-fuchsia-500/20 to-violet-500/20 border border-white/15 p-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/25 flex items-center justify-center text-amber-300">
            <Utensils className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-white/60">本局美食類別</div>
            <div className="font-bold text-amber-200">{gs.category}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-white/60">第 {gs.round} 回合</div>
          <div className="text-sm font-bold text-fuchsia-300">
            存活 {gs.aliveIds.length} 人
          </div>
        </div>
      </div>

      {/* 我的秘密美食詞卡片（點擊可遮蔽防旁邊偷看） */}
      {gs.myWord && (
        <button
          type="button"
          onClick={() => {
            sfx.tap();
            setHideWord((v) => !v);
          }}
          className="w-full rounded-3xl bg-[#18132e] border-2 border-fuchsia-500/40 p-5 text-center shadow-lg active:scale-[0.98] transition"
        >
          <div className="flex items-center justify-center gap-1.5 text-xs text-fuchsia-300 mb-2">
            {hideWord ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{hideWord ? '已遮蔽（點擊顯示你的題目）' : '你的秘密美食（點擊可遮蔽防偷看）'}</span>
          </div>
          <div className="text-3xl font-black tracking-wide text-white min-h-[42px] flex items-center justify-center">
            {hideWord ? '• • • • •' : gs.myWord}
          </div>
          {!isAlive && gs.phase !== 'game_over' && (
            <div className="mt-2 inline-block px-3 py-1 rounded-full bg-rose-500/25 text-rose-300 text-xs font-bold">
              你已出局，請保持安靜觀戰 🤫
            </div>
          )}
        </button>
      )}

      {/* 階段一：口頭輪流描述 */}
      {gs.phase === 'speaking' && (
        <div className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-4">
          <div className="text-center">
            <div className="text-xs text-white/50 uppercase tracking-wider mb-1">現在輪到誰描述</div>
            <div className="text-4xl mb-1">{currentSpeaker?.avatar}</div>
            <div className="text-2xl font-black text-white">
              {currentSpeaker?.name}
              {currentSpeakerId === playerId && (
                <span className="ml-2 text-sm px-2.5 py-0.5 rounded-full bg-fuchsia-500 text-white align-middle">
                  輪到你！
                </span>
              )}
            </div>
            <p className="text-sm text-white/60 mt-1">
              口頭用一句話形容你的美食，不能直接講出題目裡的字！
            </p>
          </div>

          {/* 發言順序清單 */}
          <div className="flex flex-wrap gap-2 justify-center">
            {gs.speakingOrder.map((id, idx) => {
              const p = playerMap[id];
              const isCurrent = idx === gs.currentSpeakerIndex;
              const isDone = idx < gs.currentSpeakerIndex;
              return (
                <div
                  key={id}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 border ${
                    isCurrent
                      ? 'bg-fuchsia-600 border-fuchsia-400 text-white scale-105'
                      : isDone
                        ? 'bg-white/5 border-white/10 text-white/40 line-through'
                        : 'bg-white/5 border-white/10 text-white/80'
                  }`}
                >
                  <span>{p?.avatar}</span>
                  <span>{p?.name}</span>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2.5 pt-1">
            {(currentSpeakerId === playerId || isHost) && (
              <button
                onClick={() => {
                  sfx.tap();
                  socket.emit('undercover:next_speaker');
                }}
                className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-violet-600 font-bold text-white flex items-center justify-center gap-2 active:scale-95 transition"
              >
                <span>
                  {gs.currentSpeakerIndex + 1 < gs.speakingOrder.length ? '講完了，換下一位' : '全員講完，開始投票'}
                </span>
                <ArrowRight className="w-5 h-5" />
              </button>
            )}
            {isHost && gs.currentSpeakerIndex + 1 < gs.speakingOrder.length && (
              <button
                onClick={() => {
                  sfx.tap();
                  socket.emit('undercover:start_vote');
                }}
                className="px-4 py-4 rounded-2xl bg-white/10 text-white/80 font-bold text-sm active:scale-95"
              >
                直接投票
              </button>
            )}
          </div>
        </div>
      )}

      {/* 階段二：同步匿名投票 */}
      {gs.phase === 'voting' && (
        <div className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-lg">
              <Vote className="w-5 h-5 text-fuchsia-400" />
              <span>票選你懷疑的臥底</span>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-white/10 text-white/70">
              已投 {gs.votedPlayerIds.length} / {gs.aliveIds.length}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {gs.aliveIds.map((id) => {
              const p = playerMap[id];
              const isMe = id === playerId;
              const selected = gs.myVote === id;
              const hasVoted = gs.votedPlayerIds.includes(id);
              return (
                <button
                  key={id}
                  disabled={!isAlive || isMe || Boolean(gs.myVote)}
                  onClick={() => handleVote(id)}
                  className={`rounded-2xl p-4 border text-left transition active:scale-95 ${
                    selected
                      ? 'bg-fuchsia-600/35 border-fuchsia-400'
                      : isMe
                        ? 'bg-white/5 border-white/10 opacity-50'
                        : 'bg-white/8 border-white/15 hover:border-fuchsia-400/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-2xl">{p?.avatar}</span>
                    {hasVoted && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                        已投
                      </span>
                    )}
                  </div>
                  <div className="font-bold truncate">{p?.name}</div>
                  <div className="text-xs text-white/50">
                    {isMe ? '不能投自己' : selected ? '已投給他' : '點擊投票'}
                  </div>
                </button>
              );
            })}
          </div>

          {isHost && (
            <button
              onClick={() => {
                sfx.tap();
                socket.emit('undercover:finalize_vote');
              }}
              className="w-full py-3.5 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold text-sm active:scale-95"
            >
              房主：立即結束並開票
            </button>
          )}
        </div>
      )}

      {/* 階段三：本輪開票結果 */}
      {gs.phase === 'round_result' && gs.lastResult && (
        <div className="rounded-3xl bg-white/5 border border-amber-400/40 p-5 space-y-4 text-center">
          <div className="text-2xl font-black text-amber-300">{gs.lastResult.message}</div>

          {gs.lastResult.drinkSummary?.length > 0 && (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/30 p-4 space-y-1.5 text-left">
              <div className="text-xs font-bold text-rose-300 uppercase">🍻 喝酒懲罰</div>
              {gs.lastResult.drinkSummary.map((line, i) => (
                <div key={i} className="text-sm font-semibold text-white">
                  • {line}
                </div>
              ))}
            </div>
          )}

          {isHost ? (
            <button
              onClick={() => {
                sfx.tap();
                socket.emit('undercover:next_round');
              }}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-violet-600 font-bold text-white active:scale-95"
            >
              進入第 {gs.round + 1} 回合
            </button>
          ) : (
            <div className="text-sm text-white/60">等待房主開啟下一回合...</div>
          )}
        </div>
      )}

      {/* 階段四：遊戲結束揭曉底牌 */}
      {gs.phase === 'game_over' && gs.revealAll && (
        <div className="rounded-3xl bg-gradient-to-b from-fuchsia-950/70 to-[#141028] border border-fuchsia-500/40 p-5 space-y-4">
          <div className="text-center space-y-1">
            <Crown className="w-10 h-10 text-amber-400 mx-auto" />
            <div className="text-2xl font-black">
              {gs.winner === 'civilian' ? '🎉 平民大獲全勝！' : '🕵️ 臥底成功潛伏獲勝！'}
            </div>
            <div className="text-sm text-white/70">{gs.lastResult?.message}</div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 p-3 text-center">
              <div className="text-xs text-emerald-300 mb-1">平民美食詞</div>
              <div className="text-xl font-black text-white">{gs.revealAll.civilianWord}</div>
            </div>
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/30 p-3 text-center">
              <div className="text-xs text-rose-300 mb-1">臥底美食詞</div>
              <div className="text-xl font-black text-white">{gs.revealAll.spyWord}</div>
            </div>
          </div>

          {gs.lastResult?.drinkSummary?.length > 0 && (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/30 p-3.5 space-y-1">
              <div className="text-xs font-bold text-rose-300">🍻 本局懲罰結算</div>
              {gs.lastResult.drinkSummary.map((line, i) => (
                <div key={i} className="text-sm font-semibold">
                  • {line}
                </div>
              ))}
            </div>
          )}

          {/* 所有人身份揭曉 */}
          <div className="space-y-2">
            <div className="text-xs text-white/50 font-semibold">全員身分揭曉</div>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(gs.revealAll.roles).map(([id, info]) => {
                const p = playerMap[id];
                const badge =
                  info.role === 'spy'
                    ? 'bg-rose-500/30 text-rose-200 border-rose-400/40'
                    : info.role === 'blank'
                      ? 'bg-amber-500/30 text-amber-200 border-amber-400/40'
                      : 'bg-white/5 text-white/80 border-white/10';
                return (
                  <div key={id} className={`rounded-xl border px-3 py-2 flex items-center justify-between ${badge}`}>
                    <span className="truncate font-semibold text-sm">
                      {p?.avatar} {p?.name}
                    </span>
                    <span className="text-xs font-bold shrink-0 ml-1">
                      {info.role === 'spy' ? '臥底' : info.role === 'blank' ? '白板' : '平民'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {isHost && (
            <div className="flex gap-2.5 pt-2">
              <button
                onClick={onReplay}
                className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-violet-600 font-bold text-white flex items-center justify-center gap-2 active:scale-95"
              >
                <RotateCcw className="w-5 h-5" />
                <span>再來一局（不重複）</span>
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

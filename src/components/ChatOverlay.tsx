import React, { useEffect, useRef, useState } from 'react';
import { ChatMessage, isCreatorMod } from '../game/types';

interface ChatOverlayProps {
  messages: ChatMessage[];
  chatOpen: boolean;
  onSetChatOpen: (open: boolean) => void;
  onSendInput: (rawText: string) => void;
  clanTag?: string | null;
  chatChannel: 'world' | 'clan';
  onSetChatChannel: (ch: 'world' | 'clan') => void;
  prefillText?: string | null;
  onClearPrefill?: () => void;
}

export const ChatOverlay: React.FC<ChatOverlayProps> = ({
  messages,
  chatOpen,
  onSetChatOpen,
  onSendInput,
  clanTag,
  chatChannel,
  onSetChatChannel,
  prefillText,
  onClearPrefill,
}) => {
  const [draft, setDraft] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'world' | 'clan'>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (prefillText) {
      setDraft(prefillText);
      onSetChatOpen(true);
      onClearPrefill?.();
    }
  }, [prefillText, onSetChatOpen, onClearPrefill]);

  useEffect(() => {
    if (!clanTag && filterTab === 'clan') {
      setFilterTab('all');
    }
  }, [clanTag, filterTab]);

  useEffect(() => {
    if (chatOpen) {
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(id);
    } else {
      inputRef.current?.blur();
    }
  }, [chatOpen]);

  const filteredMessages =
    !chatOpen || filterTab === 'all'
      ? messages
      : filterTab === 'clan'
      ? messages.filter((m) => m.kind === 'clan')
      : messages.filter((m) => m.kind !== 'clan');

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [filteredMessages, chatOpen, filterTab]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (trimmed) {
      onSendInput(trimmed);
      setDraft('');
    }
    onSetChatOpen(false);
  };

  const recentVisible = chatOpen ? filteredMessages.slice(-30) : filteredMessages.slice(-5);

  return (
    <div className="pointer-events-none flex flex-col items-start gap-1.5 w-full max-w-md mt-2">
      {/* Channel Filter Tabs when Chat is Open */}
      {chatOpen && clanTag && (
        <div className="pointer-events-auto flex items-center gap-1">
          {(['all', 'world', 'clan'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setFilterTab(tab);
                if (tab === 'clan') onSetChatChannel('clan');
                if (tab === 'world') onSetChatChannel('world');
              }}
              className={`px-2 py-0.5 text-[11px] font-bold rounded-[3px] cursor-pointer whitespace-nowrap ${
                filterTab === tab
                  ? tab === 'clan'
                    ? 'bg-cyan-700 border border-cyan-400 text-white'
                    : 'bg-[#2d3e52] border border-[#f3e6b3] text-[#f3e6b3]'
                  : 'bg-[#18181d]/90 border border-[#3d3e47] text-slate-300 hover:text-white'
              }`}
            >
              {tab === 'all' ? 'All' : tab === 'world' ? 'World' : `Guild [${clanTag}]`}
            </button>
          ))}
        </div>
      )}

      {/* Recent Messages Log */}
      {recentVisible.length > 0 && (
        <div
          ref={logRef}
          className={`w-full rounded-[3px] px-2.5 py-1.5 space-y-1 text-xs font-sans leading-snug transition-colors ${
            chatOpen
              ? 'pointer-events-auto bg-[#141720]/92 border border-[#3d3e47] max-h-48 overflow-y-auto shadow-md'
              : 'bg-[#141720]/55 border border-transparent max-h-28 overflow-hidden'
          }`}
        >
          {recentVisible.map((m) => {
            const modSender = isCreatorMod(m.sender);
            const modTarget = isCreatorMod(m.target);
            if (m.kind === 'system') {
              const isServerError = m.sender === 'Server';
              const parts = m.text.split(/\b(Bitdawn|Mailbox|dan)\b/gi);
              return (
                <div
                  key={m.id}
                  className={`${
                    isServerError ? 'text-rose-300 font-semibold' : 'text-[#f3e6b3]'
                  } pixel-shadow break-words`}
                >
                  {parts.map((part, idx) =>
                    isCreatorMod(part) ? (
                      <span key={idx} className="font-bold rainbow-name">
                        {part}
                      </span>
                    ) : (
                      <React.Fragment key={idx}>{part}</React.Fragment>
                    ),
                  )}
                </div>
              );
            }
            if (m.kind === 'clan') {
              return (
                <div key={m.id} className="text-cyan-300 pixel-shadow break-words">
                  <span className="font-bold text-cyan-200">
                    [{m.clanTag ? `Guild · ${m.clanTag}` : 'Guild'}]
                  </span>{' '}
                  {m.sender !== 'Clan' && m.sender !== 'Guild' && (
                    <>
                      <span className={modSender ? 'font-bold rainbow-name' : 'font-bold text-cyan-100'}>
                        {`<${m.sender}>`}
                      </span>{' '}
                    </>
                  )}
                  <span>{m.text}</span>
                </div>
              );
            }
            if (m.kind === 'sb') {
              return (
                <div key={m.id} className="text-amber-300 font-semibold pixel-shadow break-words">
                  [SB ·{' '}
                  <span className={modSender ? 'font-bold rainbow-name' : ''}>
                    {m.sender}
                  </span>
                  {m.world ? ` @ ${m.world}` : ''}] {m.text}
                </div>
              );
            }
            if (m.kind === 'whisper') {
              return (
                <div key={m.id} className="text-fuchsia-300 pixel-shadow break-words">
                  [Whisper{' '}
                  <span className={modSender ? 'font-bold rainbow-name' : ''}>
                    {m.sender}
                  </span>{' '}
                  →{' '}
                  <span className={modTarget ? 'font-bold rainbow-name' : ''}>
                    {m.target}
                  </span>
                  ] {m.text}
                </div>
              );
            }
            if (m.kind === 'emote') {
              return (
                <div key={m.id} className="text-sky-300 italic pixel-shadow break-words">
                  *{' '}
                  <span className={modSender ? 'font-bold not-italic rainbow-name' : ''}>
                    {m.sender}
                  </span>{' '}
                  {m.text}
                </div>
              );
            }
            return (
              <div key={m.id} className="text-slate-100 pixel-shadow break-words">
                <span className={modSender ? 'font-bold rainbow-name' : 'font-bold text-[#93c5fd]'}>
                  {`<${m.sender}>`}
                </span>{' '}
                <span>{m.text}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Input Bar / Toggle */}
      <div className="pointer-events-auto flex items-center gap-1.5 w-full">
        {chatOpen ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5 w-full">
            {clanTag && (
              <button
                type="button"
                onClick={() => onSetChatChannel(chatChannel === 'clan' ? 'world' : 'clan')}
                title="Switch between World chat and cross-world Guild chat"
                className={`h-9 px-2 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap border ${
                  chatChannel === 'clan'
                    ? 'bg-cyan-700 hover:bg-cyan-600 border-cyan-400 text-white'
                    : 'bg-[#1f222d] hover:bg-[#2a2e3d] border-[#3d3e47] text-slate-200'
                }`}
              >
                {chatChannel === 'clan' ? `[${clanTag}]` : 'World'}
              </button>
            )}
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  onSetChatOpen(false);
                }
              }}
              maxLength={220}
              placeholder={
                clanTag && chatChannel === 'clan'
                  ? `Message [${clanTag}] guild (or /command)...`
                  : clanTag
                  ? 'Say something, /g <guild msg>, or /help...'
                  : 'Say something or type /help...'
              }
              className="game-input flex-1 h-9 px-2.5 text-xs sm:text-sm rounded-[3px]"
            />
            <button
              type="submit"
              className="game-btn h-9 px-3 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Send
            </button>
            <button
              type="button"
              onClick={() => onSetChatOpen(false)}
              className="game-btn h-9 px-2.5 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Close
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => onSetChatOpen(true)}
            className="px-2.5 py-1 rounded-[3px] bg-[#18181d]/85 hover:bg-[#232631] border border-[#3d3e47] text-[11px] font-sans text-slate-200 cursor-pointer whitespace-nowrap"
          >
            {clanTag
              ? `Enter to chat (${chatChannel === 'clan' ? `Guild [${clanTag}]` : 'World'}) · /g · /help`
              : 'Press Enter to chat or /help'}
          </button>
        )}
      </div>
    </div>
  );
};

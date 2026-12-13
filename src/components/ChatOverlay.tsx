import React, { useEffect, useRef, useState } from 'react';
import { ChatMessage, isCreatorMod } from '../game/types';

interface ChatOverlayProps {
  messages: ChatMessage[];
  chatOpen: boolean;
  onSetChatOpen: (open: boolean) => void;
  onSendInput: (rawText: string) => void;
  prefillText?: string | null;
  onClearPrefill?: () => void;
}

export const ChatOverlay: React.FC<ChatOverlayProps> = ({
  messages,
  chatOpen,
  onSetChatOpen,
  onSendInput,
  prefillText,
  onClearPrefill,
}) => {
  const [draft, setDraft] = useState('');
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
    if (chatOpen) {
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(id);
    } else {
      inputRef.current?.blur();
    }
  }, [chatOpen]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages, chatOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (trimmed) {
      onSendInput(trimmed);
      setDraft('');
    }
    onSetChatOpen(false);
  };

  const recentVisible = chatOpen ? messages.slice(-30) : messages.slice(-5);

  return (
    <div className="pointer-events-none flex flex-col items-start gap-1.5 w-full max-w-md mt-2">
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
              const parts = m.text.split(/\b(Bitdawn|Mailbox)\b/gi);
              return (
                <div key={m.id} className="text-[#f3e6b3] pixel-shadow break-words">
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
              placeholder="Say something or type /help..."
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
            Press Enter to chat or /help
          </button>
        )}
      </div>
    </div>
  );
};

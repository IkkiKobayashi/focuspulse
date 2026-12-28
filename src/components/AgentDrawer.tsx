import React, { useEffect, useRef, useState } from 'react';
import { Check, Send, Trash2, X } from 'lucide-react';
import type { AgentAction, AgentMessage, EnergyLevel, FocusPlan, LaterTask, ParkedThought, StreakSummary } from '../types';
import { formatClock } from '../utils/time';
import { apiFetch } from '../lib/api';
import { PaceBuddy } from './Mascot';

const STARTER_PROMPTS = [
  'What should I do next?',
  'Add a 10m stretch break',
  "I'm tired — re-pace to low energy",
  'Shift my schedule to now',
];

export interface AgentSyncPayload {
  plan: FocusPlan | null;
  streak: StreakSummary;
  thoughts: ParkedThought[];
  laterTasks: LaterTask[];
}

interface AgentDrawerProps {
  open: boolean;
  energy: EnergyLevel;
  onClose: () => void;
  onSync: (payload: AgentSyncPayload) => void;
}

export const AgentDrawer: React.FC<AgentDrawerProps> = ({
  open,
  energy,
  onClose,
  onSync,
}) => {
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    if (window.matchMedia('(min-width: 640px)').matches) {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  if (!open) return null;

  const sendMessage = async (raw: string) => {
    const text = raw.trim();
    if (text.length < 2 || sending) return;
    setErrorMsg(null);

    const history = messages.slice(-8).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setInput('');
    setSending(true);

    try {
      const res = await apiFetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history,
          startLabel: formatClock(new Date()),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        actions?: AgentAction[];
        mode?: 'gateway' | 'local';
        plan?: FocusPlan | null;
        streak?: StreakSummary;
        thoughts?: ParkedThought[];
        laterTasks?: LaterTask[];
        error?: string;
      };
      if (!res.ok || !data.reply) {
        throw new Error(data.error ?? 'Could not reach Pace Coach.');
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.reply!,
          actions: data.actions ?? [],
          mode: data.mode,
        },
      ]);

      if (data.streak) {
        onSync({
          plan: data.plan ?? null,
          streak: data.streak,
          thoughts: data.thoughts ?? [],
          laterTasks: data.laterTasks ?? [],
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/25 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="coach-title"
        className="glass-modal sheet-up flex h-[88dvh] sm:h-full w-full sm:max-w-[410px] flex-col rounded-b-none sm:rounded-r-none sm:rounded-l-[28px] overflow-hidden"
      >
        {/* Mobile grabber handle */}
        <div
          className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--ink)]/15 sm:hidden"
          aria-hidden="true"
        />
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--ink)]/10 p-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <PaceBuddy mood={sending ? 'focused' : energy} size={42} className="shrink-0" />
            <div className="min-w-0">
              <h2 id="coach-title" className="font-display text-lg font-black text-[var(--ink)] leading-tight">
                Pace Coach
              </h2>
              <p className="text-xs font-bold text-[var(--muted)] truncate">
                Ask to adjust, re-pace, or add blocks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setErrorMsg(null);
                }}
                aria-label="Clear chat"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--muted)] hover:bg-black/5 hover:text-[var(--ink)] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Pace Coach"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/75 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-2">
              <div className="rounded-2xl border border-white/85 bg-white/65 p-4 text-sm font-bold text-[var(--muted)]">
                Tell me how your energy feels or what changed today—I can add breaks, shift timestamps, re-pace unfinished blocks, or park distracting thoughts right into your schedule.
              </div>
              <div className="flex flex-wrap gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="min-h-[44px] rounded-full border border-white/85 bg-white/80 px-3.5 py-2 text-left text-xs font-extrabold text-[var(--ink)] hover:bg-white cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col gap-1.5 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm font-bold ${
                    msg.role === 'user'
                      ? 'bg-[var(--accent)] text-white rounded-br-md'
                      : 'border border-white/85 bg-white/85 text-[var(--ink)] rounded-bl-md'
                  }`}
                >
                  {msg.content}
                </div>

                {msg.actions && msg.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-w-[92%]">
                    {msg.actions.map((action, aIdx) => (
                      <span
                        key={aIdx}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--done-soft)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--done)]"
                      >
                        <Check className="h-3 w-3 shrink-0" />
                        <span>{action.summary}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-white/85 bg-white/80 px-3.5 py-2 text-xs font-extrabold text-[var(--muted)]">
              Updating your flow...
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50/95 px-3.5 py-2.5 text-xs font-bold text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="border-t border-[var(--ink)]/10 p-3.5 mobile-sheet-pb flex items-center gap-2"
        >
          <label htmlFor="coach-input" className="sr-only">
            Message Pace Coach
          </label>
          <input
            ref={inputRef}
            id="coach-input"
            type="text"
            maxLength={1000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. Add a 10m break..."
            className="min-w-0 flex-1 min-h-[44px] rounded-full border border-white/90 bg-white/90 px-4 text-base sm:text-sm font-bold focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || input.trim().length < 2}
            aria-label="Send message"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </section>
    </div>
  );
};

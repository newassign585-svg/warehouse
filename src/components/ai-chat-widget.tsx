"use client"

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  type KeyboardEvent,
} from "react"
import { cn } from "@/lib/utils"
import { useAIChat, type ChatMessage } from "@/hooks/use-ai-chat"
import {
  Bot,
  X,
  Send,
  Plus,
  ChevronLeft,
  Trash2,
  MessageSquare,
  Loader2,
  AlertCircle,
  Database,
  RotateCcw,
  Sparkles,
} from "lucide-react"

// ─────────────────────────────────────────────────────────────────────────────
// Suggested prompts shown on empty state
// ─────────────────────────────────────────────────────────────────────────────
const SUGGESTED_PROMPTS = [
  "How many loading tasks are done today today?",
  "Which loaders are available right now?",
  "Total quantity loaded this week by product",
  "Show today's task submissions and remarks",
  "Top 5 loaders by quantity loaded this month",
  "Which shift is currently active?",
  "Show loader attendance for today",
]

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  } catch {
    return ""
  }
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
    })
  } catch {
    return ""
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Message bubble
// ─────────────────────────────────────────────────────────────────────────────
function MessageBubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === "user"
  const [showSQL, setShowSQL] = useState(false)

  return (
    <div className={cn("flex gap-2 px-3 py-1", isUser ? "flex-row-reverse" : "flex-row")}>
      {/* Avatar */}
      {!isUser && (
        <div className="shrink-0 w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center mt-1">
          <Bot size={14} className="text-white" />
        </div>
      )}

      <div className={cn("flex flex-col gap-1 max-w-[80%]", isUser ? "items-end" : "items-start")}>
        {/* Bubble */}
        <div
          className={cn(
            "px-3 py-2 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words",
            isUser
              ? "bg-blue-600 text-white rounded-tr-sm"
              : msg.isError
              ? "bg-red-50 text-red-700 border border-red-200 rounded-tl-sm"
              : "bg-white text-gray-800 border border-gray-100 shadow-sm rounded-tl-sm"
          )}
        >
          {msg.isError && (
            <span className="flex items-center gap-1 text-xs font-medium text-red-500 mb-1">
              <AlertCircle size={12} /> Error
            </span>
          )}
          {msg.content}
        </div>

        {/* SQL chip */}
        {!isUser && msg.sql_query && (
          <button
            onClick={() => setShowSQL((v) => !v)}
            className="flex items-center gap-1 text-[10px] text-blue-500 hover:text-blue-700 transition-colors"
          >
            <Database size={10} />
            {showSQL ? "Hide SQL" : `View SQL · ${msg.result_row_count ?? 0} rows`}
          </button>
        )}

        {showSQL && msg.sql_query && (
          <div className="bg-gray-900 text-green-300 text-[10px] font-mono rounded-lg p-2 max-w-full overflow-x-auto leading-relaxed">
            {msg.sql_query}
          </div>
        )}

        {/* Timestamp */}
        <span className="text-[10px] text-gray-400 px-1">{formatTime(msg.created_at)}</span>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Typing indicator
// ─────────────────────────────────────────────────────────────────────────────
function TypingIndicator() {
  return (
    <div className="flex gap-2 px-3 py-1">
      <div className="shrink-0 w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center">
        <Bot size={14} className="text-white" />
      </div>
      <div className="bg-white border border-gray-100 shadow-sm rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Conversation list item
// ─────────────────────────────────────────────────────────────────────────────
function ConversationItem({
  id,
  title,
  updated_at,
  isActive,
  onOpen,
  onDelete,
}: {
  id: number
  title: string
  updated_at: string
  isActive: boolean
  onOpen: () => void
  onDelete: () => void
}) {
  return (
    <button
      onClick={onOpen}
      className={cn(
        "w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all group",
        isActive
          ? "bg-blue-50 border border-blue-200"
          : "hover:bg-gray-50 border border-transparent"
      )}
    >
      <div className={cn(
        "shrink-0 w-8 h-8 rounded-full flex items-center justify-center",
        isActive ? "bg-blue-100" : "bg-gray-100 group-hover:bg-blue-50"
      )}>
        <MessageSquare size={14} className={isActive ? "text-blue-600" : "text-gray-500"} />
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn(
          "text-xs font-medium truncate",
          isActive ? "text-blue-700" : "text-gray-700"
        )}>
          {title || "New Conversation"}
        </p>
        <p className="text-[10px] text-gray-400">{formatDate(updated_at)}</p>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onDelete()
        }}
        className="shrink-0 opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-red-50 hover:text-red-500 text-gray-400 transition-all"
      >
        <Trash2 size={12} />
      </button>
    </button>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Main chat window
// ─────────────────────────────────────────────────────────────────────────────
function ChatWindow({ onClose }: { onClose: () => void }) {
  const {
    conversations,
    activeConversationId,
    messages,
    isLoading,
    isSending,
    error,
    loadConversations,
    openConversation,
    sendMessage,
    deleteConversation,
    resetToNew,
  } = useAIChat()

  const [input, setInput] = useState("")
  const [showHistory, setShowHistory] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // Load conversations when history panel opens
  useEffect(() => {
    if (showHistory) loadConversations()
  }, [showHistory, loadConversations])

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, isSending])

  // Focus input on mount
  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 100)
  }, [])

  const handleSend = useCallback(async () => {
    const text = input.trim()
    if (!text || isSending) return
    setInput("")
    await sendMessage(text)
  }, [input, isSending, sendMessage])

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleSuggestion = (prompt: string) => {
    setInput(prompt)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const isNewChat = messages.length === 0

  return (
    <div className="flex flex-col h-full bg-gray-50 overflow-hidden">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-blue-600 px-4 py-3 flex items-center gap-3 shadow-sm">
        {showHistory ? (
          <button
            onClick={() => setShowHistory(false)}
            className="text-white/80 hover:text-white transition-colors"
          >
            <ChevronLeft size={20} />
          </button>
        ) : (
          <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
            <Bot size={18} className="text-white" />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-sm leading-none">
            {showHistory ? "Conversations" : "Warehouse AI"}
          </p>
          {!showHistory && (
            <p className="text-white/70 text-[10px] mt-0.5">
              {isSending ? "Thinking…" : "Ask anything about your warehouse"}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!showHistory && (
            <>
              <button
                onClick={() => setShowHistory(true)}
                title="Chat history"
                className="p-2 rounded-full hover:bg-white/20 text-white/80 hover:text-white transition-colors"
              >
                <MessageSquare size={16} />
              </button>
              {activeConversationId && (
                <button
                  onClick={resetToNew}
                  title="New chat"
                  className="p-2 rounded-full hover:bg-white/20 text-white/80 hover:text-white transition-colors"
                >
                  <Plus size={16} />
                </button>
              )}
            </>
          )}
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/20 text-white/80 hover:text-white transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* ── History Panel ───────────────────────────────────────────────────── */}
      {showHistory ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          <button
            onClick={() => { resetToNew(); setShowHistory(false) }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 border-dashed border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-all text-blue-600 group"
          >
            <div className="w-8 h-8 rounded-full bg-blue-100 group-hover:bg-blue-200 flex items-center justify-center transition-colors">
              <Plus size={14} />
            </div>
            <span className="text-xs font-medium">New Conversation</span>
          </button>

          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 size={20} className="animate-spin text-blue-500" />
            </div>
          ) : conversations.length === 0 ? (
            <div className="text-center py-10 text-gray-400 text-xs">
              No conversations yet
            </div>
          ) : (
            conversations.map((c) => (
              <ConversationItem
                key={c.id}
                id={c.id}
                title={c.title}
                updated_at={c.updated_at}
                isActive={c.id === activeConversationId}
                onOpen={() => { openConversation(c.id); setShowHistory(false) }}
                onDelete={() => deleteConversation(c.id)}
              />
            ))
          )}
        </div>
      ) : (
        <>
          {/* ── Messages ──────────────────────────────────────────────────── */}
          <div className="flex-1 overflow-y-auto py-3 space-y-0.5 scroll-smooth">
            {/* Empty / welcome state */}
            {isNewChat && !isLoading && (
              <div className="px-4 pt-4 pb-2">
                <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-100 rounded-2xl p-4 mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center">
                      <Sparkles size={14} className="text-white" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-800">Hi! I&apos;m your Warehouse AI</p>
                      <p className="text-[10px] text-gray-500">Ask me anything about operations</p>
                    </div>
                  </div>
                </div>

                <p className="text-[11px] font-medium text-gray-500 mb-2 px-1">Try asking:</p>
                <div className="flex flex-col gap-1.5">
                  {SUGGESTED_PROMPTS.map((p) => (
                    <button
                      key={p}
                      onClick={() => handleSuggestion(p)}
                      className="text-left text-xs px-3 py-2 rounded-xl bg-white border border-gray-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 text-gray-600 transition-all shadow-sm active:scale-[0.98]"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isLoading && messages.length === 0 && (
              <div className="flex justify-center py-8">
                <Loader2 size={20} className="animate-spin text-blue-500" />
              </div>
            )}

            {messages.map((msg) => (
              <MessageBubble key={msg.id} msg={msg} />
            ))}

            {isSending && <TypingIndicator />}

            {/* Error banner */}
            {error && !isSending && (
              <div className="mx-3 px-3 py-2 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs text-red-600">
                <AlertCircle size={12} className="shrink-0" />
                <span className="flex-1">{error}</span>
                <button onClick={resetToNew} className="shrink-0 hover:text-red-800">
                  <RotateCcw size={12} />
                </button>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* ── Input Bar ─────────────────────────────────────────────────── */}
          <div className="shrink-0 bg-white border-t border-gray-100 px-3 py-2.5">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value)
                  // Auto-resize
                  e.target.style.height = "auto"
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 100)}px`
                }}
                onKeyDown={handleKeyDown}
                placeholder="Ask about your warehouse…"
                rows={1}
                disabled={isSending}
                className={cn(
                  "flex-1 resize-none bg-gray-100 rounded-2xl px-4 py-2.5 text-sm text-gray-800",
                  "placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white",
                  "transition-all leading-relaxed max-h-[100px] overflow-y-auto",
                  "disabled:opacity-60"
                )}
                style={{ height: "40px" }}
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || isSending}
                className={cn(
                  "shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-all",
                  "active:scale-95",
                  input.trim() && !isSending
                    ? "bg-blue-600 text-white shadow-md hover:bg-blue-700"
                    : "bg-gray-200 text-gray-400 cursor-not-allowed"
                )}
              >
                {isSending ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={16} />
                )}
              </button>
            </div>
            <p className="text-[9px] text-gray-400 text-center mt-1.5">
              Press Enter to send · Shift+Enter for new line
            </p>
          </div>
        </>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Floating Button + Widget — the main export
// ─────────────────────────────────────────────────────────────────────────────
export default function AIChatWidget() {
  const [isOpen, setIsOpen] = useState(false)
  const [hasOpened, setHasOpened] = useState(false)
  const [pulse, setPulse] = useState(true)

  // Stop pulse after first open
  const handleOpen = () => {
    setIsOpen(true)
    setHasOpened(true)
    setPulse(false)
  }

  return (
    <>
      {/* ── Chat Window ───────────────────────────────────────────────────── */}
      {/* Mobile: slides up from above the bottom nav bar (bottom-16 = 64px nav height)
          Desktop md+: fixed 380×600 popup panel bottom-right               */}
      <div
        className={cn(
          "fixed z-50 transition-all duration-300 ease-in-out",
          // Mobile: start above the bottom nav (h-16), leave room for safe area
          "bottom-16 left-0 right-0 rounded-t-3xl overflow-hidden shadow-2xl",
          // Height: fill remaining screen above the nav
          "h-[calc(88dvh-4rem)]",
          // md+: floating panel (no bottom nav at xl, but keep consistent)
          "md:bottom-6 md:right-5 md:left-auto md:w-[380px] md:h-[600px] md:rounded-2xl",
          isOpen
            ? "translate-y-0 opacity-100 pointer-events-auto"
            : "translate-y-full opacity-0 pointer-events-none md:translate-y-4"
        )}
      >
        {hasOpened && (
          <ChatWindow onClose={() => setIsOpen(false)} />
        )}
      </div>

      {/* ── Backdrop (mobile only) — sits above page, below chat window ──── */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 md:hidden backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* ── Floating Button ───────────────────────────────────────────────── */}
      {/* On mobile: raise above the h-16 bottom nav + a little breathing room.
          Hide entirely while chat is open on mobile — header has the X button. */}
      <button
        onClick={isOpen ? () => setIsOpen(false) : handleOpen}
        aria-label="Open Warehouse AI"
        className={cn(
          "fixed z-50 right-4",
          // Mobile: sit above the bottom nav bar (64px) + 12px gap
          "bottom-[calc(4rem+12px)]",
          // md+: standard bottom-right position
          "md:bottom-6 md:right-5",
          "w-12 h-12 md:w-14 md:h-14 rounded-full",
          "bg-blue-600 text-white",
          "shadow-lg hover:shadow-xl hover:bg-blue-700",
          "flex items-center justify-center",
          "transition-all duration-300 active:scale-90",
          // Hide on mobile when chat is open — the header X closes it
          isOpen && "hidden md:flex"
        )}
      >
        {/* Pulse ring */}
        {pulse && !isOpen && (
          <span className="absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-60 animate-ping" />
        )}
        <Bot size={22} />
      </button>
    </>
  )
}

"use client"

/**
 * useAIChat — hook that manages conversation state and API calls
 * to the separate FastAPI AI backend.
 */

import { useState, useCallback, useRef } from "react"

export interface ChatMessage {
  id: string
  role: "user" | "assistant"
  content: string
  created_at: string
  sql_query?: string | null
  result_row_count?: number | null
  isError?: boolean
}

export interface Conversation {
  id: number
  title: string
  created_at: string
  updated_at: string
}

const API_BASE = process.env.NEXT_PUBLIC_AI_API_URL ?? "http://localhost:8000"

function getAuthToken(): string | null {
  if (typeof window === "undefined") return null
  const value = `; ${document.cookie}`
  const parts = value.split(`; auth-session=`)
  if (parts.length === 2) {
    try {
      const raw = parts.pop()?.split(";").shift()
      if (!raw) return null
      const session = JSON.parse(decodeURIComponent(raw))
      return session?.access_token ?? null
    } catch {
      return null
    }
  }
  return null
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken()
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Request failed" }))
    throw new Error(err.detail ?? `HTTP ${res.status}`)
  }
  return res.json() as Promise<T>
}

export function useAIChat() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // ── Fetch conversations list ────────────────────────────────────────────────
  const loadConversations = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await apiFetch<Conversation[]>("/api/v1/conversations")
      setConversations(data)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load conversations")
    } finally {
      setIsLoading(false)
    }
  }, [])

  // ── Open an existing conversation ───────────────────────────────────────────
  const openConversation = useCallback(async (id: number) => {
    setActiveConversationId(id)
    setIsLoading(true)
    setError(null)
    try {
      const data = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/v1/conversations/${id}`
      )
      setMessages(data.messages ?? [])
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load conversation")
    } finally {
      setIsLoading(false)
    }
  }, [])

  // ── Start a new conversation ────────────────────────────────────────────────
  const startNewConversation = useCallback(async (firstMessage: string) => {
    setError(null)
    try {
      const conv = await apiFetch<Conversation>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({ title: firstMessage.slice(0, 60) }),
      })
      setActiveConversationId(conv.id)
      setMessages([])
      setConversations((prev) => [conv, ...prev])
      return conv.id
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to create conversation")
      return null
    }
  }, [])

  // ── Send a message ──────────────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim() || isSending) return

      setError(null)

      // Optimistically add the user message
      const tempUserMsg: ChatMessage = {
        id: `temp-user-${Date.now()}`,
        role: "user",
        content,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, tempUserMsg])
      setIsSending(true)

      let convId = activeConversationId

      try {
        // Create conversation if none active
        if (!convId) {
          convId = await startNewConversation(content)
          if (!convId) throw new Error("Could not create conversation")
        }

        abortRef.current = new AbortController()
        const data = await apiFetch<{
          user_message: ChatMessage
          assistant_message: ChatMessage
          sql_query?: string | null
          result_row_count?: number | null
        }>(`/api/v1/conversations/${convId}/messages`, {
          method: "POST",
          body: JSON.stringify({ content }),
          signal: abortRef.current.signal,
        })

        // Replace temp user msg + add assistant msg
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempUserMsg.id),
          data.user_message,
          {
            ...data.assistant_message,
            sql_query: data.sql_query,
            result_row_count: data.result_row_count,
          },
        ])

        // Bump conversation to top
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? { ...c, updated_at: new Date().toISOString() }
              : c
          ).sort(
            (a, b) =>
              new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
          )
        )
      } catch (e: unknown) {
        if ((e as Error).name === "AbortError") return
        const msg = e instanceof Error ? e.message : "Something went wrong"
        setError(msg)
        // Replace temp message with an error bubble
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempUserMsg.id),
          tempUserMsg,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content: msg,
            created_at: new Date().toISOString(),
            isError: true,
          },
        ])
      } finally {
        setIsSending(false)
      }
    },
    [activeConversationId, isSending, startNewConversation]
  )

  // ── Delete a conversation ───────────────────────────────────────────────────
  const deleteConversation = useCallback(
    async (id: number) => {
      try {
        await apiFetch(`/api/v1/conversations/${id}`, { method: "DELETE" })
        setConversations((prev) => prev.filter((c) => c.id !== id))
        if (activeConversationId === id) {
          setActiveConversationId(null)
          setMessages([])
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to delete")
      }
    },
    [activeConversationId]
  )

  const resetToNew = useCallback(() => {
    setActiveConversationId(null)
    setMessages([])
    setError(null)
  }, [])

  return {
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
  }
}

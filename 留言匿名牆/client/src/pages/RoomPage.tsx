import { useState, useEffect, useRef } from 'react'
import { useParams, Link } from 'react-router-dom'
import type { Room, Message } from '../types'

export default function RoomPage() {
  const { id } = useParams<{ id: string }>()
  const [room, setRoom] = useState<Room | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [content, setContent] = useState('')
  const [adminToken, setAdminToken] = useState('')
  const [showAdmin, setShowAdmin] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!id) return
    fetch(`/api/rooms/${id}`)
      .then(res => res.json())
      .then(data => {
        if (data.error) { setError(data.error); return }
        setRoom(data)
        fetch(`/api/rooms/${id}/messages`)
          .then(res => res.json())
          .then(msgs => { setMessages(msgs); setLoading(false) })
      })
  }, [id])

  useEffect(() => {
    const interval = setInterval(async () => {
      if (!id) return
      const res = await fetch(`/api/rooms/${id}/messages`)
      if (res.ok) {
        const msgs = await res.json()
        setMessages(msgs)
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!content.trim() || !id) return
    const res = await fetch(`/api/rooms/${id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content })
    })
    if (res.ok) {
      setContent('')
      const msgs = await fetch(`/api/rooms/${id}/messages`).then(r => r.json())
      setMessages(msgs)
      inputRef.current?.focus()
    }
  }

  const handleDelete = async (messageId: string) => {
    if (!id || !adminToken.trim()) return
    const res = await fetch(`/api/rooms/${id}/messages/${messageId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminToken })
    })
    if (res.ok) {
      setMessages(prev => prev.filter(m => m.id !== messageId))
    }
  }

  const handleShare = async (msgId: string, text: string) => {
    const shareUrl = window.location.href
    const shareText = `「${text}」\n\n來自匿名牆：${shareUrl}`

    if (navigator.share) {
      try {
        await navigator.share({ text: shareText })
        return
      } catch {}
    }

    await navigator.clipboard.writeText(shareText)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-20">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
          <svg className="h-8 w-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
        </div>
        <p className="text-lg font-medium text-gray-700 dark:text-gray-300">{error}</p>
        <Link to="/" className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500">
          回首頁
        </Link>
      </div>
    )
  }

  if (loading || !room) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-indigo-500 dark:border-gray-700 dark:border-t-indigo-400" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <Link to="/" className="flex items-center gap-1 text-sm text-gray-400 transition-colors hover:text-gray-600 dark:hover:text-gray-300">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          返回
        </Link>
        <h1 className="truncate px-2 text-center font-bold">{room.name}</h1>
        <button
          onClick={() => setShowAdmin(!showAdmin)}
          className={`flex items-center gap-1 text-sm transition-colors cursor-pointer ${
            showAdmin ? 'text-red-500 hover:text-red-400' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
          }`}
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          {showAdmin ? '關閉' : '管理'}
        </button>
      </div>

      {showAdmin && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/20">
          <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
            <span>輸入管理員權杖以刪除留言</span>
          </div>
          <input
            type="password"
            placeholder="管理員權杖"
            value={adminToken}
            onChange={e => setAdminToken(e.target.value)}
            className="mt-2 w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-red-500 focus:ring-1 focus:ring-red-500 dark:border-red-800 dark:bg-gray-800"
          />
        </div>
      )}

      <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center justify-between text-xs text-gray-400">
          <span>{messages.length} 條留言</span>
          <span>每 5 秒自動更新</span>
        </div>
        <div className="max-h-[55vh] space-y-2 overflow-y-auto">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-400">
              <svg className="mb-2 h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              <p>還沒有留言</p>
              <p className="text-xs">寫下第一條吧</p>
            </div>
          ) : (
            messages.map(msg => (
              <div key={msg.id} className="group flex items-start gap-2">
                <div className="flex-1 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 transition-colors group-hover:border-gray-200 dark:border-gray-800 dark:bg-gray-800/50 dark:group-hover:border-gray-700">
                  <p className="break-words text-sm leading-relaxed">{msg.content}</p>
                  <p className="mt-1.5 text-xs text-gray-400">
                    {new Date(msg.createdAt).toLocaleString('zh-TW')}
                  </p>
                </div>
                <div className="mt-1 flex flex-col gap-1 opacity-0 transition-all group-hover:opacity-100">
                  <button
                    onClick={() => handleShare(msg.id, msg.content)}
                    className={`cursor-pointer rounded p-1 transition-all ${
                      copiedId === msg.id
                        ? 'text-pink-500'
                        : 'text-gray-400 hover:bg-pink-100 hover:text-pink-500 dark:hover:bg-pink-900/30 dark:hover:text-pink-400'
                    }`}
                    title="分享到 IG"
                  >
                    {copiedId === msg.id ? (
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
                      </svg>
                    )}
                  </button>
                  {showAdmin && adminToken.trim() && (
                    <button
                      onClick={() => handleDelete(msg.id)}
                      className="cursor-pointer rounded p-1 text-gray-300 hover:bg-red-100 hover:text-red-500 dark:text-gray-600 dark:hover:bg-red-900/30 dark:hover:text-red-400"
                      title="刪除留言"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          placeholder="匿名留言..."
          value={content}
          onChange={e => setContent(e.target.value)}
          maxLength={500}
          className="flex-1 rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800"
        />
        <button
          type="submit"
          disabled={!content.trim()}
          className="flex cursor-pointer items-center gap-1 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m0 0l-7 7m7-7l7 7" />
          </svg>
          送出
        </button>
      </form>
    </div>
  )
}

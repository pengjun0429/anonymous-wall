import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { CreateRoomResponse } from '../types'

export default function HomePage() {
  const [roomName, setRoomName] = useState('')
  const [roomId, setRoomId] = useState('')
  const [error, setError] = useState('')
  const [createdRoom, setCreatedRoom] = useState<CreateRoomResponse | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()

  useEffect(() => {
    if (searchParams.get('error') === 'auth_failed') {
      setError('Google 登入失敗，請重試')
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: roomName })
    })
    if (!res.ok) {
      const data = await res.json()
      setError(data.error)
      return
    }
    const data: CreateRoomResponse = await res.json()
    setCreatedRoom(data)
  }

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault()
    if (!roomId.trim()) return
    navigate(`/room/${roomId.trim()}`)
  }

  if (createdRoom) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center dark:border-emerald-900 dark:bg-emerald-950/30">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/50">
            <svg className="h-6 w-6 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-emerald-800 dark:text-emerald-300">房間已建立</h1>
        </div>
        <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-6 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-center justify-between border-b border-gray-200 pb-2 dark:border-gray-700">
            <span className="text-sm text-gray-500">房間名稱</span>
            <span className="font-semibold">{createdRoom.name}</span>
          </div>
          <div className="flex items-center justify-between border-b border-gray-200 pb-2 dark:border-gray-700">
            <span className="text-sm text-gray-500">房間 ID</span>
            <code className="rounded bg-gray-200 px-2 py-0.5 text-sm font-mono text-amber-700 dark:bg-gray-800 dark:text-amber-400">{createdRoom.id}</code>
          </div>
          <div>
            <span className="text-sm text-gray-500">管理員權杖</span>
            <p className="mt-1 text-xs text-red-500 dark:text-red-400">請務必保存，刪除留言用</p>
            <code className="mt-1 block break-all rounded bg-gray-200 px-3 py-2 font-mono text-sm text-amber-700 dark:bg-gray-800 dark:text-amber-400">{createdRoom.adminToken}</code>
          </div>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => navigate(`/room/${createdRoom.id}`)}
            className="flex-1 cursor-pointer rounded-lg bg-indigo-600 py-2.5 font-semibold text-white transition-colors hover:bg-indigo-500"
          >
            進入房間
          </button>
          <button
            onClick={() => { setCreatedRoom(null); setRoomName('') }}
            className="flex-1 cursor-pointer rounded-lg border border-gray-300 bg-white py-2.5 font-semibold text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            再開一個
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h1 className="bg-gradient-to-r from-indigo-500 to-purple-500 bg-clip-text text-3xl font-bold text-transparent">留言匿名牆</h1>
        <p className="mt-2 text-gray-500 dark:text-gray-400">建立或加入房間，匿名留下你想說的話</p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h2 className="mb-4 text-lg font-semibold">建立新房間</h2>
        <form onSubmit={handleCreate} className="space-y-3">
          <input
            type="text"
            placeholder="房間名稱"
            value={roomName}
            onChange={e => setRoomName(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-gray-50 px-4 py-2.5 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800"
          />
          <button
            type="submit"
            className="w-full cursor-pointer rounded-lg bg-indigo-600 py-2.5 font-semibold text-white transition-colors hover:bg-indigo-500"
          >
            建立房間
          </button>
        </form>
      </div>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-gray-200 dark:border-gray-700" />
        </div>
        <div className="relative flex justify-center text-sm">
          <span className="bg-white px-3 text-gray-400 dark:bg-gray-950">或</span>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h2 className="mb-4 text-lg font-semibold">加入現有房間</h2>
        <form onSubmit={handleJoin} className="space-y-3">
          <input
            type="text"
            placeholder="輸入房間 ID"
            value={roomId}
            onChange={e => setRoomId(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-gray-50 px-4 py-2.5 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800"
          />
          <button
            type="submit"
            className="w-full cursor-pointer rounded-lg border border-gray-300 bg-white py-2.5 font-semibold text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            加入房間
          </button>
        </form>
      </div>
    </div>
  )
}

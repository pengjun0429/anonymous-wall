export type Room = {
  id: string
  name: string
  messageCount: number
  createdAt: string
}

export type Message = {
  id: string
  content: string
  createdAt: string
}

export type CreateRoomResponse = {
  id: string
  name: string
  adminToken: string
  createdAt: string
}

import { io, Socket } from 'socket.io-client';
import type { ClientToServer, ServerToClient } from '../../../shared/types';

export type AppSocket = Socket<ServerToClient, ClientToServer>;
let socket: AppSocket | null = null;

export function getSocket(): AppSocket {
  if (!socket) socket = io() as AppSocket;
  return socket;
}
export function useSocket(): AppSocket {
  return getSocket();
}

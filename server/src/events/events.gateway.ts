import { ConnectedSocket, MessageBody, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { Ack, EventState } from '../../../shared/types';
import { EventsService, roomName } from './events.service';

@WebSocketGateway({ cors: { origin: true } })
export class EventsGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer() server: Server;

  constructor(private readonly events: EventsService) {}

  afterInit(server: Server) {
    this.events.setEmitter({
      emitRoom: (room, event, payload, except) => {
        let op = server.to(room);
        if (except && except.length) op = op.except(except);
        op.emit(event, payload);
      },
      emitSocket: (id, event, payload) => {
        server.to(id).emit(event, payload);
      },
    });
  }

  handleDisconnect(client: Socket) {
    this.events.disconnect(client.id);
  }

  private joinRoom(client: Socket, res: Ack<EventState>) {
    if (res.ok) client.join(roomName(res.data.code));
    return res;
  }

  @SubscribeMessage('event:create')
  create(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.joinRoom(c, this.events.create(c.id, p));
  }

  @SubscribeMessage('event:join')
  join(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.joinRoom(c, this.events.join(c.id, p));
  }

  @SubscribeMessage('event:leave')
  leave(@ConnectedSocket() c: Socket) {
    const code = this.events.leave(c.id);
    if (code) c.leave(roomName(code));
  }

  @SubscribeMessage('host:start')
  start(@ConnectedSocket() c: Socket) {
    return this.events.start(c.id);
  }

  @SubscribeMessage('host:next')
  next(@ConnectedSocket() c: Socket) {
    return this.events.next(c.id);
  }

  @SubscribeMessage('host:pause')
  pause(@ConnectedSocket() c: Socket) {
    return this.events.pause(c.id);
  }

  @SubscribeMessage('host:resume')
  resume(@ConnectedSocket() c: Socket) {
    return this.events.resume(c.id);
  }

  @SubscribeMessage('me:update')
  meUpdate(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.events.updateMe(c.id, p);
  }

  @SubscribeMessage('me:star')
  meStar(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.events.star(c.id, p);
  }

  @SubscribeMessage('call:status')
  callStatus(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    this.events.callStatus(c.id, p);
  }

  @SubscribeMessage('host:extend')
  extend(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.events.extend(c.id, p);
  }

  @SubscribeMessage('host:setConfig')
  setConfig(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.events.setConfig(c.id, p);
  }

  @SubscribeMessage('host:broadcast')
  broadcastNotice(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.events.broadcastNotice(c.id, p);
  }

  @SubscribeMessage('host:kick')
  kick(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    return this.events.kick(c.id, p);
  }

  @SubscribeMessage('rtc:signal')
  signal(@ConnectedSocket() c: Socket, @MessageBody() p: any) {
    const r = this.events.signal(c.id, p);
    if (r) this.server.to(r.socketId).emit('rtc:signal', r.payload);
  }
}

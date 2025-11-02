import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Socket } from 'socket.io';

interface User {
  userId: string;
  roomId: string;
}

type MessageType = 'join' | 'leave';

interface MessageData {
  type: MessageType;
  data: User;
}

@WebSocketGateway()
export class WebsocketGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  rooms = new Map<string, Map<string, any>>();

  // 客户端连接成功
  handleConnection(client: Socket): any {
    const userId = client.handshake.query.userId as string;
    const roomId = client.handshake.query.roomId as string;

    console.log('客户端连接成功: ', userId, roomId);
  }

  // 客户端断开连接
  handleDisconnect(client: Socket): any {
    const userId = client.handshake.query.userId as string;
    const roomId = client.handshake.query.roomId as string;
    console.log('客户端断开连接: ', userId, roomId);
    const user = {
      userId,
      roomId,
    };
    this.handleLeaveRoom(user, client);
  }

  // 客户端消息接收
  @SubscribeMessage('message')
  handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: MessageData,
  ) {
    console.log('handleMessage', data);
    const type = data.type;
    const user = {
      userId: data.data.userId,
      roomId: data.data.roomId,
    };
    switch (type) {
      case 'leave':
        this.handleLeaveRoom(user, client);
        break;
      case 'join':
        this.handleJoinRoom(user, client);
        break;
    }
  }

  removeRoomUsers(user: User) {
    const { userId, roomId } = user;

    let room = this.rooms.get(roomId);

    // 不存在则返回
    if (!room) {
      return;
    }

    // 删除用户
    room.delete(userId);

    // 如果房间内没有用户，则删除房间
    if (room.size === 0) {
      this.rooms.delete(roomId);
    }
  }

  updateRoomUsers(user: User) {
    const { userId, roomId } = user;

    let room = this.rooms.get(roomId);

    // 不存在则创建房间，并将用户添加到房间中
    if (!room) {
      room = new Map();
      room.set(userId, user);
      this.rooms.set(roomId, room);
    }

    // 存在则更新用户信息
    room.set(userId, user);

    console.log('房间列表: ', this.rooms);
  }

  // 加入房间
  handleJoinRoom(user: User, client: Socket) {
    const { userId, roomId } = user;
    console.log('加入房间');

    // 加入 socket.io 的房间
    client.join(roomId);
    console.log('加入房间', roomId);

    // 维护房间用户
    this.updateRoomUsers(user);

    // 向房间内所有用户发送加入房间的通知
    client.to(roomId).emit('message', {
      type: 'join',
      data: user,
    });

    // 向自己发送加入房间的通知
    client.emit('message', {
      type: 'join_self',
      data: user,
    });

    // 通知房间用户列表变化
    client.emit('message', {
      type: 'room_users',
      data: this.getRoomUsers(roomId),
    });
  }

  // 离开房间
  handleLeaveRoom(user: User, client: Socket) {
    const { userId, roomId } = user;
    console.log('离开房间', userId);

    // 离开 socket.io 的房间
    client.leave(roomId);

    // 删除房间用户
    this.removeRoomUsers(user);
    console.log('房间列表: ', this.rooms);

    // 向房间内所有用户发送离开房间的通知（因为自己已经离开，所以这里不包含自己）
    client.to(roomId).emit('message', {
      type: 'leave',
      data: user,
    });

    // 通知自己已离开
    client.emit('message', {
      type: 'leave_self',
      data: user,
    });

    // 通知房间用户列表变化
    client.emit('message', {
      type: 'room_users',
      data: this.getRoomUsers(roomId),
    });
  }

  // 获取房间用户列表
  getRoomUsers(roomId: string) {
    console.log('获取房间用户列表', roomId);
    const room = this.rooms.get(roomId);
    if (!room) {
      return [];
    }
    return Array.from(room.values());
  }
}

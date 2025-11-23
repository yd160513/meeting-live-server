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
  socketId: string;
}

type MessageData = {
  targetId?: string;
  sdpObj?: Record<string, any>;
  candidateObj?: string;
  roomId: string;
  socketId: string;
  userId: string;
};

type callInfo = {
  socketId: string;
};

type MessageType = 'join' | 'leave' | 'call' | 'hangup' | 'candidate' | 'offer' | 'answer';

interface Message {
  type: MessageType;
  data: MessageData;
}

@WebSocketGateway()
export class WebsocketGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  rooms = new Map<string, Map<string, User>>();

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
    this.handleLeaveRoom(userId, roomId, client);
  }

  // 客户端消息接收
  @SubscribeMessage('message')
  handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() message: Message,
  ) {
    console.log('handleMessage=======', message);
    const type = message.type;
    const { userId, roomId } = message.data;

    switch (type) {
      case 'leave':
        this.handleLeaveRoom(userId, roomId, client);
        break;
      case 'join':
        this.handleJoinRoom(userId, roomId, client);
        break;
      case 'call':
        this.handleCall(message.data, client);
        break;
      case 'hangup':
        this.handleHangUp(message.data, client);
        break;
      case 'candidate':
        this.handleCandidate(message.data, client);
        break;
      case 'offer':
        this.handleOffer(message.data, client);
        break;
      case 'answer':
        this.handleAnswer(message.data, client);
        break;
    }
  }

  // 挂断
  handleHangUp(data: MessageData, client: Socket) {
    const { userId, roomId, targetId } = data;
    const room = this.rooms.get(roomId);
    if (!room) {
      return client.emit('message', {
        type: 'hangup_response',
        data,
        message: '房间不存在',
      });
    }

    if (!targetId) {
      return client.emit('message', {
        type: 'answer_response',
        data,
        message: '请传入目标用户ID',
      });
    }

    const targetUser = room.get(targetId);
    console.log('targetUser: ', targetUser);
    if (!targetUser) {
      return client.emit('message', {
        type: 'hangup_response',
        data,
        message: '该房间内不存在该用户',
      });
    }
    client.to(targetUser.socketId).emit('message', {
      type: 'hangup',
      data,
    });
    client.emit('message', {
      type: 'hangup_response',
      data,
      message: '挂断成功',
    });
  }

  // 协商Answer
  handleAnswer(data: MessageData, client: Socket) {
    const { userId, roomId, targetId, sdpObj } = data;
    const room = this.rooms.get(roomId);
    if (!room) {
      return client.emit('message', {
        type: 'answer_response',
        data,
        message: '房间不存在',
      });
    }
    if (!targetId) {
      return client.emit('message', {
        type: 'answer_response',
        data,
        message: '请传入目标用户ID',
      });
    }
    const targetUser = room.get(targetId);
    console.log('targetUser: ', targetUser);
    if (!targetUser) {
      return client.emit('message', {
        type: 'answer_response',
        data,
        message: '该房间内不存在该用户',
      });
    }
    client.to(targetUser.socketId).emit('message', {
      type: 'answer',
      data,
    });
  }

  // 协商Offer
  handleOffer(data: MessageData, client: Socket) {
    // 向对方发送协商Offer
    const { userId, roomId, targetId, sdpObj } = data;
    const room = this.rooms.get(roomId);
    if (!room) {
      return client.emit('message', {
        type: 'offer_response',
        data,
        message: '房间不存在',
      });
    }

    if (!targetId) {
      return client.emit('message', {
        type: 'offer_response',
        data,
        message: '请传入目标用户ID',
      });
    }

    const targetUser = room.get(targetId);
    if (!targetUser) {
      return client.emit('message', {
        type: 'offer_response',
        data,
        message: '该房间内不存在该用户',
      });
    }

    client.to(targetUser.socketId).emit('message', {
      type: 'offer',
      data,
    });
  }

  // 协商候选者
  handleCandidate(data: MessageData, client: Socket) {
    // 向对方发送协商候选者
    const { userId, roomId, targetId, candidateObj } = data;
    console.log('handleCandidate: ', data);
    const room = this.rooms.get(roomId);
    if (!room) {
      return client.emit('message', {
        type: 'candidate_response',
        data,
        message: '房间不存在',
      });
    }

    if (!targetId) {
      return client.emit('message', {
        type: 'candidate_response',
        data,
        message: '请传入目标用户ID',
      });
    }

    const targetUser = room.get(targetId);
    if (!targetUser) {
      return client.emit('message', {
        type: 'candidate_response',
        data,
        message: '该房间内不存在该用户',
      });
    }

    client.to(targetUser.socketId).emit('message', {
      type: 'candidate',
      data,
    });
  }

  // 呼叫
  handleCall(data: MessageData, client: Socket) {
    const { targetId, roomId, userId } = data;
    const room = this.rooms.get(roomId);
    if (!room) {
      return client.emit('message', {
        type: 'call_response',
        data,
        message: '房间不存在',
      });
    }

    if (!targetId) {
      return client.emit('message', {
        type: 'call_response',
        data,
        message: '请传入目标用户ID',
      });
    }

    // 查找房间内是否有这个人，然后呼叫这个人
    const targetUser = room.get(targetId);
    if (!targetUser) {
      return client.emit('message', {
        type: 'call_response',
        data,
        message: '该房间内不存在该用户',
      });
    }
    console.log('呼叫对象: ', targetUser);
    client.to(targetUser.socketId).emit('message', {
      type: 'call',
      data,
    });

    // 通知自己，呼叫成功
    client.emit('message', {
      type: 'call_response',
      data,
      message: '呼叫成功',
    });
  }

  // 查询某个用户是否在房间内
  isExistUser(roomId: string, userId: string) {
    const room = this.rooms.get(roomId);
    // 房间是否存在
    if (!room) {
      return false;
    }

    return !!room.get(userId);
  }

  removeRoomUsers(userId: string, roomId: string) {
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
  handleJoinRoom(userId: string, roomId: string, client: Socket) {
    console.log('加入房间');
    const user = {
      userId,
      roomId,
      socketId: client.id,
    };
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

    // 通知房间所有人用户列表变化
    client.to(roomId).emit('message', {
      type: 'room_users',
      data: this.getRoomUsers(roomId),
    });
    // 通知自己该房间用户列表变化
    client.emit('message', {
      type: 'room_users',
      data: this.getRoomUsers(roomId),
    });
  }

  // 离开房间
  handleLeaveRoom(userId: string, roomId: string, client: Socket) {
    console.log('离开房间=====', userId);

    // 离开 socket.io 的房间
    client.leave(roomId);

    // 删除房间用户
    this.removeRoomUsers(userId, roomId);
    console.log('房间列表: ', this.rooms);

    const user = {
      userId,
      roomId,
      socketId: client.id,
    };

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

    // 通知自己房间用户列表变化
    client.emit('message', {
      type: 'room_users',
      data: this.getRoomUsers(roomId),
    });
    // 通知房间内所有人房间用户列表变化
    client.to(roomId).emit('message', {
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
    const users = Array.from(room.values());
    console.log(`房间${roomId} 用户列表: `, users);
    return users;
  }
}

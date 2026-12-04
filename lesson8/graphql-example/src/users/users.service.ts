import { Injectable } from '@nestjs/common';
import { User, Role } from './dto/user.type';

@Injectable()
export class UsersService {
  private users: User[] = [
    { id: 'u1', name: 'Alice', bio: 'Hello', role: Role.USER, createdAt: new Date() },
    { id: 'u2', name: 'Bob', bio: 'I like GraphQL', role: Role.ADMIN, createdAt: new Date() },
  ];

  findById(id: string): User | undefined {
    return this.users.find(u => u.id === id);
  }
 
  findAll(): User[] {
    return this.users;
  }
}

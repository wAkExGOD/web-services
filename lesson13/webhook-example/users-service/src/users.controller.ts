import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { UsersService } from './users.service';

@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @GrpcMethod('UsersService', 'GetUserById')
  async getUserById(data: { id: string }) {
    const user = await this.usersService.findById(data.id);
    if (!user) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      status: user.status,
    };
  } 
}

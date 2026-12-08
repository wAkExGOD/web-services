import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import ormconfig from './config/ormconfig';
import { Enrollment } from './enrollment.entity';
import { EnrollmentController } from './enrollment.controller';
import { EnrollmentService } from './enrollment.service';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'path';

@Module({ 
  imports: [
    TypeOrmModule.forRoot(ormconfig),
    TypeOrmModule.forFeature([Enrollment]),
    ClientsModule.register([
      {
        name: 'USERS_CLIENT',
        transport: Transport.GRPC,
        options: {
          package: 'users',
          protoPath: join(__dirname, '../proto/users.proto'),
          url: process.env.USERS_GRPC_URL || 'users-service:50051',
        },
      },
      {
        name: 'COURSES_CLIENT',
        transport: Transport.GRPC,
        options: {
          package: 'courses',
          protoPath: join(__dirname, '../proto/courses.proto'),
          url: process.env.COURSES_GRPC_URL || 'courses-service:50052',
        },
      },
      {
        name: 'RMQ_CLIENT',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RMQ_URL || 'amqp://rabbitmq:5672'],
          queue: process.env.RMQ_QUEUE || 'enrollment.events',
          queueOptions: { durable: true },
        },
      },
    ]),
  ],
  controllers: [EnrollmentController],
  providers: [EnrollmentService],
})
export class AppModule {}

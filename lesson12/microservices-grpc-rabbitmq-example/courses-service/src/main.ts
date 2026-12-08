import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Transport, MicroserviceOptions } from '@nestjs/microservices';
import { join } from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
 
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: 'courses',
      protoPath: join(__dirname, '../proto/courses.proto'),
      url: process.env.GRPC_URL || '0.0.0.0:50052'
    }
  });

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RMQ_URL || 'amqp://rabbitmq:5672'],
      queue: process.env.RMQ_QUEUE || 'courses.events',
      queueOptions: { durable: true }
    }
  });

  await app.startAllMicroservices();
  await app.listen(3001);
}
bootstrap();

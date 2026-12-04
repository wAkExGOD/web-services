import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { json } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(json());
  await app.listen(4000);
  console.log('Server running at http://localhost:4000/graphql');
}
bootstrap();  

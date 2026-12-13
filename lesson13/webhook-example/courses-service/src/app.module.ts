import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import ormconfig from './config/ormconfig';
import { Course } from './course.entity';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';
import { WebhookService } from './webhook.service';
import { WebhookController } from './webhook.controller';

@Module({
  imports: [ 
    TypeOrmModule.forRoot(ormconfig),
    TypeOrmModule.forFeature([Course]),
  ],
  controllers: [CoursesController, WebhookController],
  providers: [CoursesService, WebhookService],
})
export class AppModule {}

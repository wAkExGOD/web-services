import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import ormconfig from './config/ormconfig';
import { Course } from './course.entity';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

@Module({
  imports: [ 
    TypeOrmModule.forRoot(ormconfig),
    TypeOrmModule.forFeature([Course]),
  ],
  controllers: [CoursesController],
  providers: [CoursesService],
})
export class AppModule {}

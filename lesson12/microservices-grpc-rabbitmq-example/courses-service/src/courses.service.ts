import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Course } from './course.entity';

@Injectable()
export class CoursesService {
  private readonly logger = new Logger(CoursesService.name);
 
  constructor(@InjectRepository(Course) private repo: Repository<Course>) {}

  findById(id: string) {
    return this.repo.findOne({ where: { id } });
  }

  async reserveSeat(courseId: string): Promise<boolean> {
    const course = await this.repo.findOne({ where: { id: courseId } });
    if (!course || !course.isActive) return false;
    if (course.enrolledCount >= course.capacity) return false;

    course.enrolledCount += 1;
    await this.repo.save(course);
    return true;
  }

  async handleEnrollmentEvent(payload: { userId: string; courseId: string; enrollmentId: string }) {
    this.logger.log(`Enrollment created: ${JSON.stringify(payload)}`);
    // сюда можно добавить аналитику/нотификации
  }
}

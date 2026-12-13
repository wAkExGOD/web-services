import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Course } from './course.entity';
import { WebhookService } from './webhook.service';

@Injectable()
export class CoursesService {
  private readonly logger = new Logger(CoursesService.name);
 
  constructor(
    @InjectRepository(Course) private repo: Repository<Course>,
    private readonly webhook: WebhookService,
  ) {}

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

    await this.webhook.send(
      process.env.WEBHOOK_COURSE_ENROLLMENT_URL || 'http://localhost:3001/webhooks/course',
      {
        event: 'enrollment.created',
        courseId: payload.courseId,
        userId: payload.userId,
        enrollmentId: payload.enrollmentId,
        occurredAt: new Date().toISOString(),
      },
    );
  }
}

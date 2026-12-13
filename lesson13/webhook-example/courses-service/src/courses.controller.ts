import { Controller } from '@nestjs/common';
import { GrpcMethod, MessagePattern } from '@nestjs/microservices';
import { CoursesService } from './courses.service';

@Controller()
export class CoursesController {
  constructor(private readonly service: CoursesService) {}

  @GrpcMethod('CoursesService', 'GetCourseById')
  async getCourseById({ id }: { id: string }) {
    const c = await this.service.findById(id);
    if (!c) return {};
    return { 
      id: c.id,
      title: c.title,
      capacity: c.capacity,
      enrolledCount: c.enrolledCount,
      isActive: c.isActive
    };
  }

  @GrpcMethod('CoursesService', 'ReserveSeat')
  async reserveSeat({ courseId }: { courseId: string }) {
    const ok = await this.service.reserveSeat(courseId);
    return ok
      ? { success: true, message: 'Reserved' }
      : { success: false, message: 'No seats or inactive' };
  }

  @MessagePattern('enrollment.created')
  async onEnrollmentCreated(payload: { userId: string; courseId: string; enrollmentId: string }) {
    await this.service.handleEnrollmentEvent(payload);
    return true;
  }
}

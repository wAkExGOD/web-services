import { Body, Controller, Post } from '@nestjs/common';
import { EnrollmentService } from './enrollment.service';

@Controller('enrollments')
export class EnrollmentController {
  constructor(private readonly service: EnrollmentService) {}

  @Post()
  async enroll(@Body() dto: { userId: string; courseId: string }) {
    return this.service.enroll(dto.userId, dto.courseId);
  } 
}

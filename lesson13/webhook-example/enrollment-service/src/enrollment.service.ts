import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ClientGrpc, ClientProxy } from '@nestjs/microservices';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Enrollment } from './enrollment.entity';
import { Observable, firstValueFrom } from 'rxjs';

interface UsersGrpc {
  GetUserById(data: { id: string }): Observable<{ id?: string; email?: string; name?: string; status?: string }>;
}

interface CoursesGrpc {
  GetCourseById(data: { id: string }): Observable<{ id?: string; title?: string; isActive?: boolean; capacity?: number; enrolledCount?: number }>;
}

@Injectable() 
export class EnrollmentService implements OnModuleInit {
  private usersGrpc!: UsersGrpc;
  private coursesGrpc!: CoursesGrpc;

  constructor(
    @InjectRepository(Enrollment) private readonly repo: Repository<Enrollment>,
    @Inject('USERS_CLIENT') private readonly usersClient: ClientGrpc,
    @Inject('COURSES_CLIENT') private readonly coursesClient: ClientGrpc,
    @Inject('RMQ_CLIENT') private readonly rmq: ClientProxy,
  ) {}

  onModuleInit() {
    this.usersGrpc = this.usersClient.getService<UsersGrpc>('UsersService');
    this.coursesGrpc = this.coursesClient.getService<CoursesGrpc>('CoursesService');
  }

  async enroll(userId: string, courseId: string) {
    const user = await firstValueFrom(this.usersGrpc.GetUserById({ id: userId }));
    if (!user || user.status !== 'ACTIVE') {
      return { success: false, message: 'User not found or inactive' };
    }

    const course = await firstValueFrom(this.coursesGrpc.GetCourseById({ id: courseId }));
    if (!course?.id || !course.isActive) {
      return { success: false, message: 'Course not found or inactive' };
    }

    const available = (course.capacity ?? 0) > (course.enrolledCount ?? 0);
    if (!available) {
      return { success: false, message: 'No seats available' };
    }

    const entity = this.repo.create({ userId, courseId, status: 'created' });
    const saved = await this.repo.save(entity);

    this.rmq.emit('enrollment.created', { userId, courseId, enrollmentId: saved.id });

    return { success: true, enrollmentId: saved.id };
  }
}

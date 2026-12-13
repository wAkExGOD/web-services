import { Entity, PrimaryColumn, Column } from 'typeorm';

@Entity('courses')
export class Course {
  @PrimaryColumn()
  id: string;

  @Column()
  title: string; 

  @Column()
  capacity: number;

  @Column({ name: 'enrolled_count', default: 0 })
  enrolledCount: number;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;
}

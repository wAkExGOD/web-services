import { ObjectType, Field, ID } from '@nestjs/graphql';
import { DateTimeScalar } from '../../common/scalars/date-time.scalar';
import { User } from '../../users/dto/user.type';

@ObjectType()
export class Comment {
  @Field(() => ID) id: string;
  @Field() text: string;
  @Field(() => User) author: User;
  @Field(() => DateTimeScalar) createdAt: Date;
} 

import { ObjectType, Field, ID, InterfaceType, Int } from '@nestjs/graphql';
import { DateTimeScalar } from '../../common/scalars/date-time.scalar';
import { User } from '../../users/dto/user.type';
import { Comment } from './comment.type';

@InterfaceType()
export abstract class ContentItem {
  @Field(() => ID) id: string;
  @Field() text: string;
  @Field(() => DateTimeScalar) createdAt: Date;
}
 
@ObjectType({ implements: ContentItem })
export class Post implements ContentItem {
  id: string;
  text: string;
  createdAt: Date;

  @Field(() => User) author: User;
  @Field(() => Int) likesCount: number;
  @Field(() => [Comment], { nullable: 'itemsAndList' }) comments?: Comment[];
}

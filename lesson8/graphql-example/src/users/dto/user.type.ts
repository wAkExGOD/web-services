import { ObjectType, Field, ID, registerEnumType } from '@nestjs/graphql';
import { Post } from '../../posts/dto/post.type';
import { DateTimeScalar } from '../../common/scalars/date-time.scalar';

export enum Role {
  USER = 'USER',
  ADMIN = 'ADMIN',
}
registerEnumType(Role, { name: 'Role' });

@ObjectType() 
export class User {
  @Field(() => ID) id: string;
  @Field() name: string;
  @Field(() => String, { nullable: true }) bio?: string;
  @Field(() => Role) role: Role;
  @Field(() => DateTimeScalar) createdAt: Date;

  @Field(() => [Post], { nullable: 'itemsAndList' })
  posts?: Post[];
}

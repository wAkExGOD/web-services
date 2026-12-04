import { ObjectType, Field, Int } from '@nestjs/graphql';
import { Post } from './post.type';

@ObjectType()
export class PageInfo {
  @Field() hasNextPage: boolean;
  @Field() hasPreviousPage: boolean;
  @Field(() => String, { nullable: true }) startCursor?: string;
  @Field(() => String, { nullable: true }) endCursor?: string;
}
 
@ObjectType()
export class PostEdge {
  @Field() cursor: string;
  @Field(() => Post) node: Post;
}

@ObjectType()
export class PostConnection {
  @Field(() => [PostEdge]) edges: PostEdge[];
  @Field(() => PageInfo) pageInfo: PageInfo;
  @Field(() => Int) totalCount: number;
}

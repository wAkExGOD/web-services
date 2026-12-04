import { Resolver, Query, Args, ResolveField, Parent, Int } from '@nestjs/graphql';
import { UsersService } from './users.service';
import { User } from './dto/user.type';
import { PostsService } from '../posts/posts.service';
import { Post } from '../posts/dto/post.type';

@Resolver(() => User)
export class UsersResolver {
  constructor(private usersService: UsersService, private postsService: PostsService) {}

  @Query(() => User, { name: 'user' })
  getUser(@Args('id') id: string) {
    return this.usersService.findById(id);
  }
 
  @Query(() => [User], { name: 'users' })
  allUsers() {
    return this.usersService.findAll();
  }

  @ResolveField(() => [Post], { nullable: 'itemsAndList' })
  async posts(@Parent() user: User, @Args('limit', { type: () => Int, nullable: true }) limit = 5) {
    return this.postsService.findByUser(user.id, { limit });
  }
}

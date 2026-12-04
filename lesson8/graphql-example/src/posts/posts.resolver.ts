import { Resolver, Query, Args, Mutation, Subscription, ResolveField, Parent, Int } from '@nestjs/graphql';
import { PostsService } from './posts.service';
import { Post } from './dto/post.type';
import { PostConnection } from './dto/pagination.type';
import { CreatePostInput } from './dto/inputs';
import { Inject } from '@nestjs/common';
import { Comment } from './dto/comment.type';
import { PubSub } from 'graphql-subscriptions';
import { PUB_SUB } from '../pubsub/pubsub.module';

@Resolver(() => Post)
export class PostsResolver {
  constructor(private postsService: PostsService, @Inject(PUB_SUB) private pubSub: PubSub) {}

  @Query(() => PostConnection, { name: 'postsConnection' })
  postsConnection(@Args('after', { nullable: true }) after?: string, @Args('first', { type: () => Int, nullable: true }) first = 10) {
    return this.postsService.findConnection({ after, first });
  }

  @Query(() => Post, { name: 'post' })
  post(@Args('id') id: string) {
    return this.postsService.findById(id);
  }

  @Mutation(() => Post)
  createPost(@Args('input') input: CreatePostInput, @Args('authorId') authorId: string) {
    const post = this.postsService.create(input, authorId);
    this.pubSub.publish('NEW_POST', { newPost: post });
    return post;
  }

  @Mutation(() => Post)
  likePost(@Args('id') id: string) {
    const p = this.postsService.likePost(id);
    this.pubSub.publish('POST_LIKED', { postLiked: p });
    return p;
  }

  @Mutation(() => Comment)
  addComment(@Args('postId') postId: string, @Args('authorId') authorId: string, @Args('text') text: string) {
    const c = this.postsService.addComment(postId, authorId, text);
    this.pubSub.publish('COMMENT_ADDED', { commentAdded: c, postId });
    return c;
  }

  @Subscription(() => Post, {
    resolve: value => value.newPost,
  })
  newPost() {
    return this.pubSub.asyncIterator('NEW_POST');
  }

  @Subscription(() => Post, {
    resolve: value => value.postLiked,
  })
  postLiked() {
    return this.pubSub.asyncIterator('POST_LIKED');
  }

  @ResolveField(() => Int)
  likesCount(@Parent() post: Post) {
    return post.likesCount || 0;
  }

  @ResolveField(() => [Comment], { nullable: 'itemsAndList' })
  comments(@Parent() post: Post) {
    return post.comments || [];
  }
}

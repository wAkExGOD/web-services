import { Injectable } from '@nestjs/common';
import { Post } from './dto/post.type';
import { Comment } from './dto/comment.type';
import { CreatePostInput } from './dto/inputs';

@Injectable()
export class PostsService {
  private posts: Post[] = [];
  private comments: Comment[] = [];
  private sequence = 1; 

  constructor() {
    this.create({ text: 'Welcome to GraphQL' }, 'u1');
    this.create({ text: 'Second post' }, 'u2');
    this.create({ text: 'Third post' }, 'u1');
  }

  create(input: CreatePostInput, authorId: string) {
    const id = `p${this.sequence++}`;
    const post: Post = {
      id,
      text: input.text,
      createdAt: new Date(),
      author: { id: authorId, name: `User ${authorId}`, role: undefined, createdAt: new Date() } as any,
      likesCount: 0,
      comments: [],
    };
    this.posts.unshift(post);
    return post;
  }

  findByUser(userId: string, opts: { limit?: number }) {
    return this.posts.filter(p => p.author.id === userId).slice(0, opts.limit || 5);
  }

  findConnection({ after, first = 10 }: { after?: string; first?: number }) {
    const startIndex = after ? this.posts.findIndex(p => p.id === after) + 1 : 0;
    const slice = this.posts.slice(startIndex, startIndex + first);
    const edges = slice.map(p => ({ cursor: p.id, node: p }));
    const endCursor = edges.length ? edges[edges.length - 1].cursor : null;
    return {
      edges,
      pageInfo: {
        hasNextPage: startIndex + first < this.posts.length,
        hasPreviousPage: startIndex > 0,
        startCursor: edges.length ? edges[0].cursor : null,
        endCursor,
      },
      totalCount: this.posts.length,
    };
  }

  findById(id: string) {
    return this.posts.find(p => p.id === id);
  }

  likePost(id: string) {
    const p = this.findById(id);
    if (!p) throw new Error('Post not found');
    p.likesCount += 1;
    return p;
  }

  addComment(postId: string, authorId: string, text: string) {
    const post = this.findById(postId);
    if (!post) throw new Error('Post not found');
    const comment: Comment = {
      id: `c${this.comments.length + 1}`,
      text,
      author: { id: authorId, name: `User ${authorId}`, role: undefined, createdAt: new Date() } as any,
      createdAt: new Date(),
    };
    post.comments = post.comments || [];
    post.comments.push(comment);
    this.comments.push(comment);
    return comment;
  }
}

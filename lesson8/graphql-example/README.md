npm install --legacy-peer-deps

npm run start:dev


Subscriptions:

subscription OnPostLiked {
  postLiked {
    id
    likesCount
  }
}

mutation Like {
  likePost(id: "p1") {
    id
    likesCount
  }
}

subscription OnNewPost {
  newPost {
    id
    text
    author { 
      id 
      name 
    }
    createdAt 
  } 
}

mutation CreatePost {
  createPost(input: { text: "New post from test" }, authorId: "u1") {
    id
    text
    createdAt
  }
}



1. Запрос клиента и ответ

query GetUser {
  user(id: "u1") {
    id
    name
    bio
    role
    createdAt
  }
}

2. Root resolver + вложенные ResolveField

A) С posts:

query UserWithPosts {
  user(id: "u1") {
    id
    name
    posts {
      id
      text
      likesCount
    }
  }
}

B) Без posts:

query UserWithoutPosts {
  user(id: "u1") {
    id
    name
  }
}

3. Типы GraphQL — скаляры, кастомные скаляры, enums, интерфейсы, union, input
A) Скалярные и кастомный DateTime — запрос поля createdAt

query PostCreatedAt {
  post(id: "p1") {
    id
    createdAt
  }
}

B) Enum Role 

query GetUser {
  user(id: "u1") {
    id
    name
    bio
    role
    createdAt
  }
}

C) Interface ContentItem

query NodeType {
  post(id: "p1") {
    id
    text
    __typename
  }
}

D) Union

query AttachmentExample {
  post(id: "p1") {
    id
    ... on Post {
      id
    }
  }
}

4. Списки и массивы

query AllUsers {
  users {
    id
    name
  }
}

query PostComments {
  post(id: "p1") {
    id
    comments {
      id
      text
    }
  }
}

5. Connection (Relay-style)

query FeedFirst3 {
  postsConnection(first: 3) {
    totalCount
    pageInfo {
      hasNextPage
      endCursor
    }
    edges {
      cursor
      node {
        id
        text
      }
    }
  }
}

query FeedNext($after: String) {
  postsConnection(first: 3, after: $after) {
    edges { cursor node { id } }
    pageInfo { hasNextPage endCursor }
  }
}

6. Query

query GetUser {
  user(id: "u1") {
    id
    name
    bio
    role
    createdAt
  }
}

query GetPost {
  post(id: "p1") {
    id
    text
    author { id name }
  }
}

7. Mutation

B) Create post

mutation CreatePost {
  createPost(input: { text: "New post from test" }, authorId: "u1") {
    id
    text
    createdAt
  }
}

B) Like post

mutation Like {
  likePost(id: "p1") {
    id
    likesCount
  }
}

C) Add comment

mutation AddComment {
  addComment(postId: "p1", authorId: "u2", text: "Nice!") {
    id
    text
    author { id name }
  }
}

8. Имена операций

query FeedQuery {
  postsConnection(first: 2) {
    edges { node { id text } }
  }
}

9. Алиасы

query Aliases {
  newest: postsConnection(first: 1) {
    edges { node { id text } }
  }
  secondPage: postsConnection(first: 1, after: "p1") {
    edges { node { id } }
  }
}

10. Фрагменты
Запрос с фрагментом:

query WithFragment {
  postsConnection(first: 1) {
    edges {
      node {
        ...PostSummary
      }
    }
  }
}

fragment PostSummary on Post {
  id
  text
  author { id name }
}


11. Директивы (@include / @skip)

query WithDirectives($withComments: Boolean!) {
  post(id: "p1") {
    id
    text
    comments @include(if: $withComments) {
      id
      text
    }
  }
}

Variable: 

{
  "withComments": false
}


12. Интроспекция схемы

query IntrospectionQ {
  __schema {
    queryType { name }
    mutationType { name }
    subscriptionType { name }
    types { name kind fields { name } }
  }
}

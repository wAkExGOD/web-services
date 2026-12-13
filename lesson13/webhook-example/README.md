docker-compose build
docker-compose up

RabbitMQ UI: http://localhost:15672 (guest/guest)

GRPC:

localhost:50051 users.proto GetUserById
{ "id": "u1" }

localhost:50052 courses.proto GetCourseById
{ "id": "c1" }

REST: 
(POST) http://localhost:3002/enrollments

{
  "userId": "u1",
  "courseId": "c1"
}
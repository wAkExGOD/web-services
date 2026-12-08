docker compose up --build -d
docker compose logs -f users-service courses-service enrollment-service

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

docker exec microservices-grpc-rabbitmq-example-enrollment-db-1 \
  psql -U postgres -d enrollment -c 'SELECT * FROM enrollments;'

RabbitMQ UI: http://localhost:15672 (guest/guest)

localhost:50052 courses.proto ReserveSeat
{"courseId":"c1"}
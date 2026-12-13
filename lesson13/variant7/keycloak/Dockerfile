FROM quay.io/keycloak/keycloak:26.4.7 AS keycloak
FROM eclipse-temurin:21-jdk AS compile
WORKDIR /build
COPY --from=keycloak /opt/keycloak/lib/lib/main /libs
COPY keycloak/LoginWebhook.java .
COPY keycloak/resources/ classes/
RUN javac -cp '/libs/*' -d classes LoginWebhook.java && jar cf login-webhook.jar -C classes .
FROM keycloak
COPY --from=compile /build/login-webhook.jar /opt/keycloak/providers/

package lab;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import java.util.logging.Level;
import java.util.logging.Logger;
import org.keycloak.Config;
import org.keycloak.events.Event;
import org.keycloak.events.EventType;
import org.keycloak.events.EventListenerProvider;
import org.keycloak.events.EventListenerProviderFactory;
import org.keycloak.events.EventListenerTransaction;
import org.keycloak.events.admin.AdminEvent;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.util.JsonSerialization;

public final class LoginWebhook implements EventListenerProviderFactory {
    private static final Logger LOG = Logger.getLogger(LoginWebhook.class.getName());
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private URI endpoint;
    private byte[] secret;

    @Override public String getId() { return "social-login-webhook"; }

    @Override public void init(Config.Scope config) {
        endpoint = URI.create(System.getenv("SSO_WEBHOOK_URL"));
        secret = System.getenv("WEBHOOK_SECRET").getBytes(StandardCharsets.UTF_8);
    }

    @Override public EventListenerProvider create(KeycloakSession session) {
        EventListenerTransaction transaction = new EventListenerTransaction((event, include) -> {}, this::sendLogin);
        session.getTransactionManager().enlistAfterCompletion(transaction);
        return new EventListenerProvider() {
            @Override public void onEvent(Event event) {
                if (event.getType() == EventType.LOGIN && "social-cli".equals(event.getClientId())
                    && event.getUserId() != null) {
                    transaction.addEvent(event);
                }
            }

            @Override public void onEvent(AdminEvent event, boolean include) {}
            @Override public void close() {}
        };
    }

    private void sendLogin(Event event) {
        try {
            byte[] body = JsonSerialization.writeValueAsBytes(Map.of(
                "id", event.getId() == null ? java.util.UUID.randomUUID().toString() : event.getId(),
                "type", "SSO_LOGIN",
                "userId", event.getUserId(),
                "createdAt", Instant.ofEpochMilli(event.getTime()).toString()
            ));
            deliver(body, 1);
        } catch (Exception error) {
            LOG.log(Level.WARNING, "Could not prepare login webhook", error);
        }
    }

    private void deliver(byte[] body, int attempt) {
        try {
            String time = Long.toString(Instant.now().getEpochSecond());
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            mac.update((time + ".").getBytes(StandardCharsets.UTF_8));
            var request = HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(3))
                .header("Content-Type", "application/json")
                .header("X-Webhook-Timestamp", time)
                .header("X-Webhook-Signature", HexFormat.of().formatHex(mac.doFinal(body)))
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
            http.sendAsync(request, HttpResponse.BodyHandlers.discarding()).whenComplete((response, error) -> {
                if (error == null && response.statusCode() / 100 == 2) return;
                if (attempt < 4) {
                    java.util.concurrent.CompletableFuture.delayedExecutor(attempt, TimeUnit.SECONDS)
                        .execute(() -> deliver(body, attempt + 1));
                } else {
                    LOG.warning("Login webhook delivery failed after " + attempt + " attempts ("
                        + (error == null ? response.statusCode() : error.getClass().getSimpleName()) + ")");
                }
            });
        } catch (Exception error) {
            LOG.log(Level.WARNING, "Could not send login webhook", error);
        }
    }

    @Override public void postInit(KeycloakSessionFactory factory) {}
    @Override public void close() {}
}

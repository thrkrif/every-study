package com.everystudy.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.support.WebSocketIntegrationTestSupport;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalManagementPort;
import org.springframework.boot.test.web.server.LocalServerPort;

/** 지표 노출 (PLAN T-121, ARCHITECTURE 9.1). 포트를 나눈 동작을 보려고 실제 포트를 연다. */
class MetricsEndpointIntegrationTest extends WebSocketIntegrationTestSupport {

    private final HttpClient http = HttpClient.newHttpClient();

    @LocalServerPort
    int apiPort;

    @LocalManagementPort
    int managementPort;

    @Test
    @DisplayName("관리 포트는 요청·DB 커넥션·JVM 지표를 로그인 없이 내준다")
    void exposesMetricsOnManagementPort() throws Exception {
        assertThat(get(apiPort, "/api/v1/meta/options").statusCode()).isEqualTo(200);

        HttpResponse<String> metrics = get(managementPort, "/actuator/prometheus");

        assertThat(metrics.statusCode()).isEqualTo(200);
        assertThat(metrics.body())
                .contains("http_server_requests_seconds_count")
                .contains("uri=\"/api/v1/meta/options\"")
                .contains("hikaricp_connections_active")
                .contains("hikaricp_connections_pending")
                .contains("jvm_memory_used_bytes");
    }

    @Test
    @DisplayName("업무 포트에서는 지표를 볼 수 없다")
    void hidesMetricsOnApiPort() throws Exception {
        assertThat(get(apiPort, "/actuator/prometheus").statusCode()).isEqualTo(401);
    }

    @Test
    @DisplayName("관리 포트라도 지표 말고 환경 변수 같은 다른 관리 기능은 열지 않는다")
    void exposesOnlyMetrics() throws Exception {
        assertThat(get(managementPort, "/actuator/env").statusCode()).isNotEqualTo(200);
        assertThat(get(managementPort, "/actuator/heapdump").statusCode()).isNotEqualTo(200);
    }

    private HttpResponse<String> get(int port, String path) throws IOException, InterruptedException {
        return http.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }
}

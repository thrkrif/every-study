package com.everystudy.common.metrics;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Tags;

/**
 * 주기적으로 DB 에서 센 값을 담아 두고 지표로 내보내는 칸 (ARCHITECTURE 9.1 "외부에는 집계한 숫자만"). 수집기가 읽을 때마다 DB 를
 * 부르지 않으려고 값을 미리 넣어 둔다. 아직 세지 않았거나 나눌 수 없으면 {@code NaN} 이라 Grafana 에 빈칸으로 보인다.
 */
public final class MetricValue {

    private volatile double value = Double.NaN;

    private MetricValue() {}

    /** 회원 ID 같은 개인 식별값을 태그에 넣지 않는다. 태그 값마다 시리즈가 하나씩 생긴다. */
    public static MetricValue register(MeterRegistry registry, String name, String description, Tags tags) {
        MetricValue holder = new MetricValue();
        Gauge.builder(name, holder, MetricValue::get)
                .description(description)
                .tags(tags)
                .strongReference(true)
                .register(registry);
        return holder;
    }

    public static MetricValue register(MeterRegistry registry, String name, String description) {
        return register(registry, name, description, Tags.empty());
    }

    /** @return 비율(0~1). 분모가 0이면 {@code NaN} */
    public static double ratio(double part, long whole) {
        return whole == 0 ? Double.NaN : part / whole;
    }

    public void set(double value) {
        this.value = value;
    }

    public double get() {
        return value;
    }
}

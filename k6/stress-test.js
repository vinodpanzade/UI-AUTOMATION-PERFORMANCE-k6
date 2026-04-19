import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('errors');
const apiResponseTime = new Trend('api_response_time');

// Stress test configuration - gradually increase load to find breaking point
export const options = {
    stages: [
        { duration: '1m', target: 20 },   // Ramp up to 20 users
        { duration: '2m', target: 50 },   // Ramp up to 50 users
        { duration: '2m', target: 100 },  // Ramp up to 100 users
        { duration: '2m', target: 150 },  // Ramp up to 150 users
        { duration: '2m', target: 200 },  // Ramp up to 200 users (stress point)
        { duration: '1m', target: 0 },    // Ramp down
    ],
    thresholds: {
        http_req_duration: ['p(95)<1000', 'p(99)<2000'], // More lenient for stress test
        http_req_failed: ['rate<0.2'],                    // Allow up to 20% errors under stress
        errors: ['rate<0.2'],
    },
};

const BASE_URL = 'http://localhost:3000';

function getSessionId() {
    return `stress_session_${__VU}_${__ITER}`;
}

export default function () {
    const sessionId = getSessionId();

    // Simplified journey for stress testing

    // 1. Health check
    let response = http.get(`${BASE_URL}/api/health`);
    check(response, {
        'health check passed': (r) => r.status === 200,
    }) || errorRate.add(1);

    // 2. Load products
    response = http.get(`${BASE_URL}/api/products`);
    const productsOk = check(response, {
        'products loaded under stress': (r) => r.status === 200,
        'products response time acceptable': (r) => r.timings.duration < 2000,
    });

    if (!productsOk) {
        errorRate.add(1);
        console.log(`⚠️  Products endpoint degraded at ${__VU} VUs - Response time: ${response.timings.duration}ms`);
    }

    apiResponseTime.add(response.timings.duration);

    if (response.status === 200) {
        const products = JSON.parse(response.body).data;

        // 3. Add to cart
        const randomProduct = products[Math.floor(Math.random() * products.length)];
        response = http.post(
            `${BASE_URL}/api/cart/${sessionId}`,
            JSON.stringify({
                productId: randomProduct.id,
                quantity: 1,
            }),
            { headers: { 'Content-Type': 'application/json' } }
        );

        const cartOk = check(response, {
            'cart operation successful under stress': (r) => r.status === 200,
        });

        if (!cartOk) {
            errorRate.add(1);
            console.log(`⚠️  Cart endpoint degraded at ${__VU} VUs`);
        }

        apiResponseTime.add(response.timings.duration);

        // 4. Attempt checkout (some users)
        if (Math.random() > 0.5) {
            response = http.post(
                `${BASE_URL}/api/checkout/${sessionId}`,
                JSON.stringify({
                    customerInfo: {
                        name: `Stress User ${__VU}`,
                        email: `stress${__VU}@example.com`,
                        phone: `999${__VU}`,
                        address: `Stress Test ${__VU}`,
                    },
                }),
                { headers: { 'Content-Type': 'application/json' } }
            );

            const checkoutOk = check(response, {
                'checkout works under stress': (r) => r.status === 200,
            });

            if (!checkoutOk) {
                errorRate.add(1);
                console.log(`⚠️  Checkout endpoint degraded at ${__VU} VUs`);
            }

            apiResponseTime.add(response.timings.duration);
        }
    }

    sleep(0.5); // Shorter think time for stress test
}

export function handleSummary(data) {

  const metrics = data.metrics;

  const result = {
    // Basic
    testDuration: data.state.testRunDurationMs,

    // Users
    peakVUs: metrics.vus_max.values.max,

    // Requests / Throughput
    maxThroughput: metrics.http_reqs.values.rate,

    // Response times
    avgResponse: metrics.http_req_duration.values.avg,
    P95: metrics.http_req_duration.values["P(95)"],
    maxResponse: metrics.http_req_duration.values.max,

    // Peak values
    avgPeak: metrics.http_req_duration.values.avg,
    p95Peak: metrics.http_req_duration.values["p(95)"],

    // Data
    totalRequests: metrics.http_reqs.values.count,

    // Iterations (used for breaking point approx)
    totalIterations: metrics.iterations.values.count,

    // Custom (approx logic)
    breakingPoint: metrics.http_req_failed.values.rate > 0.5 ? "Reached" : "Not Reached",

    degradationPoint: metrics.http_req_duration.values["p(95)"] > 500 ? "Yes" : "No",

    recoveryTime: "N/A", // needs stage-based test to calculate

    // Load levels (you must map from detailed JSON manually later)
    at50VUs: "Check detailed JSON",
    at100VUs: "Check detailed JSON",
    at200VUs: "Check detailed JSON"
  };

  return {
      // ✅ correct path like your cypress one
    "cypress/reports/K6-stress_summary.json": JSON.stringify(result, null, 2),

    // ✅ ALSO save detailed raw data
    "cypress/reports/K6-stress_detailed.json": JSON.stringify(data, null, 2)
   
  };
}

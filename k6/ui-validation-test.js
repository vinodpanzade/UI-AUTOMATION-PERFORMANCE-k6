import { browser } from "k6/browser";
import { check, sleep } from "k6";
import http from "k6/http";

export const options = {
  scenarios: {
    // HTTP load testing scenario
    api_load: {
      executor: "ramping-vus",
      exec: "apiLoad",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 10 },
        { duration: "1m", target: 10 },
        { duration: "30s", target: 0 },
      ],
    },
    // Browser UI validation scenario (runs in parallel)
    ui_validation: {
      executor: "constant-vus",
      exec: "uiValidation",
      vus: 1,
      duration: "2m",
      options: {
        browser: {
          type: "chromium",
        },
      },
    },
  },
  thresholds: {
    "http_req_duration{scenario:api_load}": ["p(95)<500"],
    "browser_web_vital_fcp{scenario:ui_validation}": ["p(95)<2000"], // First Contentful Paint
    "browser_web_vital_lcp{scenario:ui_validation}": ["p(95)<3000"], // Largest Contentful Paint
  },
};

const BASE_URL = "http://localhost:3000";

// API Load Testing Function
export function apiLoad() {
  const sessionId = `k6_session_${__VU}_${Date.now()}`;

  // Load products
  let response = http.get(`${BASE_URL}/api/products`);
  check(response, {
    "API: products loaded": (r) => r.status === 200,
  });

  if (response.status === 200) {
    const products = JSON.parse(response.body).data;
    const randomProduct = products[Math.floor(Math.random() * products.length)];

    // Add to cart
    response = http.post(
      `${BASE_URL}/api/cart/${sessionId}`,
      JSON.stringify({ productId: randomProduct.id, quantity: 1 }),
      { headers: { "Content-Type": "application/json" } },
    );

    check(response, {
      "API: cart updated": (r) => r.status === 200,
    });
  }

  sleep(1);
}

// UI Validation Function (runs in browser)
export async function uiValidation() {
  // const page = browser.newPage();
  const context = browser.newContext();
  const page = context.newPage();

  try {
    // Navigate to homepage
    await page.goto(BASE_URL, { waitUntil: "networkidle" });

    // Validate page loaded
    const title = await page.title();
    check(title, {
      "UI: page title correct": (t) => t.includes("TechVinod"),
    });

    // Wait for products to load
    await page.waitForSelector('[data-testid="products-grid"]', {
      timeout: 5000,
    });

    // Validate products are visible
    const productsVisible = await page.isVisible(
      '[data-testid="products-grid"]',
    );
    check(productsVisible, {
      "UI: products grid visible": (v) => v === true,
    });

    // Count products
    const productCards = await page.$$('[data-testid^="product-"]');
    check(productCards.length, {
      "UI: products loaded": (count) => count > 0,
    });

    console.log(`✅ UI Validation: ${productCards.length} products displayed`);

    // Test add to cart functionality
    const addToCartBtn = await page.$('[data-testid="add-to-cart-1"]');
    if (addToCartBtn) {
      await addToCartBtn.click();

      // Wait a bit for the cart to update
      await page.waitForTimeout(500);

      // Check cart count updated
      const cartCount = await page.$eval(
        '[data-testid="cart-icon"] .cart-count',
        (el) => el.textContent,
      );

      check(cartCount, {
        "UI: cart count updated": (count) => parseInt(count) > 0,
      });

      console.log(`✅ UI Validation: Cart count = ${cartCount}`);
    }

    // Open cart modal
    const cartIcon = await page.$('[data-testid="cart-icon"]');
    if (cartIcon) {
      await cartIcon.click();
      await page.waitForTimeout(300);

      // Validate modal opened
      const modalVisible = await page.isVisible('[data-testid="cart-modal"]');
      check(modalVisible, {
        "UI: cart modal opens": (v) => v === true,
      });

      console.log("✅ UI Validation: Cart modal opened successfully");

      // Validate cart items visible
      const cartItemsVisible = await page.isVisible(
        '[data-testid="cart-items"]',
      );
      check(cartItemsVisible, {
        "UI: cart items visible": (v) => v === true,
      });

      // Close modal
      const closeBtn = await page.$('[data-testid="close-cart"]');
      if (closeBtn) {
        await closeBtn.click();
        await page.waitForTimeout(300);
      }
    }

    sleep(2);
  } catch (error) {
    console.error("UI Validation Error:", error);
    check(false, {
      "UI: validation completed without errors": () => false,
    });
  } finally {
    // page.close();
    await page.close();
    await context.close();
  }
}

export function handleSummary(data) {
  // 🔹 API Metrics
  const apiRequests = data.metrics.http_reqs?.count || 0;
  const apiFailures = data.metrics.http_req_failed?.rate || 0;
  const apiSuccessRate = ((1 - apiFailures) * 100).toFixed(2);

  // 🔹 Concurrent Users (from scenarios)
  const vus = data.metrics.vus_max?.value || 0;

  // 🔹 UI Checks
  const checksPassed = data.metrics.checks?.passes || 0;
  const checksFailed = data.metrics.checks?.fails || 0;

  // 🔹 Web Vitals
  const fcp = data.metrics.browser_web_vital_fcp?.["p(95)"] || 0;
  const lcp = data.metrics.browser_web_vital_lcp?.["p(95)"] || 0;

  // 🔹 Extra (if available)
  const tti = data.metrics.browser_web_vital_ttfb?.["p(95)"] || 0;
  const cls = data.metrics.browser_web_vital_cls?.["p(95)"] || 0;

  // 🔹 Custom interpretation (UI)
  const summary = {
    "Concurrent API Users": vus,
    "API Requests": apiRequests,
    "API Success Rate (%)": apiSuccessRate,

    "UI Checks Passed": checksPassed,
    "Elements Validated": checksPassed, // approx
    "Interactions Tested": checksPassed - checksFailed,

    "First Contentful Paint (ms)": fcp,
    "Largest Contentful Paint (ms)": lcp,
    "Time to Interactive (ms)": tti,

    "UI Responsiveness": fcp < 2000 ? "Good" : "Slow",
    "Visual Stability (CLS)": cls,
    Functionality: checksFailed === 0 ? "Working" : "Issues Found",
  };

  return {
    // ✅ SUMMARY FILE (only required fields)
    "cypress/reports/UI_API_summary.json": JSON.stringify(summary, null, 2),

    // ✅ DETAILED FILE (full raw k6 data)
    "cypress/reports/UI_API_detailed.json": JSON.stringify(data, null, 2),
  };
}

let testReport = {
  totalTests: 0,
  passed: 0,
  failed: 0,
  startTime: 0,
  endTime: 0,
};

describe("E2E Different users journey with fixture dataa", () => {
  before(() => {
    cy.log("🚀 Starting E2E test with performance monitoring");
    testReport.startTime = Date.now();
  });

  it("8 Different users should complete full shopping journey with performance tracking", () => {
    cy.log("📍 Step 1: Loading homepage");
    cy.intercept("GET", "/api/products").as("getProducts");
    cy.intercept("GET", "/api/cart/*").as("getCart");

    cy.visit("/");
    cy.measurePageLoad("Homepage");

    // Wait for products to load and measure API performance
    cy.measureApiCall("@getProducts", 5000);
    cy.measureApiCall("@getCart", 300);

    // Verify products are displayed
    cy.get('[data-testid="products-grid"]').should("be.visible");
    cy.get('[data-testid^="product-"]').should("have.length.greaterThan", 0);

    cy.captureMetrics("Homepage Loaded");

    //Adding the 8 diff products in add to cart and complete the shopping
    cy.log("📍 Step 2: Adding products to cart");
    cy.intercept("POST", "/api/cart/*").as("addToCart");

   cy.fixture("User").then((users) => {
  testReport.totalTests = users.length;

  cy.get(".product-card").each(($card, index) => {
    cy.wrap(null).then(() => {

      // step 1: Add product
      cy.get(`[data-testid="add-to-cart-${index + 1}"]`).click();
      cy.measureApiCall("@addToCart", 400);

      // step 2: check cart
      cy.get('[data-testid="cart-icon"]').within(() => {
        cy.get(".cart-count").should("contain", "1");
      });

      cy.captureMetrics("Products Added to Cart");

      // Step 3: Open cart
      cy.measureInteraction("Open Cart", () => {
        cy.get('[data-testid="cart-icon"]').click();
      });

      cy.get('[data-testid="cart-modal"]').should("have.class", "active");

      // Step 4: Checkout
      cy.measureInteraction("Open Checkout", () => {
        cy.get('[data-testid="checkout-btn"]').click();
      });

      const user = users[index];

      cy.measureInteraction("Fill Checkout Form", () => {
        cy.get('[data-testid="customer-name"]').type(user.name);
        cy.get('[data-testid="customer-email"]').type(user.email);
        cy.get('[data-testid="customer-phone"]').type(user.phone);
        cy.get('[data-testid="customer-address"]').type(user.address);
      });

      // Place order
      cy.intercept("POST", "/api/checkout/*").as("placeOrder");

      cy.measureInteraction("Place Order", () => {
        cy.get('[data-testid="place-order-btn"]').click();
      });

      cy.measureApiCall("@placeOrder", 1000);

      cy.get('[data-testid="success-message"]').should("have.class", "active");

        cy.captureMetrics('Order Placed Successfully');

        // Step 8: Continue shopping
        cy.log('📍 Step 8: Continuing shopping');
        cy.measureInteraction('Continue Shopping', () => {
            cy.get('[data-testid="continue-shopping"]').click();
        });

    }).then(() => {
      // ✅ increment per user
      testReport.passed++;
    });

  });
});


  });

after(() => {

  testReport.endTime = Date.now();

  const duration = (testReport.endTime - testReport.startTime) / 1000;

  const finalData = {
    cypress: {
      totalTests: testReport.totalTests,
      passed: testReport.passed,
      failed: testReport.failed,
      duration: duration
    }
  };

  cy.writeFile("cypress/reports/test-summary.json", finalData);
});



});

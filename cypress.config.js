const fs = require("fs");
const path = require("path");
const { defineConfig } = require("cypress");

module.exports = defineConfig({
  e2e: {
    baseUrl: "http://localhost:3000",
    viewportWidth: 1280,
    viewportHeight: 720,
    video: true,
    screenshotOnRunFailure: true,
    setupNodeEvents(on, config) {
      const filePath = path.join(__dirname, "cypress/reports/performance.json");

      on("task", {
        // Log performance metrics
        logPerformance(data) {
          data.scenario = data.scenario || "default";

          const newEntry = {
            ...data,
            timestamp: new Date().toISOString(),
          };

          // Read existing data
          let existing = [];
          if (fs.existsSync(filePath)) {
            existing = JSON.parse(fs.readFileSync(filePath, "utf8"));
          }

          // Add new data
          existing.push(newEntry);

          // Write back to file
          fs.writeFileSync(filePath, JSON.stringify(existing, null, 2));

          console.log("📊 Performance Metric Saved:", newEntry);

          return null;
        },
      });

      return config;
    },
    specPattern: "cypress/e2e/**/*.cy.{js,jsx,ts,tsx}",
    supportFile: "cypress/support/e2e.js",
  },

  reporter: "spec",
  reporterOptions: {
    displayDuration: true,
  },
});

function calculateAverage(data, field) {
  const values = data.filter((d) => d[field]).map((d) => d[field]);
  if (values.length === 0) return 0;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

function findSlowest(data) {
  if (data.length === 0) return null;
  return data.reduce((slowest, current) => {
    const currentTime =
      current.duration || current.pageLoadTime || current.apiResponseTime || 0;
    const slowestTime =
      slowest.duration || slowest.pageLoadTime || slowest.apiResponseTime || 0;
    return currentTime > slowestTime ? current : slowest;
  });
}

function findFastest(data) {
  if (data.length === 0) return null;
  return data.reduce((fastest, current) => {
    const currentTime =
      current.duration || current.pageLoadTime || current.apiResponseTime || 0;
    const fastestTime =
      fastest.duration || fastest.pageLoadTime || fastest.apiResponseTime || 0;
    return currentTime < fastestTime ? current : fastest;
  });
}

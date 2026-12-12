process.env.COOKIE_SECURE = "true";

const request = require("supertest");
const { buildApp, closeAll } = require("./helpers");

let app;
beforeAll(async () => {
  app = await buildApp();
  await request(app).get("/ready"); // wait for redis or closeAll crashes
});
afterAll(closeAll);

test("backoffice upgrades http requests when served over https", async () => {
  const res = await request(app).get("/backoffice");
  expect(res.headers["content-security-policy"]).toContain("upgrade-insecure-requests");
});

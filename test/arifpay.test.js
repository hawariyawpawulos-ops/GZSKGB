const test = require("node:test");
const assert = require("node:assert/strict");
const { initiateArifpayPayment } = require("../arifpay");

const payment = {
  amount: 125,
  phone: "251900000000",
  origin: "http://localhost:3000",
  nonce: "test-nonce",
  apiKey: "sandbox-test-key",
};

test("direct payment methods call their matching ArifPay sandbox endpoints", async () => {
  const endpoints = [
    ["Telebirr", "/c2b/telebirr-ussd/direct/transfer"],
    ["CBE Birr", "/c2b/cbe/direct/transfer"],
    ["Bank of Abyssinia", "/c2b/boa/direct/transfer"],
    ["Awash Bank", "/c2b/awash/direct/transfer"],
  ];

  for (const [paymentMethod, endpoint] of endpoints) {
    let request;
    const result = await initiateArifpayPayment(
      { ...payment, paymentMethod },
      async (url, options) => {
        request = { url, options };
        return {
          ok: true,
          json: async () => ({ error: false, data: { sessionId: "direct-id" } }),
        };
      },
    );

    assert.equal(
      request.url,
      `https://gateway.arifpay.org/api/sandbox${endpoint}`,
    );
    assert.equal(request.options.headers["x-arifpay-key"], payment.apiKey);
    assert.equal(JSON.parse(request.options.body).amount, payment.amount);
    assert.equal(JSON.parse(request.options.body).phone, payment.phone);
    assert.equal(result.sessionId, "direct-id");
  }
});

test("M-PESA creates a C2B session before transferring to the phone", async () => {
  const requests = [];
  const result = await initiateArifpayPayment(
    { ...payment, paymentMethod: "M-PESA" },
    async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return {
        ok: true,
        json: async () =>
          requests.length === 1
            ? { error: false, data: { sessionId: "mpesa-session" } }
            : { error: false, data: { sessionId: "mpesa-session" } },
      };
    },
  );

  assert.equal(requests.length, 2);
  assert.equal(
    requests[0].url,
    "https://gateway.arifpay.org/api/sandbox/c2b/session",
  );
  assert.equal(
    requests[1].url,
    "https://gateway.arifpay.org/api/sandbox/c2b/mpesa/transfer",
  );
  assert.deepEqual(requests[1].body, {
    sessionId: "mpesa-session",
    phoneNumber: payment.phone,
  });
  assert.equal(result.sessionId, "mpesa-session");
});

test("ArifPay error responses reject instead of being treated as completed payments", async () => {
  await assert.rejects(
    initiateArifpayPayment(
      { ...payment, paymentMethod: "Telebirr" },
      async () => ({
        ok: true,
        json: async () => ({ error: true, msg: "Payment failed." }),
      }),
    ),
    { message: "Payment failed.", status: 502 },
  );
});

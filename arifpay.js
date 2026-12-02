const API_BASE_URL = "https://gateway.arifpay.org/api/sandbox";
const PAYMENT_PATHS = Object.freeze({
  Telebirr: "/c2b/telebirr-ussd/direct/transfer",
  "M-PESA": "/c2b/mpesa/transfer",
  "CBE Birr": "/c2b/cbe/direct/transfer",
  "Bank of Abyssinia": "/c2b/boa/direct/transfer",
  "Awash Bank": "/c2b/awash/direct/transfer",
});

function createDirectPaymentPayload({ amount, phone, origin, nonce }) {
  const expireDate = new Date(Date.now() + 15 * 60 * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "");

  return {
    cancelUrl: origin,
    phone,
    email: "sandbox@example.com",
    nonce,
    errorUrl: origin,
    notifyUrl: `${origin}/api/arifpay/notification`,
    successUrl: origin,
    expireDate,
    amount,
    items: [
      {
        name: "Tax payment",
        quantity: 1,
        price: amount,
        description: "Tax payment",
      },
    ],
    lang: "EN",
  };
}

async function postArifpay(path, body, apiKey, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-arifpay-key": apiKey,
        "x-arifpay-fee-source": "MERCHANT",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    const error = new Error("ArifPay could not be reached. Please try again.");
    error.status = 502;
    throw error;
  }

  let result;
  try {
    result = await response.json();
  } catch {
    const error = new Error("ArifPay returned an invalid response.");
    error.status = 502;
    throw error;
  }

  if (
    !response.ok ||
    !result ||
    typeof result !== "object" ||
    result.error !== false
  ) {
    const error = new Error(
      typeof result.msg === "string" && result.msg
        ? result.msg
        : "ArifPay did not confirm the payment.",
    );
    error.status = 502;
    throw error;
  }

  return result.data;
}

async function initiateArifpayPayment(
  { paymentMethod, amount, phone, origin, nonce, apiKey },
  fetchImpl = globalThis.fetch,
) {
  const paymentPath = PAYMENT_PATHS[paymentMethod];
  if (!paymentPath) {
    throw new TypeError("Select a valid payment method.");
  }
  if (!apiKey) {
    const error = new Error("ArifPay API key is not configured.");
    error.status = 503;
    throw error;
  }

  const directPayload = createDirectPaymentPayload({
    amount,
    phone,
    origin,
    nonce,
  });

  if (paymentMethod !== "M-PESA") {
    return postArifpay(paymentPath, directPayload, apiKey, fetchImpl);
  }

  const session = await postArifpay(
    "/c2b/session",
    directPayload,
    apiKey,
    fetchImpl,
  );
  const sessionId = session?.sessionId || session?.uuid;
  if (typeof sessionId !== "string" || !sessionId) {
    const error = new Error("ArifPay did not return a payment session.");
    error.status = 502;
    throw error;
  }

  return postArifpay(
    paymentPath,
    { sessionId, phoneNumber: phone },
    apiKey,
    fetchImpl,
  );
}

module.exports = {
  initiateArifpayPayment,
};

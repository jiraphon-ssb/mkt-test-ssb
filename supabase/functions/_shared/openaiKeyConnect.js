/* ส่วน pure ของ ads-key-connect — ตรวจ/จัดรูป API key ของ ChatGPT Ads (เทส tests/openaiKeyConnect.test.js)
   key ดิบไม่ถูกเก็บในแถวใดๆ ที่นี่ · ที่เก็บได้มีแค่ ciphertext จาก encryptToken */

function keyError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export function cleanApiKey(raw) {
  if (typeof raw !== "string") throw keyError("API_KEY_INVALID");
  const key = raw.trim();
  if (key.length < 20 || key.length > 400 || /\s/.test(key)) throw keyError("API_KEY_INVALID");
  return key;
}

export function keyAuthorizationRow({ userId, account, encrypted, now }) {
  return {
    provider: "openai", user_id: userId, provider_user_id: account.id, provider_user_name: account.name,
    token_ciphertext: encrypted.ciphertext, token_iv: encrypted.iv,
    scopes: [], expires_at: null, status: "connected", last_verified_at: now,
  };
}

export function keyAuthorizedAccountRow({ authorizationId, account }) {
  return {
    authorization_id: authorizationId, external_account_id: account.id, account_name: account.name,
    account_status: null, currency: account.currency, timezone: account.timezone,
  };
}

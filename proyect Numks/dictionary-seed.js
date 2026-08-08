/**
 * DEMO/FALLBACK ONLY — ~60 common passwords for local testing and as the
 * in-worker fallback if the real dictionary fails to load. The real
 * corpus now lives in scripts/sources/seclists_top1000_unique.txt and
 * gets built via `npm run build:dictionary` (see docs/DATA-SOURCES.md
 * for provenance/licensing) — this file is intentionally small so it
 * stays cheap to keep bundled as a fallback, not a replacement for that.
 */
export const DEMO_COMMON_PASSWORDS = [
  'password', '123456', '123456789', 'qwerty', '12345678', '111111',
  '1234567890', 'letmein', '1234567', 'password1', '123123', 'iloveyou',
  'admin', 'welcome', 'monkey', 'login', 'abc123', 'starwars', 'dragon',
  'master', 'football', 'shadow', 'michael', 'superman', 'trustno1',
  'princess', 'sunshine', 'freedom', 'whatever', 'qazwsx', 'passw0rd',
  'baseball', 'batman', 'hunter2', 'ninja', 'mustang', 'access', 'flower',
  'hottie', 'loveme', 'jordan', 'harley', 'ranger', 'buster', 'thomas',
  'tigger', 'robert', 'soccer', 'hockey', 'killer', 'george', 'charlie',
  'andrew', 'michelle', 'jennifer', 'jessica', 'pepper', 'daniel', 'maggie',
];

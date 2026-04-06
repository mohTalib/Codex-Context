<!-- projectbrain:auto-generated -->
# src/auth/

Authentication and session management for the application.

## Purpose
Implements JWT-based stateless authentication with refresh token rotation.
All user identity verification flows through this module.

## Key Exports

- **`login(email, password): Promise<TokenPair>`** — validates credentials against DB,
  returns `{ accessToken, refreshToken }`. Throws `AuthError` on failure.

- **`verifyToken(token: string): JWTPayload`** — decodes and validates a JWT.
  Throws `TokenExpiredError` or `InvalidTokenError`. Used in `AuthMiddleware`.

- **`refreshTokens(refreshToken: string): Promise<TokenPair>`** — validates a refresh
  token, rotates it (old token invalidated), issues new pair.

- **`AuthMiddleware`** — Express middleware class. Attach to any route needing auth:
  `router.use(AuthMiddleware.verify)`. Sets `req.user` on success.

- **`hashPassword(plain: string): Promise<string>`** — bcrypt hash, cost factor 12.
  `comparePassword(plain, hash)` for verification.

## Internal Logic

- Access tokens expire in **15 minutes**. Refresh tokens expire in **7 days**.
- Refresh tokens are stored as httpOnly cookies, never in localStorage.
- Token blacklist uses Redis with TTL matching refresh token expiry.
- Login attempts are rate-limited upstream in `middleware/rateLimit.ts` (not here).
- Password reset tokens are single-use and stored in `db/passwordReset.ts`.

## Dependencies

**Depends on:**
- `db/userRepo.ts` — `findUserByEmail()`, `updateLastLogin()`
- `config/env.ts` — `JWT_SECRET`, `REFRESH_SECRET`, `TOKEN_EXPIRY`
- `lib/redis.ts` — token blacklist operations

**Depended on by:**
- All protected route handlers (`routes/user.ts`, `routes/admin.ts`, etc.)
- `middleware/auth.ts` — re-exports `AuthMiddleware`
- `api/auth.ts` — HTTP layer for login/logout/refresh endpoints

## Notes

- Google OAuth lives in `auth/oauth.ts`, not this module
- `auth/permissions.ts` handles RBAC — do not add role checks here
- The `AuthError` class is in `shared/errors.ts` for reuse across modules
- **Decision [2024-01-15]:** Using JWT over sessions for horizontal scaling

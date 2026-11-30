# CLAUDE.md — wohnnormade-api

Backend for **Wohnnomade** (wohnnomade.com): landlords report problem tenants, search reports, and contact the landlord who filed a report. Express 4 + TypeScript (strict) + Prisma 5 on PostgreSQL 15, deployed on Railway. Frontend: `../wohnnormade-client-v2` (Next.js), see its CLAUDE.md.

## Working rules (apply to every task)

- **Plan first.** Anything bigger than a small fix (new flow, schema change, cross-repo change): explore read-only, present a plan, wait for approval, then implement.
- **No code comments** in new or changed code. Leave existing comments alone unless asked.
- **No git actions.** Never branch, commit, push or stash. Leave changes uncommitted; the owner handles git.
- **Production is off-limits.**
  - Never run migrations, seeds, the cleanup script or ad-hoc queries against Railway.
  - Never put the prod `DATABASE_URL` in a local command.
  - The `*:prod` scripts are for the owner only.
- **Resend quota.** The free plan allows 100 emails a day and 3,000 a month, shared by verification codes, reset links and contact emails.
  - When testing, start the API with a dummy `RESEND_API_KEY` (sending fails, gets logged, and the flow continues).
  - Ask before sending a real email.
- **Captcha.** Locally use Cloudflare's always-pass test secret `1x0000000000000000000000000000000AA`. Never try to solve or bypass a real captcha.
- **Don't touch the owner's running dev servers** (API :3001, client :3000). Start test servers on other ports and stop them when done.
- **Done means verified.** Run `npx tsc --noEmit`, exercise the changed endpoint (curl against a test server), and say plainly what was not tested.

## Commands

| Task | Command |
|---|---|
| Local Postgres (docker) | `docker-compose up -d` |
| Dev server (nodemon + ts-node, `.env.local`) | `npm run development:local` |
| Dev server against the dev env | `npm run development:dev` |
| Type check (the only automated gate) | `npx tsc --noEmit` |
| New migration from schema change | `npm run migrate:local` |
| Validate / format schema | `npx prisma validate` · `npx prisma format` |
| Seed local DB | `npm run seed` (needs `DATABASE_URL` in the shell, e.g. `npx dotenv -e environments/.env.local -- npm run seed`) |
| Unconfirmed-account cleanup, local | `npm run cleanup:unverified:local` (dry run) · add `-- --confirm` to delete |
| Build | `npm run build` (tsc → `dist/`, then copies `src/public` → `dist/public`) |
| Run build | `npm start` |

There are no tests, no ESLint and no Prettier. Match the style of the surrounding code (double quotes, semicolons, 2-space indent in newer files).

## Architecture

Strict four layers per domain. Never skip a layer.

```
Router (BaseRoutes<C>) → Controller (BaseController<S>) → Service (BaseService<R>) → Repository (BaseRepository)
src/router/              src/controllers/                  src/services/              src/repositories/database/
```

| Layer | Owns | May import | Must not |
|---|---|---|---|
| Router | URL, middleware order | middlewares, controller | contain logic |
| Controller | read `req`, call service, `this._responseHandler.processResponse(res, data)` | Express types, service, request types | touch Prisma or business rules |
| Service | business rules, ownership checks, emails, hashing | repository, `EmailService`, exceptions, helpers | import Express |
| Repository | Prisma queries, transactions, `select`/`include` shapes | `this.prismaClient` (singleton), Prisma types | throw business errors (except mapping Prisma codes) |

- Controller methods are **arrow-function class fields** (`login = async (req, res) => {…}`), so `this` is bound; no `.bind` needed.
- **Route order is fixed:** `authenticateToken` (if needed) → validator → `asyncHandler(this._controller.method)`. Routers that are fully protected call `this._router.use(authenticateToken)` first (Users, Communications).
- Authenticated controllers type `req` as `AuthRequest` (`@requestType`) and read `req.userId!`.
- Known deviation: `UserService` does not extend `BaseService` (it holds `userRepository` itself). Don't copy this.

### Request lifecycle (`src/app.ts`)
1. `cors()` → `requestLogger` → body-parser JSON/urlencoded → static `src/public`.
2. `/api` → `AppRouter`; `/swagger.yaml` and `/docs` (Swagger UI).
3. `errorMiddleware`: malformed JSON → `InvalidRequestException`. Everything goes to `ResponseHandler.processError`, which logs it. A non-`HttpException` becomes a generic 500 `internal_error`, so internals never leak.

### Response envelope (`src/utility/handlers/ResponseHandler.ts`)
```json
{ "result": <data>, "status": true, "error": {} }
{ "result": {}, "status": false, "error": { "status": 400, "message": "…", "internal_code": "…" } }
```
- A falsy `result` (`null`, `undefined`) is sent as **HTTP 204** with no body. Return an object if the client needs data.
- Never build a response by hand. Errors are thrown, never returned.

## Routes

All under `/api`. "Auth" = `authenticateToken` (Bearer JWT).

| Method | Path | Auth | Validator | Notes |
|---|---|---|---|---|
| GET | `/` | – | – | Railway health check, returns plain text |
| POST | `/auth/register` | – | `validateRegisterInput` | needs `captchaToken`; returns `{email, verificationRequired, message}`, **no token** |
| POST | `/auth/verify-email` | – | `validateVerifyEmailInput` | `{email, code}` → `{user, token}` |
| POST | `/auth/resend-verification` | – | `validateResendVerificationInput` | always the same message |
| POST | `/auth/login` | – | `validateLoginInput` | unconfirmed → sends a code + 403 `email_not_verified` |
| POST | `/auth/forgot-password` | – | `validateForgotPasswordInput` | always the same message |
| POST | `/auth/reset-password` | – | `validateResetPasswordInput` | also confirms the email |
| PUT | `/auth/change-password` | Auth | `validateChangePasswordInput` | |
| GET | `/users` | Auth | – | public fields only |
| GET | `/users/:id` | Auth | `validateUserId` | |
| PUT | `/users/:id` | Auth | `validateUserId`, `validateUpdateUserInput` | own account only |
| DELETE | `/users/:id` | Auth | `validateUserId` | own account only, cascades |
| POST | `/tenant/create` | Auth | `validateTenantInput` | |
| GET | `/tenant` | – | – | |
| GET | `/tenant/search` | – | `validateTenantSearchQuery` | `?q=&dateOfBirth=` |
| GET | `/tenant/:id` | – | `validateNumericIdParam` | |
| PUT | `/tenant/:id` | Auth | `validateNumericIdParam`, `validateUpdateTenantInput` | reporter only |
| DELETE | `/tenant/:id` | Auth | `validateNumericIdParam` | reporter only |
| POST | `/communications/contact-reporter` | Auth | `validateContactReporterInput` | recipient must be the tenant's reporter |
| POST | `/communications/reply` | Auth | `validateReplyToThreadInput` | |
| GET | `/communications/thread/:threadId` | Auth | – | participants only |
| GET | `/communications/my-conversations` | Auth | – | |

## Errors

- Throw an `HttpException` subclass from `@exceptions`. Each category folder in `src/utility/exceptions/` has an `exceptions.ts` config map (status, message, internal_code), one class per error, and an `index.ts` barrel.

| Folder | HTTP | `internal_code` values |
|---|---|---|
| `BadRequest/` | 400 | `id_validation`, `request_body_validation`, `invalid_query`, `invalid_reset_token`, `invalid_captcha`, `invalid_verification_code` |
| `Unauthorized/` | 401 | `missing_token` (no, invalid or expired JWT), `invalid_credentials` |
| `Forbidden/` | 403 | `forbidden`, `email_not_verified` |
| `NotFound/` | 404 | `not_found` (`new NotFoundException("Tenant")` → "Tenant not found.") |
| `Conflict/` | 409 | `tenant_already_exists`, `email_already_exists` |
| `Internal/` | 500 | `missing_environments`; unknown errors map to `internal_error` (`INTERNAL_CODE.UNHANDLED_EXCEPTION`) |

**Adding an error:**
1. Add the value to `INTERNAL_CODE` in `src/enums/exception.ts`.
2. Add an entry to the category's `exceptions.ts`.
3. Create the class and export it from the category `index.ts`.
4. Document it in the Swagger YAML.
5. **Add `apiErrors.<code>` to both client locale files** (`../wohnnormade-client-v2/src/i18n/locales/en.json` and `de.json`); the client shows errors by code.

## Validation

- Joi schemas in `src/middlewares/validations/schemas/` (`authSchemas`, `tenantSchemas`, `userSchemas`, `communicationSchemas`, shared `emailSchema` / `numericIdSchema` in `sharedSchemas`).
- Validator middleware in `src/middlewares/validations/` throws `InvalidRequestException(error.details[0].message)` (query validators throw `InvalidQueryException`).
- Validate only in middleware, never in controllers or services.
- New validators: export from `validations/index.ts`, or import directly from their file like the auth/user validators.

## Auth and security

- JWT HS256 signed with `JWT_SECRET`, payload `{ userId }`, expires in **24 h**. `authenticateToken` sets `req.userId`; any failure → 401 `missing_token`.
- Passwords: bcrypt, 10 rounds; length 6–50 (Joi).
- **Password reset:**
  - 32-byte random token, stored only as a SHA-256 hash, 60 min, single use, one active token per user.
  - Same response whether or not the email exists.
- **Email verification** (`AuthService`, table `EmailVerificationCode`):
  - Code: 6-digit `crypto.randomInt`, stored as HMAC-SHA256 (key `JWT_SECRET`), compared with `timingSafeEqual`.
  - Lifetime 15 min. Max 5 tries, each try consumed atomically *before* the compare.
  - Sending limits: 60 s between sends and 5 sends per 24 h per user. Over a limit nothing is sent and the response doesn't change.
  - Registering again with an **unconfirmed** email updates that account and sends a new code; a **confirmed** email → 409.
  - Login of an unconfirmed user sends a code and throws `EmailNotVerifiedException`.
  - `reset-password` sets `emailVerifiedAt`, since the link proves ownership.
- **Captcha:** register calls `verifyTurnstileToken` (`src/utility/helpers/captchaHelper.ts`) before touching the DB. It fails closed (network error = rejected).
- **Ownership:** `TenantService.assertOwner` (reporter only) and `UserService.assertSelf` (own account only) → `ForbiddenException`.
- **Privacy:**
  - Never return the password hash; use `publicUserSelect` or map to a response type.
  - Escape user text in email HTML with `escapeHtml` / `escapeMultilineHtml` (`htmlHelper.ts`).

## Database (Prisma, `prisma/schema.prisma`)

| Model | Key fields / relations |
|---|---|
| `User` | `email @unique`, `password` (bcrypt), optional profile fields, `emailVerifiedAt DateTime?` (null = unconfirmed) |
| `EmailVerificationCode` | one per user (`userId @unique`), `codeHash`, `expiresAt`, `attempts`, `sentCount`, `windowStartedAt`, `createdAt` = last send |
| `PasswordResetToken` | `tokenHash @unique`, `expiresAt`, `usedAt` |
| `Tenant` | report about a tenant; `createdById` → User |
| `LandlordCommunication` | messages grouped by `threadId` (UUID); `senderId`, `recipientId`, `tenantId`, `isInitialMessage` |

- Every relation is `onDelete: Cascade`. Deleting a user removes their tenants, messages, codes and tokens.
- App code uses only the `PrismaSingleton` (`@database`, or `this.prismaClient` in repositories). Standalone scripts in `prisma/` (`seed.ts`, `cleanupUnverifiedUsers.ts`) create their own `PrismaClient`.
- Use transactions (`this.prismaClient.$transaction`) for multi-step writes (see `resetPasswordWithToken`, `markEmailVerified`).
- Lists: `formatPaginationOptionFromQuery` + `formatPaginatedResponse` (`src/utility/helpers/paginationHelper.ts`; `BaseRepository` has a duplicate of the latter).

**Migrations:**
- Change `schema.prisma`, then run `npm run migrate:local` (`prisma migrate dev`) against the local DB.
- Hand-written SQL migrations are fine but must match the schema exactly (`npx prisma migrate diff` to check).
- Never edit or delete a migration that has been applied anywhere.
- Railway runs `npx prisma migrate deploy` on every start, so a merged migration reaches prod on the next deploy. Make migrations backward compatible (nullable column or default first).

**Cleanup script** (`prisma/cleanupUnverifiedUsers.ts`):
- Lists unconfirmed users older than `--older-than-days=N` (default 7).
- Deletes only with `--confirm`, and only users with no tenants and no messages. Users with data are listed for manual review.
- The owner runs it against prod, never an agent.

## Email (`src/services/EmailService.ts`, Resend)

- Methods: `sendInitialContact`, `sendReply`, `sendPasswordReset`, `sendVerificationCode`, all through the private `send()`.
- `send()` throws on a Resend error and logs rate-limit/quota errors clearly. **Callers wrap sends in try/catch.** Sending is best effort and never fails the user's request.
- Links use `CLIENT_URL`; sender is `FROM_EMAIL`.
- Language: `sendVerificationCode` and `sendPasswordReset` are German or English. The controller reads `Accept-Language` with `getRequestLanguage(req)` (`src/utility/helpers/languageHelper.ts`): `en` → English, anything else or no header → German. The client sends the site language on every request. Contact and reply emails are English only, since the recipient's language is unknown.
- Brand name in emails: **Wohnnomade** (the `BRAND` constant).

## Config and environment (`src/config/environment.ts`)

| Variable | Required | Default / note |
|---|---|---|
| `DATABASE_URL` | yes | Postgres URL |
| `JWT_SECRET` | yes | also the HMAC key for verification codes; rotating it invalidates sessions and pending codes |
| `RESEND_API_KEY` | yes | dummy value is fine locally |
| `TURNSTILE_SECRET_KEY` | yes | test secret `1x0000000000000000000000000000000AA` always passes |
| `PORT` | no | `3000` (owner runs the API on 3001 locally) |
| `NODE_ENV` | no | `local` · `development` · `production` |
| `FROM_EMAIL` | no | `noreply@wohnnomade.com`; the domain must be verified in Resend (EU region), otherwise every send is rejected |
| `CLIENT_URL` | no | `http://localhost:3000` |

- A missing required variable throws `MissingEnvironmentsException` at startup.
- Env files live in `environments/` (gitignored): `.env.local`, `.env.development`, `.env.production`. npm scripts load them with `dotenv-cli -e`. On Railway the variables come from the service settings.
- Prisma logs queries only when `NODE_ENV=development`. Winston writes `logs/*.log` only in production and always logs to the console.

## Path aliases

`tsconfig.json` `paths` (dev, via `tsconfig-paths`) and `package.json` `_moduleAliases` (built `dist/`, via `module-alias`) **must stay in sync**. Add an alias to both.

`@database` · `@exceptions` · `@middlewares` · `@requestType` · `@responseType` · `@repository` · `@services` · `@controllers` · `@config` · `@utility` · `@enums` · `@public` · `@assemblers` (folder doesn't exist yet)

Request/response types live in `src/types/request` and `src/types/response`, exported through their `index.ts`.

## API docs (Swagger)

- One YAML per domain in `src/public/documentation/` (`auth`, `users`, `contribute` (= tenants), `communications`). They're merged into `main.yaml` at startup and served at `/docs` and `/swagger.yaml`.
- Update the YAML in the same change as the endpoint.
- Markdown docs in `docs/` are older and may be out of date; the code and Swagger are the source of truth.

## Build and deploy

- Railway (`railway.toml`, nixpacks). Start command: `npx prisma migrate deploy && npm start`. Health check `GET /api` (300 s timeout).
- Deploys on push to `main`. There is no CI, so `npx tsc --noEmit` locally is the only check.
- `postinstall` runs `prisma generate`.

## Adding a domain (e.g. Property)

1. `prisma/schema.prisma` + migration (if a new model is needed).
2. `src/repositories/database/PropertyRepository.ts` extends `BaseRepository`.
3. `src/services/PropertyService.ts` extends `BaseService<PropertyRepository>`.
4. `src/controllers/PropertyController.ts` extends `BaseController<PropertyService>` (arrow-function methods).
5. `src/router/PropertyRoutes.ts` extends `BaseRoutes<PropertyController>`, and register it in `src/router/AppRouter.ts`.
6. Request/response types in `src/types/{request,response}/PropertyTypes.ts` + barrel exports.
7. Joi schema in `schemas/propertySchemas.ts` + validator in `validations/validatePropertyInput.ts`.
8. New errors (see "Adding an error"), incl. client translations.
9. `src/public/documentation/property.yaml`.
10. Client: types, service, UI, en/de strings (see the client CLAUDE.md).

## Cross-repo contract (keep in sync with the client)

- Changing a request or response shape means updating: API request/response types, the Joi schema and Swagger, plus the client's `src/types/*` and `src/services/*`.
- The client reads `error.internal_code` and translates `apiErrors.<code>`; an untranslated code falls back to a generic message.
- Client treats `401 missing_token` as "session over" (logs out, redirects to `/login?sessionExpired=1`). Don't use `missing_token` for anything else.
- `403 email_not_verified` on login makes the client show the code screen.

## Gotchas

- The docker container and DB are named `wohnomade_api` / `wohnomade_db` (missing "n"). Leave the names as they are.
- The `id_validation` message says "uuidv4", but entity IDs are integers (only `threadId` is a UUID).
- `ExistingTenantException` maps Prisma `P2002`, but `Tenant` has no unique constraint, so it never fires today.
- `src/config/environment.ts` also calls `dotenv.config({ path: ./environments/<NODE_ENV> })`. That path doesn't match the file names, so the variables actually come from dotenv-cli in the npm scripts.

## Known issues (not fixed yet)

- `PUT /users/:id` can change the email without re-verification.
- JWTs already issued stay valid until they expire (24 h); there's no revocation.
- The password rule differs: API = 6–50 characters; client also requires a special character from `@$!%*?&`.
- The client's `sitemap.ts` and landlord-page metadata call `GET /users` and `GET /users/:id` without a token. Since those routes require auth, they quietly get 401. Decide whether a public, minimal landlord endpoint is needed.

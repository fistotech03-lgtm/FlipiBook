# Admin Role Access and User Accounts: Audit and Implementation Plan

Date: 30 December 2026 · Branch: `praveen` · Status: **Phases 1 to 5 implemented and Phase 6 tests passed. Not committed or deployed**. The findings below describe the code before these phases.

> Keep this file private until Phase 1 and Phase 2 are deployed. It describes working ways to bypass admin access.

## 1. Summary

The two pages work for a Super Admin doing normal tasks, but **permissions are enforced mainly in the browser, not on the server**. Turning a module off hides the page. It does not stop the API call behind it.

The four most urgent problems:

1. **Any staff account can give itself any module, and can create or delete other staff.** The role and staff APIs have no permission check on these actions.
2. **Any staff account can use most admin APIs**, including deleting customers and changing their subscriptions.
3. **Staff passwords are stored as readable text** and sent to the browser.
4. **Any signed-in customer can use the forum admin API** to delete posts and post "official" replies.

**Recommendation:** do not give more staff accounts access until Phases 1 to 3 are done.

| Severity | Count |
|---|---|
| Critical | 4 |
| High | 6 |
| Medium | 9 |
| Low | 5 |

### What was checked

- **Pages:** Management → Role Access, Management → User Accounts, admin login, sidebar and route guards.
- **Server:** admin-user-service, API gateway, shared models, and the admin checks in the payment, template, 3D and forum services.
- **Method:** code reading, plus offline tests that ran the real controllers and middleware with database calls stubbed. Findings marked **Tested** were reproduced that way. The rest are from code reading.
- **Not checked:** the live database, the deployed site, and the real Super Admin password.

## 2. Current flow

```mermaid
flowchart LR
  A[Admin login] --> B[7-day session token]
  B --> C[Browser loads permissions]
  C --> D[Sidebar and pages shown or hidden]
  D --> E[Admin API]
  E --> F{verifyAdmin: is this a staff account?}
  F -->|yes| G[Designer routes: module checked]
  F -->|yes| H[All other routes: module NOT checked]
```

| Step | What happens now | Result |
|---|---|---|
| Create role | Saved with all modules off | Works, but duplicate checks are missing |
| Set role permissions | Copied to every staff member with that designation | Works, but overwrites individual settings |
| Set one person's permissions | Saved on that staff record | Works |
| Create staff | Copies the role's modules to the new account | Works; password saved as text |
| Edit staff | Updates name, email, designation, password | Works; no way to change status |
| Delete staff | Record removed permanently | Session token still accepted by some services |
| Log in | Checks status and password, issues a 7-day token | No attempt limit |
| Log out | Clears cookies and marks the log entry | A copied token still works |

## 3. Critical findings

### C1. Any staff account can make itself an administrator (Tested)

[adminRoutes.js:30-31](Backend/services/admin-user-service/src/routes/adminRoutes.js#L30-L31) mounts the staff and role routes after `verifyAdmin` only, which confirms the caller is staff but not what they may do.

| Action by a low-access staff account | Result |
|---|---|
| Change own modules with `PUT /roles/permissions` | Accepted (200) |
| Change own modules with `PUT /management-users/:id` | Accepted (200) |
| Create a staff account with the designation "Super Admin" | Accepted (201) |
| Delete another staff account | Accepted (200) |
| Create, rename or delete roles | No check in the code |

- [adminUserController.js:249-255](Backend/services/admin-user-service/src/controllers/adminUserController.js#L249-L255) limits edits to your own record, but still lets you change your own `Access`, `designation` and `status`.
- [updateRolePermissions](Backend/services/admin-user-service/src/controllers/adminRoleManagementController.js#L72), [createAdminUser](Backend/services/admin-user-service/src/controllers/adminUserController.js#L194) and [deleteAdminUser](Backend/services/admin-user-service/src/controllers/adminUserController.js#L328) have no caller check.
- A "Super Admin" designation is enough to pass the [designer Super Admin guard](Backend/services/admin-user-service/src/middlewares/designerPermissionMiddleware.js#L11-L15) and to unlock every page in the browser.

### C2. Module permissions are not enforced on most admin APIs

Only the `/designer` routes check modules. These are open to every staff account, whatever their settings:

| API | Risk |
|---|---|
| `/api/admin/users` | View, suspend or permanently delete customers; change plans; mark payments refunded |
| `/api/admin/flipbooks` | Moderate or delete customer books |
| `/api/admin/forum` | Reply, change status, delete |
| `/api/admin/3d-editor` | Upload, replace, delete assets |
| `/api/admin/dashboard` | Read statistics and login logs, including IP addresses |

### C3. Staff passwords are readable (Tested)

- New and changed passwords are saved without hashing: [adminUserController.js:225](Backend/services/admin-user-service/src/controllers/adminUserController.js#L225), [:258](Backend/services/admin-user-service/src/controllers/adminUserController.js#L258), [:317](Backend/services/admin-user-service/src/controllers/adminUserController.js#L317).
- The staff list, create and update responses include the password field.
- The User Accounts table has a [Password column with a "show" button](Admin_Frontend/src/pages/Management/AdminUserManagement/AdminUserPage.jsx#L579-L605).
- [AdminUser.js:106](Backend/shared/models/AdminUser.js#L106) compares text directly, so even for a hashed account **the hash itself works as the password**.

Anyone who gets a database copy, a backup or a Super Admin's browser session gets every staff password.

### C4. Any customer can moderate the forum

[forumAdminRoutes.js:13](Backend/services/communication-services/src/routes/forumAdminRoutes.js#L13) requires only a signed-in user. The one admin check, [verifyAdminAccess](Backend/services/communication-services/src/controllers/forumAdminController.js#L11-L35), returns `isAdmin: true` in every case. This covers official replies, status, flags and post deletion under `/api/forum/admin/...`, which the gateway forwards for any signed-in customer.

## 4. High findings

| ID | Problem | Evidence |
|---|---|---|
| **H1** | **Deactivated and deleted staff keep access for up to 7 days.** `verifyAdmin` ignores account status, and no session record is checked. A deleted staff member's token still passes the payment admin check. **Tested** | [adminAuthMiddleware.js:54-79](Backend/services/admin-user-service/src/middlewares/adminAuthMiddleware.js#L54-L79), [payment authMiddleware.js:177-186](Backend/services/payment-services/src/middlewares/authMiddleware.js#L177-L186) |
| **H2** | **No login attempt limit**, although customer login has one. Replies also reveal whether an account exists (404), is inactive (403) or has a wrong password (401). Failed attempts are not logged. | [adminAuthRoutes.js:8](Backend/services/admin-user-service/src/routes/adminAuthRoutes.js#L8), [adminAuthController.js:44-74](Backend/services/admin-user-service/src/controllers/adminAuthController.js#L44-L74) |
| **H3** | **Known default password.** `Admin@123` is in the code for the Super Admin seed and for staff created without a password. `SUPER_ADMIN_PASSWORD` is not set in the local `Backend/.env`. | [seedAdminUser.js:22](Backend/services/admin-user-service/src/seed/seedAdminUser.js#L22), [adminUserController.js:204](Backend/services/admin-user-service/src/controllers/adminUserController.js#L204), [AdminUser.js:99](Backend/shared/models/AdminUser.js#L99) |
| **H4** | **A customer login can act as an admin login.** If a customer account has the same email as a staff record, its customer token is accepted by the admin API. This skips the staff password and the status check. | [adminAuthMiddleware.js:25-52](Backend/services/admin-user-service/src/middlewares/adminAuthMiddleware.js#L25-L52) |
| **H5** | **Role names are used as search patterns.** Saving permissions for a role named `.*` applies them to every staff member, including the Super Admin record. **Tested** | [adminRoleManagementController.js:161](Backend/services/admin-user-service/src/controllers/adminRoleManagementController.js#L161) |
| **H6** | **Other services accept any staff account.** Plan prices, custom plan requests, templates, 3D presets and support tickets do not check the module. | [planRoutes.js:10-13](Backend/services/payment-services/src/routes/planRoutes.js#L10-L13), [templateRoutes.js:7-10](Backend/services/page-editor-service/src/routes/templateRoutes.js#L7-L10), [presetsRoutes.js:11-13](Backend/services/threed-editor-service/src/routes/presetsRoutes.js#L11-L13), [requestIdentity.js:29-34](Backend/services/communication-services/src/utils/requestIdentity.js#L29-L34) |

## 5. Medium findings

| ID | Problem | Effect |
|---|---|---|
| **M1** | "Super Admin" is decided differently in different places: a fixed user ID, a fixed email, the designation, or [any role containing "super"](Admin_Frontend/src/components/AdminSidebar.jsx#L14-L17) | A "Supervisor" sees every sidebar item. If the database's unique email index is missing, staff could change their email to the fixed one and become Super Admin |
| **M2** | [Unique indexes on staff ID and email are dropped](Backend/services/admin-user-service/src/config/db.js#L56-L67) when the service connects | Duplicate staff emails or IDs may be possible; confirm in the live database |
| **M3** | [Opening the staff list rewrites every staff record](Backend/services/admin-user-service/src/controllers/adminUserController.js#L45-L99) | A read can change login IDs and invent email addresses |
| **M4** | `roleId` is sent by the page but is not in the staff model, so it is lost. **Tested** | Staff link to roles only by name; the `/me` fallback also looks up `roleName` instead of `Role` and never matches |
| **M5** | Password rules (8 to 16 characters, mixed types) exist [only in the browser](Admin_Frontend/src/pages/Management/AdminUserManagement/AdminUserPage.jsx#L52-L72) | The API accepted the password `1`. **Tested** |
| **M6** | Role Access hides save errors: the [save error is caught](Admin_Frontend/src/pages/Management/AdminRoleAccess/AdminRoleAccessPage.jsx#L334-L336), then ["Permissions updated successfully"](Admin_Frontend/src/pages/Management/AdminRoleAccess/AdminRoleAccessPage.jsx#L359-L367) is shown | An admin may believe access was removed when it was not |
| **M7** | Every toggle saves at once, although the page also has a "Save changes" button | Accidental live changes; fast clicks can save out of order |
| **M8** | Role and staff changes are not recorded. The log stores logins only, and its `action` and `targetType` filters use fields that do not exist | No way to see who changed access |
| **M9** | The "Management - Role Access" and "Management - User" modules cannot really be delegated: the page shows only the person's own record, while the API allows everything | The setting is misleading |

## 6. Low findings

| ID | Problem |
|---|---|
| **L1** | User Accounts has no Active / De-Active control. The badge is always green and the "Active Users" count includes everyone. |
| **L2** | Failed staff edits and deletes still change the table on screen until refresh. |
| **L3** | New role IDs use "number of roles + 1", so they repeat after a deletion. Creating an existing role returns a 500 error, and names differing only by case are allowed. |
| **L4** | Login returns the session token in the response body, which weakens the protection of the HttpOnly cookie. Several APIs also return internal error text. |
| **L5** | Permission changes reach a signed-in person's screen only after a page refresh. |

### Related: customer User Management

- **Status and role are not saved.** The customer model has no `status`, `role` or `isAdmin` field, so the update drops them (**Tested**). Suspension does block the account through `isActive`, but the page still shows "Active", and the status filter does not match these accounts.
- **Refund only changes the database record.** It does not send money back through Razorpay.
- **Customer details return security fields** that the page does not need: the OTP hash and login token hashes.
- **Deleting a customer is permanent** and does not remove their books.

## 7. Validation gaps

| Field | Browser | Server | Needed on the server |
|---|---|---|---|
| Name | Required | Required on create | 2 to 80 characters, text only |
| Email | Format only, optional | None; a fake address is generated | Required, valid, unique |
| Password | 8 to 16, mixed types | None | Same policy everywhere, never a default |
| Designation | Optional | Any text | Must be an existing role; "Super Admin" blocked |
| Status | Not available | Model check on save | `Active` or `De-Active`, not on yourself |
| Role name | Required | Required on create | 2 to 50 letters, numbers, spaces, `& - /`; unique ignoring case |
| Permissions | Fixed list | Any key accepted | Known module names only, true or false |
| Target ID | Row ID | Matches ID, name or email | Database ID only |

### Duplicate and existing-value checks

The staff controller never looks for an existing email before saving. It relies on the database index, which the service drops at start-up (M2).

| Case | What happens now | Needed |
|---|---|---|
| Add staff with an existing staff email | Saved if the unique index is missing; otherwise a 500 with raw database text. **Tested** with simulated database results | 409, "This email is already in use" |
| Edit staff to another person's email | No check for other records. **Tested** | 409, ignoring the person's own record |
| Same email in different letter case | Email is saved in lowercase, so the index would catch it if present | Compare in lowercase |
| Invalid email such as `abc` | Accepted by the server. **Tested** | 400 |
| No email | A fake `admin_<time>@flipibook.com` address is saved. **Tested** | 400, email required |
| Staff email that belongs to a customer | No check; a customer login can then act as staff (H4) | Fixed by accepting admin tokens only; warn in the form |
| Two staff with the same name | Allowed, and login accepts a name, so the wrong account may be matched | Allow the name; log in by ID or email only |
| Create a role that exists in another letter case | Accepted, no check. **Tested** | 409 |
| Rename a role to an existing name | Correctly returns 409 | Keep |
| Two staff created at the same moment | May generate the same staff ID | Unique index, with a retry |

When adding staff fails, the page also [closes the form and clears what was typed](Admin_Frontend/src/pages/Management/AdminUserManagement/AdminUserPage.jsx#L364-L381). After a failed edit, the table shows the rejected email until refresh. The form should stay open with the error beside the email field.

## 8. What already works well

- Admin tokens use a fixed algorithm and a required secret, with no fallback in code.
- Client-supplied identity headers are removed at the gateway, and internal headers are signed.
- Cookies are HttpOnly and SameSite, and CSRF protection is in place.
- Designer routes already check modules and status on each request. **This is the pattern to reuse.**
- Super Admin cannot be deleted through the staff API, and roles in use cannot be deleted.

## 9. Implementation plan

Phases 1 to 3 should ship first, in this order. Each phase can be released separately.

### Phase 0: Immediate steps, no code

- [ ] Change the Super Admin password if it is, or ever was, `Admin@123`.
- [ ] Review the staff list for unknown accounts, unexpected modules and extra "Super Admin" designations.
- [ ] Remove staff accounts that are no longer needed.
- [ ] Back up the `adminusers` and `adminroles` collections. The backup contains readable passwords, so store it encrypted and delete it after Phase 2.

### Phase 1: Enforce permissions on the server (C1, C2, C4, H4, H5, H6)

> **Implemented on 30 December 2026.** The shared guard is `Backend/shared/middlewares/adminAccess.js`, with tests in `Backend/tests/admin-access.test.js`. It also covers the account status part of H1: deactivated and deleted staff are refused on every admin route. Phase 3 ends copied sessions after logout.

1. Move the existing module check into a shared file, `Backend/shared/middlewares/adminAccess.js`, with `requireActiveStaff`, `requireModule(...)` and `requireSuperAdmin`. Remove the old "admin role without a staff record" bypass.
2. Accept only admin session tokens for admin routes, never customer tokens.
3. Apply the modules:

| Routes | Required access |
|---|---|
| `/admin/roles`, `/admin/management-users` (changes) | Super Admin |
| `/admin/users`, `/admin/flipbooks` | User Management |
| `/admin/forum`, `/forum/admin`, official replies | Forum & Feedback |
| `/admin/3d-editor`, 3D presets (changes) | 3D Editor Assets |
| `/admin/dashboard` | Dashboard |
| Plans (changes) | User Pricing |
| Plans (admin list) | User Pricing or User Management |
| Custom plan requests | Custom Plan Requests |
| Templates (admin) | Template Management |
| Tickets (admin view) | Support Tickets |

4. Split self-editing from staff management. People may change only their own name and password, and must enter the current password.
5. Block changes to the Super Admin's status, designation and permissions, and block deleting your own account.
6. Match role names exactly instead of building patterns from them.

**Done when:** each route returns 403 for a staff account without the module, and 200 with it.

### Phase 2: Protect passwords (C3, H3, M5)

> **Implemented on 30 December 2026, except step 4**, which must wait until the script has run on the live database. Rules and hashing are in `Backend/shared/utils/adminPassword.js`, with tests in `Backend/tests/admin-password.test.js`.
>
> **Release steps**
> 1. Back up the `adminusers` collection.
> 2. Deploy all backend services and the admin frontend together.
> 3. From the repository root, run `node Backend/scripts/hash_admin_passwords.js`. This is a dry run and changes nothing.
> 4. Run it again with `--apply`. Converted accounts keep their current password.
> 5. Run the dry run again and confirm `readable: 0`. Then do step 4 below, and delete the backup, because it holds readable passwords.
>
> **Changed on request:** nobody is forced to set a new password after sign-in. Staff change it under Settings in the sidebar, which shows a yellow dot when the password was readable, set by a Super Admin, or breaks the new rules. Those old passwords keep working until the person changes them. Super Admin can reset those individually. Resetting or changing a password signs the person out on their other devices (Phase 3).

1. Hash with bcrypt in the `AdminUser` save hook, and mark the field so queries leave it out by default.
2. Remove passwords from every response.
3. Add a one-time script that hashes existing readable passwords. Run it with a dry run first.
4. After the script has run, remove the text comparison in `comparePassword`.
5. Remove every `Admin@123` default. The seed must stop if `SUPER_ADMIN_PASSWORD` is missing.
6. Add a shared password policy on the server.
7. Replace the Password column with a "Reset password" action, and require a new password at next login (`mustChangePassword`).

**Order matters:** login must support both formats until the script finishes. Because the old passwords were readable, ask all staff to set new ones.

### Phase 3: Control sessions and login (H1, H2, L4)

> **Implemented on 30 December 2026, except step 7**, which is planned for later. Session rules are in `Backend/shared/utils/adminSessions.js` and attempt limits in `Backend/shared/utils/attemptLimiter.js`, with tests in `Backend/tests/admin-session.test.js`.
>
> - Sessions are read from `adminlogs` on every request, without a Redis cache, so a sign-out applies at once.
> - The gateway also checks admin sessions, through a new internal auth-service endpoint. Deploy the gateway, auth-service and admin-user-service together: with an older auth-service, the gateway answers admin requests with 503.
> - The account limit counts failures from all addresses together. Someone who knows a staff ID can therefore block that account's sign-in for 15 minutes at a time. Sessions already open are not affected.
> - Permission changes do not sign anyone out, because permissions are read on every request.

1. On each admin request, check that the session is active in `AdminLog` and the staff record is active. A short Redis cache can reduce database reads, cleared on every revocation.
2. End all of a person's sessions when they are deleted, deactivated, or have their password or role changed.
3. Shorten the session from 7 days to 12 hours. All staff will need to sign in again once.
4. Reuse the customer rate limiter on admin login: 5 failures per account and 20 per IP address in 15 minutes.
5. Return one message, "Invalid User ID or Password", for all login failures, and record them.
6. Stop returning the token in the response body.
7. Later: two-step verification for the Super Admin.

### Phase 4: Fix data and validation (M1 to M4, M8, L3)

> **Implemented on 30 December 2026.** Input rules are in `Backend/services/admin-user-service/src/utils/adminInput.js`, with tests in `Backend/tests/admin-data.test.js`.
>
> **Release steps** (after the Phase 2 password script)
> 1. Back up `adminusers`, `adminroles` and `counters`.
> 2. Deploy the backend services and the admin frontend together.
> 3. From the repository root, run `node Backend/scripts/migrate_admin_data.js`. This is a dry run. Read every change, especially any new staff ID, because people sign in with it.
> 4. Fix what is listed under "Needs your decision", such as shared emails, in the admin pages.
> 5. Run it again with `--apply`, and repeat until it reports no problems and both indexes say "done".
>
> **Choices made**
> - Staff link to a role by the role's database ID (`roleId`). The readable `R_ID01` codes had repeats, so they are only labels now.
> - Until the script has run, a record without `isSuperAdmin` is judged by the old rule, so nobody is locked out. After that, only the stored flag counts.
> - No `tokenVersion` was added: the session records from Phase 3 already do that job.
> - Access set for one person is marked "custom access". Changing the whole role asks before replacing it.
> - Changes to staff and roles are saved in `adminaudits`. Super Admin can read them at `GET /api/admin/audit`; there is no page for it yet.
> - Some Phase 5 items came along, because the new checks needed them: required email and designation, errors beside the field, the form staying open on failure, and toggles returning to their old values when a save fails.
> - Not done: a warning when a staff email also belongs to a customer.

1. Add `isSuperAdmin`, `roleId` and `tokenVersion` or an equivalent session marker to the staff model. Use `isSuperAdmin` as the only Super Admin rule.
2. Write a migration that links staff to roles by ID and reports records with no matching role.
3. Find and resolve duplicate emails and IDs, then add unique indexes and remove the code that drops them.
4. Move the clean-up code out of the staff list request into the migration.
5. Validate every field as listed in section 7, returning 400 for invalid input and 409 for duplicates.
6. Generate role IDs from the existing `Counter` model.
7. Add an `AdminAudit` collection: who, action, target, before and after, time, IP address. Never record passwords.
8. Decide how individual permissions work. Suggested: role permissions plus a visible "custom access" marker, with a warning before "All" overwrites them.

### Phase 5: Improve the two pages (M6, M7, M9, L1, L2, L5)

> **Implemented on 30 December 2026.** There is no extra release step. Deploy the admin service and the admin frontend together.
>
> **Choices made**
> - After a failed save, the switches keep the unsaved draft, marked "Unsaved changes", instead of going back to the old values.
> - The unsaved changes warning covers changing the role or person, links inside the app, and closing the tab. It does not cover the browser's Back button or the shortcuts in the profile menu.
> - "Management - Role Access" and "Management - User" stay in the module list. Staff who have them see a view-only page and can edit only their own name.
> - The role list on the page now shows only real roles. Designations without a role are fixed by the Phase 4 migration.
> - Permission changes reach open screens through the existing live connection (event `admin_access`).

**Role Access**
- [x] Toggles change a draft; only "Save changes" saves it. Warn about unsaved changes.
- [x] Show success only after the server confirms, and keep the unsaved draft on failure so it can be tried again.
- [x] Confirm before changing a whole role, showing how many people are affected.

**User Accounts**
- [x] Add Activate / Deactivate, with correct badge colours and counts.
- [x] Remove the password column and add "Reset password".
- [x] Make email and designation required, and show server errors beside the field.
- [x] Update the table only after the server confirms.

**Both**
- [x] Use one Super Admin check from the server.
- [x] Refresh permissions when they change, and sign out on a revoked session.

### Added on request: Settings and forgotten passwords

> **Implemented on 30 December 2026**, with tests in `Backend/tests/admin-password-reset.test.js`.
>
> - **Settings page** in both sidebars: own name, password, active sessions (log out one or all other devices) and the last 20 sign-ins, including failed ones. Location comes from Cloudflare headers, or a country list on the server. Resetting the own password uses an emailed code or the current password, and keeps this device signed in.
> - **Forgot password** on the login page: a 6-digit code goes to the staff email. It works once, for 10 minutes and at most 5 guesses. A successful reset ends all sessions of that person.
> - The reply is the same whether or not the account exists. Mail failures appear only in the admin service log.
> - **Release:** restart the whole backend, because the mail service and admin service share a new key (`EMAIL_ADMIN_SECRET`). `npm start` creates it. Set it by hand only when services are started separately.
> - Every staff record needs a real, reachable email. Whoever can read that inbox can reset the password, so protect the Super Admin mailbox with two-step verification.

### Phase 6: Tests and release

| Test | Expected |
|---|---|
| Staff without a module calls each admin route | 403 |
| Staff changes own modules, designation or status | 403 |
| Staff creates or deletes another account | 403 |
| Customer calls `/api/forum/admin/*` | 403 |
| Customer token with a staff email calls the admin API | 401 |
| Deactivated or deleted staff uses an old token on any service | 401 |
| Any staff response is searched for `password` | Not found |
| Stored hash is used as a password | 401 |
| Sixth failed login | 429 |
| Add or edit staff with an existing email, in any letter case | 409, form stays open |
| Invalid or missing email | 400 |
| Create a role that exists in another letter case | 409 |
| Role named `.*` | 400 |
| Permission save fails | Error shown, draft kept as unsaved |
| Super Admin completes every normal task | Works as before |

> **Tests passed on 30 December 2026.** Two sets were run:
>
> - **Backend suites:** 169 tests in `Backend/tests`.
> - **Full system:** all 13 services in production mode behind the gateway, with a real MongoDB, Redis, mail server and Chrome, on temporary data in the old format. It covered every row above, both scripts, requests sent at the same moment, live sign-out, and sign-in while Redis is down.
>
> This found one bug, now fixed: a page that had just checked its session ignored the "session ended" message, so a deactivated person kept seeing it. The server already refused their requests.
>
> **Not tested:** the real database, the real mail provider, and the testing site behind Cloudflare.

#### Release steps

Do all steps on the testing site first, then repeat them on production.

1. **Back up the database** and check that the backup can be restored.
2. **Deploy the backend and the admin site together.** Use `docker-compose.yml` for testing: `docker-compose.testing.yml` has no admin site. No new settings are needed.
3. **Sign in as Super Admin.** This works before the scripts are run.
4. **Convert the passwords.** In the backend container, run the first line, read the result, then run the second:
   ```
   node scripts/hash_admin_passwords.js
   node scripts/hash_admin_passwords.js --apply
   ```
   Current passwords keep working.
5. **Clean up staff and role records** the same way. Resolve everything under "Needs your decision" first:
   ```
   node scripts/migrate_admin_data.js
   node scripts/migrate_admin_data.js --apply
   ```
   Both index lines must end with `done`. If not, fix the listed items and run it again.
6. **Check by hand** with one Super Admin and one limited account:
   - [ ] The limited account sees only its own modules.
   - [ ] Changing its access shows up on its open screen.
   - [ ] Deactivating it signs it out.
   - [ ] "Forgot password" delivers a code to a real inbox.
   - [ ] Settings shows the right location and IP address.
   - [ ] A customer can sign in and open a flipbook.
7. **Change the Super Admin password** and ask staff to change theirs, because the old ones were readable.

**Never deploy the scripts' changes without the new code.** The old pages would show the password hashes.

**To go back:** deploy the previous version. Converted passwords still work there. Restore the backup only if the data itself is wrong, because that also undoes newer changes. The old version brings back the critical findings, so use it only for a short time.

## 10. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| 1 | Who can manage roles and staff? | **Super Admin only** for now. Delegation can be added later, limited to modules the person already holds. |
| 2 | How long should an admin session last? | **12 hours** |
| 3 | Should deleting staff be permanent? | **No.** Deactivate by default, so the history stays linked. |
| 4 | Should existing staff be made to set new passwords? | **Yes**, because the current ones were readable. |
| 5 | Should the customer User Management fixes be included? | **Yes, as a separate task** after Phase 3. |

## 11. Main files to change

| Area | Files |
|---|---|
| Permission checks | New `Backend/shared/middlewares/adminAccess.js`; `adminAuthMiddleware.js`; `adminRoutes.js`; auth middleware in the payment, page-editor, threed-editor and communication services |
| Staff and roles | `adminUserController.js`, `adminRoleManagementController.js` |
| Login and sessions | `adminAuthController.js`, `adminAuthRoutes.js`, `adminSessionHelper.js` |
| Models | `AdminUser.js`, `AdminRole.js`, new `AdminAudit.js` |
| Database start-up and scripts | `config/db.js`, `seedAdminUser.js`, new migration script |
| Admin pages | `AdminRoleAccessPage.jsx`, `AdminUserPage.jsx`, `AdminSidebar.jsx`, `adminAuthSlice.js` |
| Tests | New `Backend/tests/admin-access.test.js` |

# FlipiBook MongoDB Models & Collection Map

All 11 backend microservices share **one MongoDB database** (`process.env.MONGO_URI`), with an optional backup replica target (`process.env.BACKUP_MONGO_URI`).

This single-database design keeps Admin queries over user collections (`$lookup`, `.populate()`, aggregations) fast and simple without cross-database joins or internal HTTP hops.

## Domain Map

### Admin & RBAC
| Model | Location | Notes |
| :--- | :--- | :--- |
| `AdminUser` | `shared/models/AdminUser.js` | Re-exported by `services/admin-user-service/src/models/AdminUser.js`. Uses `Access`, `createddate`, `status: ['Active', 'De-Active']`, and `FLIPI_<CODE>0001` ID generator (helper in `shared/utils/adminmodules.js`). `password` is a bcrypt hash and is excluded from queries unless `.select('+password')` is used. |
| `AdminRole` | `shared/models/AdminRole.js` | Re-exported by `services/admin-user-service/src/models/AdminRole.js`. Stores `roleId`, `Role`, `Access`, `createdDate`. |
| `AdminLog` | `services/admin-user-service/src/models/AdminLog.js` | Admin audit logs. |
| `DesignerFolder` | `services/admin-user-service/src/models/DesignerFolder.js` | Admin designer template folders. |
| `DesignerTemplate` | `services/admin-user-service/src/models/DesignerTemplate.js` | Admin-authored designer templates. |

### Users & Auth
| Model | Location | Notes |
| :--- | :--- | :--- |
| `User` | `shared/models/User.js` | Core user accounts. |
| `Profile` | `shared/models/Profile.js` | User profiles (collection: `Profiles`). |
| `RefreshToken` | `shared/models/RefreshToken.js` | Issued refresh tokens. |
| `loginLog` | `services/auth-service/src/models/loginLog.js` | Login history. |
| `signupOtp` | `services/auth-service/src/models/signupOtp.js` | Email signup OTPs. |
| `AccountDeletionLog` | `shared/models/AccountDeletionLog.js` | Deleted account audit trail. |

### Flipbooks & Editors
| Model | Location | Notes |
| :--- | :--- | :--- |
| `Flipbook` | `shared/models/Flipbook.js` | User flipbooks. |
| `FlipbookAsset` | `shared/models/FlipbookAsset.js` | Assets attached to flipbooks. |
| `CustomizedSettings` | `shared/models/CustomizedSettings.js` | Customized editor settings. |
| `PageEditorSettings` | `shared/models/PageEditorSettings.js` | Page editor settings. |
| `ShelfCustomizations` | `shared/models/ShelfCustomizations.js` | Bookshelf customization settings. |
| `Template` | `shared/models/Template.js` | Shared flipbook templates. |
| `UserGallery` | `shared/models/UserGallery.js` | User uploaded media gallery. |
| `FavoriteBook` | `shared/models/FavoriteBook.js` | Favorited flipbooks. |
| `RecentElement` | `shared/models/RecentElement.js` | Recently used editor elements. |
| `AiImageHistory` | `shared/models/AiImageHistory.js` | AI-generated image history. |
| `userFolder` | `services/myflipibook-service/src/models/userFolder.js` | User flipbook folders. |
| `editorPreset` | `services/customized-editor-service/src/models/editorPreset.js` | Customized editor presets. |

### 3D Editor Assets
| Model | Location | Notes |
| :--- | :--- | :--- |
| `ThreedModel` | `shared/models/ThreedModel.js` | User/shared 3D models. |
| `InteractionThreedModel` | `shared/models/InteractionThreedModel.js` | Interactive 3D models. |
| `defaultModel` | `services/threed-editor-service/src/models/defaultModel.js` | Built-in 3D model presets. |
| `presetHdri` | `services/threed-editor-service/src/models/presetHdri.js` | Preset HDRI environments. |
| `presetMaterial` | `services/threed-editor-service/src/models/presetMaterial.js` | Preset materials. |
| `texture` | `services/threed-editor-service/src/models/texture.js` | Textures. |
| `textureCategory` | `services/threed-editor-service/src/models/textureCategory.js` | Texture categories. |

### Billing & Plans
| Model | Location | Notes |
| :--- | :--- | :--- |
| `Plan` | `shared/models/Plan.js` | Re-exported by `services/payment-services/src/models/plan.js`. |
| `UserSubscription` | `shared/models/UserSubscription.js` | Re-exported by `services/payment-services/src/models/userSubscription.js`. |
| `PaymentTransaction` | `shared/models/PaymentTransaction.js` | Re-exported by `services/payment-services/src/models/paymentTransaction.js`. |
| `SubscriptionEvent` | `shared/models/SubscriptionEvent.js` | Re-exported by `services/payment-services/src/models/subscriptionEvent.js`. |

### Community, Leads & Support
| Model | Location | Notes |
| :--- | :--- | :--- |
| `ForumPost` | `shared/models/ForumPost.js` | Community forum posts. |
| `SupportTicket` | `shared/models/SupportTicket.js` | Support tickets. |
| `Lead` | `shared/models/Lead.js` | Re-exported by `services/customized-editor-service/src/models/lead.js`. |
| `Notification` | `shared/models/Notification.js` | User/system notifications. |

### System & Utility
| Model | Location | Notes |
| :--- | :--- | :--- |
| `Counter` | `shared/models/Counter.js` | Sequence counters. |

## Conventions Going Forward
- Put any model used by **more than one service** in `Backend/shared/models/` and re-export it from service folders if needed (same pattern as `payment-services/src/models/*.js` and `customized-editor-service/src/models/lead.js`).
- Do **not** rename existing Mongoose collection names without an explicit data migration.

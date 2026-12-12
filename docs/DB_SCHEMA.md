# Database Schema

When `MONGODB_URI` is configured, Mongoose stores normalized & document collections in MongoDB. Without `MONGODB_URI`, the identical `Store` interface persists JSON to `apps/api/data/store.json`.

## Collections

- **users**: `{ _id, name, email (unique), passwordHash, role (user|designer|admin), prefs, failedLogins, lockedUntil, resetTokenHash, resetExpires, createdAt }`
- **refreshtokens**: `{ _id, userId, tokenHash, expiresAt, createdAt }`
- **projects**: `{ _id, userId, name, tags[], favourite, thumbnail, shareToken, isPublic, likes, plan, versions[], createdAt, updatedAt }`
- **floorplans**: `{ _id, projectId, layout_data, dimensions, version }`
- **rooms**: `{ _id, planId, projectId, room_name, room_type, area, polygon, floorLevel, materials }`
- **furniture**: `{ _id, roomId, projectId, catalogId, name, category, dimensions, position, rotation, scale, material, price }`
- **catalogitems**: `{ _id, sku (unique), name, nameKn, category, dimensions, price, materials[], glbUrl?, styleTags[], procedural, color }`
- **simulations**: `{ _id, projectId, scenario_type, parameter_set, result, createdAt }`
- **designanalyses** & **recommendations**: spatial/light/accessibility scores + actionable suggestions
- **comments**, **likes**, **auditlogs**, **costrates**, **aicaches**

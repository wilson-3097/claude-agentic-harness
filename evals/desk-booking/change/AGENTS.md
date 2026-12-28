# Desk booking

- Many organisations share one store. Every read and write is limited to `ctx.orgId`.
- Money is in whole cents.
- Times are minutes since midnight. A booking runs from `start` up to, but not including, `end`.
- A guest cancel link needs no sign-in: the random token is the permission.
- Run `npm test` before you commit.

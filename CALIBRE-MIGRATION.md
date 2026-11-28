# Calibre independent development snapshot

Source: Forge & Ink Lovable export. The production site is not part of this migration.

- Original environment files and Lovable project/manifest identifiers are excluded.
- Supabase local project ID is reset. Use a new Supabase instance, never production credentials.
- Existing source code still uses Lovable build, authentication, AI, email and payment integrations. Do not deploy publicly until these have been replaced or isolated.
- Asset reference files may require recovery; included artwork is preserved.
- Copy .env.example to .env locally only after creating independent development services. Do not populate using production credentials.
- No build, migration, payment or live external service has been executed.

// Tests choose their database explicitly; a DATABASE_URL in the developer's shell must not leak in.
delete process.env.DATABASE_URL;
delete process.env.PGLITE_DIR;

-- Credentials for the browser extension. Only the SHA-256 of a key is stored,
-- and a key is looked up by it. Revoking a key deletes its row.
CREATE TABLE extension_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (btrim(name) <> ''),
    key_hash bytea NOT NULL UNIQUE CHECK (octet_length(key_hash) = 32),
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
);

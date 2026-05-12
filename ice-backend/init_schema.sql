CREATE TABLE IF NOT EXISTS players (
    id SERIAL PRIMARY KEY,
    username VARCHAR(16) NOT NULL UNIQUE,
    uuid_type VARCHAR(10) NOT NULL CHECK (uuid_type IN ('PREMIUM', 'ICE')),
    player_uuid UUID NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    session_hash VARCHAR(64),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cosmetic_assets (
    id SERIAL PRIMARY KEY,
    cosmetic_type VARCHAR(24) NOT NULL CHECK (cosmetic_type IN ('HAT', 'WING', 'CAPE', 'SHIRT', 'PANTS', 'SHOES')),
    display_name VARCHAR(80) NOT NULL,
    asset_key VARCHAR(120) NOT NULL UNIQUE,
    model_url TEXT NOT NULL,
    texture_url TEXT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2097152),
    width INTEGER NOT NULL CHECK (width > 0 AND width <= 1024),
    height INTEGER NOT NULL CHECK (height > 0 AND height <= 1024),
    asset_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS player_cosmetic_ownership (
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    cosmetic_id INTEGER NOT NULL REFERENCES cosmetic_assets(id) ON DELETE RESTRICT,
    provider_payment_id TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (player_id, cosmetic_id)
);

CREATE TABLE IF NOT EXISTS player_cosmetics (
    player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    hat_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    wing_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    cape_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    shirt_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    pants_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    shoes_id INTEGER REFERENCES cosmetic_assets(id) ON DELETE SET NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_events (
    id SERIAL PRIMARY KEY,
    provider VARCHAR(24) NOT NULL CHECK (provider IN ('STRIPE', 'PAYPAL')),
    provider_event_id TEXT NOT NULL UNIQUE,
    payment_intent_id TEXT NOT NULL,
    player_uuid UUID NOT NULL REFERENCES players(player_uuid) ON DELETE RESTRICT,
    event_type VARCHAR(80) NOT NULL,
    provider_created_at BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL,
    raw_event JSONB NOT NULL,
    processed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_players_player_uuid ON players(player_uuid);
CREATE INDEX IF NOT EXISTS idx_player_cosmetics_player_id ON player_cosmetics(player_id);
CREATE INDEX IF NOT EXISTS idx_ownership_player_id ON player_cosmetic_ownership(player_id);
CREATE INDEX IF NOT EXISTS idx_assets_type ON cosmetic_assets(cosmetic_type);
CREATE INDEX IF NOT EXISTS idx_payment_events_intent_created
    ON payment_events(payment_intent_id, provider_created_at DESC);

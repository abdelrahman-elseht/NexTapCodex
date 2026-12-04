-- Owns explicit business-level Wi-Fi lead entitlement; absence means disabled.
CREATE TABLE business_feature_entitlements (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  feature_id TEXT NOT NULL CHECK (feature_id = 'wifi_leads'),
  revision INTEGER NOT NULL CHECK (revision > 0),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (business_id, feature_id)
);

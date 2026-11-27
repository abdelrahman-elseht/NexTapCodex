CREATE TABLE profile_analytics_daily (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  day_utc TEXT NOT NULL CHECK (length(day_utc) = 10 AND day_utc GLOB '????-??-??'),
  metric TEXT NOT NULL CHECK (metric IN ('whatsapp', 'phone', 'directions')),
  total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
  PRIMARY KEY (business_id, day_utc, metric)
);

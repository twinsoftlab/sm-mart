-- Add product videos and distinguish Cloudinary resource types.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS videos JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS resource_type TEXT NOT NULL DEFAULT 'image';

ALTER TABLE media_assets
  DROP CONSTRAINT IF EXISTS media_assets_resource_type_check;

ALTER TABLE media_assets
  ADD CONSTRAINT media_assets_resource_type_check
  CHECK (resource_type IN ('image', 'video'));

CREATE INDEX IF NOT EXISTS idx_media_assets_entity
  ON media_assets (entity_type, entity_id, resource_type);

ALTER TABLE "channels" ADD COLUMN "thread_last_active_at" TIMESTAMP(3);
UPDATE "channels" c SET "thread_last_active_at" = COALESCE(
  (SELECT MAX(m.created_at) FROM messages m WHERE m.channel_id = c.id), c.created_at
) WHERE c.type = 'THREAD';
CREATE INDEX "channels_type_archived_thread_last_active_at_idx" ON "channels"("type", "archived", "thread_last_active_at");

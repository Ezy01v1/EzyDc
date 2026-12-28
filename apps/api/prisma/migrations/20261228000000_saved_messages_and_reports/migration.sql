CREATE TABLE saved_messages (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, message_id)
);
CREATE INDEX saved_messages_message_id_idx ON saved_messages(message_id);

CREATE TABLE message_reports (
  id UUID PRIMARY KEY,
  server_id UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE ON UPDATE CASCADE,
  channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE ON UPDATE CASCADE,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL ON UPDATE CASCADE,
  reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  reason VARCHAR(512) NOT NULL,
  excerpt VARCHAR(800) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP(3)
);
CREATE UNIQUE INDEX message_reports_reporter_id_message_id_key ON message_reports(reporter_id, message_id);
CREATE INDEX message_reports_server_id_resolved_at_created_at_idx ON message_reports(server_id, resolved_at, created_at);
CREATE INDEX message_reports_channel_id_idx ON message_reports(channel_id);
CREATE INDEX message_reports_message_id_idx ON message_reports(message_id);

-- ============================================================
-- 🎵 应援词典云端伴奏公开桶：chant-audio
-- 在 Supabase SQL Editor 执行一次；可重复运行。
-- 桶公开只读，上传只由 /api/admin 的 service_role 完成。
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chant-audio',
  'chant-audio',
  true,
  26214400,
  array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/ogg', 'audio/flac']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';

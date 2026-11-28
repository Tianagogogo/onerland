-- ============================================================
-- 🎵 ONERLAND 应援词典云端伴奏桶：chant-audio
-- 在 Supabase SQL Editor 执行一次；可重复运行。
-- 读取：公开桶，访客可直接播放 .mp3/.m4a 直链。
-- 上传：只允许服务端 service_role（/api/admin）写入，避免匿名直传。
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

drop policy if exists "chant_audio_public_read" on storage.objects;
create policy "chant_audio_public_read"
  on storage.objects
  for select
  using (bucket_id = 'chant-audio');

drop policy if exists "chant_audio_service_role_upload" on storage.objects;
create policy "chant_audio_service_role_upload"
  on storage.objects
  for insert
  to service_role
  with check (bucket_id = 'chant-audio');

notify pgrst, 'reload schema';

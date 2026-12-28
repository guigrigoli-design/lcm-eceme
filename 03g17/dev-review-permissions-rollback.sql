-- DEV only; emergency disable of the review bridge, preserving all records and secret.
begin;
revoke execute on function public.lcm_dev_publication_v1(text,text) from authenticated;
revoke execute on function lcm_publication_candidate.invoke(text,text) from authenticated;
revoke usage on schema lcm_publication_candidate from authenticated;
commit;

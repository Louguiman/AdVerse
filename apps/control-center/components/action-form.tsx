export function ActionForm({
  action,
  id,
  back,
  label,
  reason,
  status,
}: {
  action: string;
  id?: string;
  back: string;
  label: string;
  reason?: boolean;
  status?: string;
}) {
  return (
    <form className="action-form" action="/api/actions" method="POST">
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="id" value={id ?? ''} />
      <input type="hidden" name="back" value={back} />
      {status ? <input type="hidden" name="status" value={status} /> : null}
      {reason ? <input className="reason" name="reason" placeholder="Reason" maxLength={2000} /> : null}
      <button type="submit">{label}</button>
    </form>
  );
}

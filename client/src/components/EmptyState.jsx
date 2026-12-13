export default function EmptyState({ title, message }) {
  return (
    <div className="empty-state">
      {message || title}
    </div>
  );
}
